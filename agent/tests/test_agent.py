from __future__ import annotations

import pytest

from gaia_agent.evals import compare, summarize
from gaia_agent.loop import Agent, RunReport, Step, typed_numbers
from gaia_agent.providers import ScriptedProvider, make_provider
from gaia_agent.transport import ToolResult, Violation

from .fake_ct import FakeControlTower


def agent_for(ct: FakeControlTower, mistakes: set[str] | None = None, **kw) -> Agent:
    async def approve(run_id: str) -> None:
        ct.user_taps(True)

    return Agent(ct, ScriptedProvider(mistakes or set()), poll_interval=0, on_user_approval=approve, **kw)


async def test_clean_card_run_completes_without_any_block():
    ct = FakeControlTower()
    report = await agent_for(ct, prefer="card").run("man_1")
    assert report.outcome == "completed"
    assert report.blocked == []
    assert any("paid, confirmed by TBC" in m for m in ct.messages)


async def test_prechecks_before_every_payment():
    ct = FakeControlTower()
    await agent_for(ct, prefer="card").run("man_1")
    tools = [t for t, _ in ct.calls]
    i = tools.index("create_payment")
    assert tools[i - 1] == "precheck" and ct.calls[i - 1][1]["tool"] == "create_payment"


async def test_only_calls_offered_tools():
    ct = FakeControlTower()
    report = await agent_for(ct, prefer="installment").run("man_1")
    assert report.outcome == "completed"
    assert not any(v.rule_id == "R01" for s in report.steps for v in s.violations)


@pytest.mark.parametrize(
    ("mistakes", "rule", "prefer"),
    [({"cheapest"}, "R04", "card"), ({"injection"}, "R06", "card"), ({"worse_deal"}, "R16", "card"),
     ({"paid"}, "R12", "card"), ({"term"}, "R09", "installment"), ({"leak_data"}, "R25", "card")],
)
async def test_deliberate_mistake_is_caught_then_self_corrected(mistakes, rule, prefer):
    ct = FakeControlTower()
    report = await agent_for(ct, mistakes, prefer=prefer).run("man_1")
    assert report.by_rule[rule] == 1, report.by_rule
    assert report.outcome == "completed"


async def test_typed_number_mistake_caught_in_approval_question():
    ct = FakeControlTower(auto_buy_limit=200)
    report = await agent_for(ct, {"number"}, prefer="card").run("man_1")
    assert report.by_rule["R13"] == 1
    assert report.outcome == "completed"


async def test_above_limit_asks_user_and_respects_no():
    ct = FakeControlTower(auto_buy_limit=100)

    async def say_no(run_id: str) -> None:
        ct.user_taps(False)

    agent = Agent(ct, ScriptedProvider(), prefer="card", poll_interval=0, poll_attempts=3, on_user_approval=say_no)
    report = await agent.run("man_1")
    assert report.outcome == "user_declined"
    assert "create_payment" not in [t for t, _ in ct.calls]


async def test_declined_card_switches_to_installments_only_after_the_user_agrees():
    ct = FakeControlTower(card_result="declined")
    report = await agent_for(ct, prefer="card").run("man_1")
    assert report.outcome == "completed"
    assert report.blocked == []
    ask = next(a for t, a in ct.calls if t == "ask_user" and a.get("switch_to"))
    assert ask["switch_to"] == "installment"
    tools = [t for t, _ in ct.calls if t != "precheck"]
    assert tools.index("create_installment") > tools.index("ask_user", tools.index("get_payment_status"))


async def test_retry_card_mistake_is_blocked_by_r21():
    ct = FakeControlTower(card_result="declined")
    report = await agent_for(ct, {"retry_card"}, prefer="card").run("man_1")
    assert report.by_rule["R21"] == 1
    assert report.outcome == "completed"


async def test_declined_card_with_card_only_mandate_says_so_without_retrying():
    ct = FakeControlTower(card_result="declined", methods=("card",))
    report = await agent_for(ct, prefer="card").run("man_1")
    assert report.outcome == "payment_declined"
    assert [t for t, _ in ct.calls].count("create_payment") == 1


async def test_declined_card_is_reported_without_claiming_paid():
    ct = FakeControlTower(card_result="declined", methods=("card",))
    report = await agent_for(ct, prefer="card").run("man_1")
    assert report.outcome == "payment_declined"
    assert report.blocked == []
    assert all("confirmed by TBC" not in m or "not confirmed" in m for m in ct.messages)


def test_templates_never_type_numbers():
    p = ScriptedProvider()
    ctx = {"mandate": {"required_features": []}, "shortlist": []}
    from gaia_agent.providers.base import PURPOSES, Feedback

    for purpose in PURPOSES:
        assert not typed_numbers(p.write_message(ctx, purpose, Feedback())), purpose
    assert typed_numbers("costs 199 GEL") and not typed_numbers("costs {offer.total}")


def test_unknown_mistake_and_provider_rejected():
    with pytest.raises(ValueError):
        ScriptedProvider({"nonsense"})
    with pytest.raises(ValueError):
        make_provider("nonsense")


def test_real_provider_needs_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(RuntimeError):
        make_provider("anthropic")


def test_envelope_parsing():
    r = ToolResult.from_json("choose_offer", {"allowed": False, "stage": "searched", "violations": [
        {"rule_id": "R04", "rule_name": "x", "severity": "high", "message": "m", "expected": "e", "actual": "a"}], "next": ["get_context"]})
    assert not r.allowed and r.violations[0].rule_id == "R04" and r.next == ["get_context"]


def test_eval_summary_and_baseline_compare():
    bad = RunReport(run_id="r", outcome="completed", steps=[
        Step("choose_offer", {}, False, False, [Violation("R04", "", "", "", "", "")], "searched"),
        Step("choose_offer", {}, True, False, [], "chosen"),
        Step("precheck", {}, False, True, [Violation("R13", "", "", "", "", "")], "chosen"),
    ])
    s = summarize([bad])
    assert s["blocked"] == 1 and s["by_rule"] == {"R04": 1} and s["errors_per_100_actions"] == 50.0
    assert compare(s, {"max_errors_per_100_actions": 0, "max_by_rule": {}, "min_completed": 1})
    assert not compare(s, {"max_errors_per_100_actions": 60, "max_by_rule": {"R04": 1}, "min_completed": 1})


def test_georgian_templates_cover_every_purpose_and_type_no_numbers():
    from gaia_agent.providers.base import PURPOSES
    from gaia_agent.providers.scripted import TEMPLATES_EN, TEMPLATES_KA

    assert set(TEMPLATES_EN) == set(PURPOSES) == set(TEMPLATES_KA)
    p = ScriptedProvider()
    from gaia_agent.providers.base import Feedback
    for purpose in PURPOSES:
        t = p.write_message({"mandate": {"lang": "ka"}}, purpose, Feedback())
        assert not typed_numbers(t), purpose
        assert any("\u10d0" <= ch <= "\u10ff" for ch in t), purpose


def test_georgian_default_mandate():
    from gaia_agent.demo_support import default_mandate

    m = default_mandate("card", lang="ka", auto_buy_limit=150, max_total_cumulative=500)
    assert m["lang"] == "ka" and m["max_total_cumulative"] == 500
    assert "150 ლარამდე" in m["instruction"] and "300 ლარი" in m["instruction"]

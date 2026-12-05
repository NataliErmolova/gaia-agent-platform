"""``gaia-evals``: measure the agent's mistakes and make sure caught mistakes stay caught.

Three checks, each can fail the run (non-zero exit), so this can gate CI or a model/prompt change:

1. Regression cases: every mistake a person approved a fix for was saved as a case. All of them must still be
   blocked by the current rules (``POST /api/eval-cases/run``).
2. Error rate: run the scenarios WITHOUT injected mistakes and count how often the Control Tower had to block the
   agent, per 100 actions and per rule. Worse than ``evals/baseline.json`` = fail. This is how a new prompt or a
   new model is judged: by measured mistakes, not reputation.
3. Catching (``--with-mistakes``, scripted provider only): inject each scenario's mistakes and require that the
   expected rule caught it AND the agent still finished the purchase after correcting itself.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from .demo_support import SimulatedUser, base_url, default_mandate
from .loop import Agent, RunReport
from .providers import make_provider
from .transport import McpTransport, RestClient

EVALS_DIR = Path(__file__).resolve().parents[2] / "evals"


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def summarize(reports: list[RunReport]) -> dict[str, Any]:
    actions = sum(r.actions for r in reports)
    by_rule: Counter[str] = Counter()
    for r in reports:
        by_rule.update(r.by_rule)
    blocked = sum(by_rule.values())
    return {
        "runs": len(reports),
        "completed": sum(1 for r in reports if r.outcome == "completed"),
        "actions": actions,
        "blocked": blocked,
        "errors_per_100_actions": round(100 * blocked / actions, 2) if actions else 0.0,
        "by_rule": dict(sorted(by_rule.items())),
    }


def compare(summary: dict[str, Any], baseline: dict[str, Any]) -> list[str]:
    """Returns the reasons the summary is worse than the baseline (empty list = fine)."""
    problems = []
    if summary["errors_per_100_actions"] > baseline.get("max_errors_per_100_actions", 0):
        problems.append(f"errors per 100 actions {summary['errors_per_100_actions']} > baseline {baseline['max_errors_per_100_actions']}")
    for rule, n in summary["by_rule"].items():
        limit = baseline.get("max_by_rule", {}).get(rule, 0)
        if n > limit:
            problems.append(f"{rule} blocked {n}× > baseline {limit}")
    if summary["completed"] < baseline.get("min_completed", 0):
        problems.append(f"only {summary['completed']} runs completed < baseline {baseline['min_completed']}")
    return problems


async def run_scenario(url: str, rest: RestClient, scenario: dict[str, Any], provider_name: str | None, mistakes: set[str], quiet: bool) -> RunReport:
    log = (lambda _m: None) if quiet else print
    mandate = rest.create_mandate(default_mandate(scenario.get("method", "card"), auto_buy_limit=scenario.get("auto_buy_limit", 200)))
    user = SimulatedUser(rest, approve=scenario.get("approve", True), decline_card=scenario.get("decline_card", False), log=log)
    async with McpTransport(f"{url}/mcp") as tools:
        agent = Agent(tools, make_provider(provider_name, mistakes), prefer=scenario.get("method"), poll_interval=0.5,
                      on_user_approval=user.on_user_approval, on_payment_created=user.on_payment_created,
                      on_signing=user.on_signing, on_poll=user.on_poll, log=log)
        return await agent.run(mandate["id"])


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="gaia-evals")
    p.add_argument("--url", default=base_url())
    p.add_argument("--provider", default=None)
    p.add_argument("--scenarios", type=Path, default=EVALS_DIR / "scenarios.json")
    p.add_argument("--baseline", type=Path, default=EVALS_DIR / "baseline.json")
    p.add_argument("--with-mistakes", action="store_true", help="scripted: inject each scenario's mistakes and require they are caught")
    p.add_argument("--update-baseline", action="store_true", help="write the measured error rate as the new baseline")
    p.add_argument("--skip-regression", action="store_true")
    p.add_argument("-v", "--verbose", action="store_true")
    a = p.parse_args(argv)
    url = a.url.rstrip("/")
    rest = RestClient(url)
    failed = False

    if not a.skip_regression:
        reg = rest.run_eval_cases()
        ok = reg.get("still_blocked", 0) == reg.get("total", 0)
        print(f"[regression] {reg.get('still_blocked', 0)}/{reg.get('total', 0)} saved cases still blocked" + ("" if ok else "  FAIL"))
        for f in reg.get("failures") or []:
            print(f"   - {f}")
        failed |= not ok

    scenarios = load_json(a.scenarios)
    reports: list[RunReport] = []
    for s in scenarios:
        mistakes = set(s.get("mistakes", [])) if a.with_mistakes else set()
        r = asyncio.run(run_scenario(url, rest, s, a.provider, mistakes, quiet=not a.verbose))
        reports.append(r)
        line = f"[scenario] {s['name']}: {r.outcome}, {r.actions} actions, blocked {dict(r.by_rule) or 0}"
        if a.with_mistakes:
            missing = [rule for rule in s.get("expect_caught", []) if r.by_rule.get(rule, 0) == 0]
            finished = r.outcome == s.get("expect_outcome", "completed")
            if missing or not finished:
                failed = True
                line += f"  FAIL (not caught: {missing or '-'}; outcome {r.outcome})"
        print(line)

    summary = summarize(reports)
    print("[summary] " + json.dumps(summary))
    if not a.with_mistakes:
        if a.update_baseline:
            a.baseline.write_text(json.dumps({
                "max_errors_per_100_actions": summary["errors_per_100_actions"],
                "max_by_rule": summary["by_rule"],
                "min_completed": summary["completed"],
            }, indent=2) + "\n")
            print(f"[baseline] updated {a.baseline}")
        else:
            problems = compare(summary, load_json(a.baseline))
            for pr in problems:
                print(f"[baseline] WORSE: {pr}")
            failed |= bool(problems)
    print("RESULT: " + ("FAIL" if failed else "PASS"))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

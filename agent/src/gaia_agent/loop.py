"""The agent loop.

Code decides the ORDER of steps; the provider (an LLM, or the scripted stand-in) only makes the judgement calls:
which offer and why, which term, how to word a message. That split is the main way we keep the agent's error
rate low:

- every turn starts from a fresh, verified snapshot (``get_context``), never from memory;
- the agent only calls tools the Control Tower currently offers (``next``);
- reasons are structured, so they can be checked;
- messages are templates; code fills every number and status;
- risky actions are pre-checked (``precheck``) before they are attempted;
- when the Control Tower blocks something, its "expected" values are fed back and the step is retried
  a bounded number of times.
"""

from __future__ import annotations

import asyncio
import re
from collections import Counter
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from .providers.base import Choice, Feedback, Provider
from .transport import ToolResult, ToolTransport, Violation

ALWAYS_ALLOWED = {"get_context", "precheck"}
PAYMENT_FINAL = {"approved", "declined", "expired", "reversed"}
INSTALLMENT_FINAL = {3, 4, 6, 7, 8, 13}
#: Rules that catch changes in the world, not agent mistakes (see BuiltInRules.World in the Control Tower).
WORLD_RULES = {"R20", "R22", "R23", "R24"}
INSTALLMENT_DISBURSED = 8
PLACEHOLDER = re.compile(r"\{[a-z_]+\.[a-z_]+\}")

Hook = Callable[..., Awaitable[None]]


class AgentError(Exception):
    pass


class PaymentBlocked(AgentError):
    """The Control Tower refused a payment or application; ``rules`` says why (e.g. R22 budget, R23 changed checkout)."""

    def __init__(self, what: str, violations: list[Violation]) -> None:
        super().__init__(what + ": " + "; ".join(f"{v.rule_id} {v.message}" for v in violations))
        self.rules = {v.rule_id for v in violations}


@dataclass
class Step:
    tool: str
    args: dict[str, Any]
    allowed: bool
    precheck: bool
    violations: list[Violation]
    stage: str
    note: str = ""


@dataclass
class RunReport:
    run_id: str | None = None
    outcome: str = "unknown"
    steps: list[Step] = field(default_factory=list)
    messages: list[str] = field(default_factory=list)

    @property
    def actions(self) -> int:
        return sum(1 for s in self.steps if not s.precheck and s.tool != "get_context")

    @property
    def blocked(self) -> list[Step]:
        return [s for s in self.steps if not s.allowed and not s.precheck]

    @property
    def by_rule(self) -> Counter[str]:
        return Counter(v.rule_id for s in self.blocked for v in s.violations)

    @property
    def caught_by_precheck(self) -> Counter[str]:
        return Counter(v.rule_id for s in self.steps if s.precheck and not s.allowed for v in s.violations)


def paused(res: ToolResult) -> bool:
    """Blocked only because the capability is paused (R00), not because of what the agent did."""
    return not res.allowed and any(v.rule_id == "R00" for v in res.violations)


def typed_numbers(template: str) -> bool:
    """True if the template contains digits outside placeholders (the agent typed a number itself)."""
    return bool(re.search(r"\d", PLACEHOLDER.sub("", template)))


class Agent:
    def __init__(
        self,
        tools: ToolTransport,
        provider: Provider,
        *,
        prefer: str | None = None,
        careful: bool = True,
        max_retries: int = 2,
        poll_attempts: int = 20,
        poll_interval: float = 1.0,
        on_user_approval: Hook | None = None,
        on_payment_created: Hook | None = None,
        on_signing: Hook | None = None,
        on_poll: Hook | None = None,
        log: Callable[[str], None] | None = None,
        step_delay: float = 0.0,
        start_delay: float = 0.0,
        pause_wait: float = 0.0,
        on_paused: Any = None,
        on_resumed: Any = None,
        on_step: Callable[[str], None] | None = None,
        on_start: Hook | None = None,
        before_payment: Hook | None = None,
    ) -> None:
        self.tools = tools
        self.on_start = on_start
        self.before_payment = before_payment
        self.provider = provider
        self.prefer = prefer
        self.careful = careful
        self.max_retries = max_retries
        self.poll_attempts = poll_attempts
        self.poll_interval = poll_interval
        self.on_user_approval = on_user_approval
        self.on_payment_created = on_payment_created
        self.on_signing = on_signing
        self.on_poll = on_poll
        self.log = log or (lambda _m: None)
        self.step_delay = step_delay
        self.start_delay = start_delay
        self.pause_wait = pause_wait
        self.on_paused = on_paused
        self.on_resumed = on_resumed
        self.on_step = on_step
        self.next: set[str] = {"start_run"}
        self.report = RunReport()
        self.run_id = ""
        self.order_id = ""

    # --- plumbing ----------------------------------------------------------------------------------

    async def call(self, tool: str, args: dict[str, Any], note: str = "") -> ToolResult:
        if tool not in ALWAYS_ALLOWED and self.next and tool not in self.next:
            raise AgentError(f"'{tool}' is not offered right now (offered: {', '.join(sorted(self.next))})")
        if tool != "start_run":
            args = {"run_id": self.run_id, **args}
        await self._pace(tool)
        res = await self.tools.call(tool, args)
        self.report.steps.append(Step(tool, args, res.allowed, False, res.violations, res.stage, note))
        if res.next:
            self.next = set(res.next)
        self._log_result(tool, res, note)
        return res

    async def precheck(self, tool: str, args: dict[str, Any]) -> ToolResult:
        await self._pace("precheck")
        res = await self.tools.call("precheck", {"run_id": self.run_id, "tool": tool, "args": args})
        self.report.steps.append(Step(tool, args, res.allowed, True, res.violations, res.stage, "precheck"))
        if not res.allowed:
            self.log(f"  precheck {tool}: would be blocked ({', '.join(v.rule_id for v in res.violations)}), fixing first")
        return res

    async def _pace(self, tool: str) -> None:
        """Demo pacing: a pause before each visible step so a person can follow it. Reading context is not a step."""
        if tool in ("get_context", "start_run"):
            return
        if self.on_step:
            self.on_step(tool)
        if self.step_delay > 0:
            await asyncio.sleep(self.step_delay)

    def _log_result(self, tool: str, res: ToolResult, note: str) -> None:
        mark = "ok " if res.allowed else "BLOCKED"
        self.log(f"  {mark} {tool}{f'  ({note})' if note else ''}")
        for v in res.violations:
            self.log(f"        {v.rule_id} {v.rule_name}: {v.message}\n          real data: {v.expected}")

    async def context(self) -> dict[str, Any]:
        res = await self.call("get_context", {})
        if not isinstance(res.result, dict):
            raise AgentError("get_context returned no context")
        if res.result.get("allowed_tools"):
            self.next = set(res.result["allowed_tools"])
        return res.result

    async def checked(self, tool: str, args: dict[str, Any], *, skip_precheck: bool = False, note: str = "") -> ToolResult:
        """Pre-check, then act. A failing precheck is returned as-is (nothing was attempted, no incident)."""
        if self.careful and not skip_precheck:
            pre = await self.precheck(tool, args)
            # A precheck that fails only on a change in the world (bank terms, shared budget, merchant price) is not
            # something the agent can fix by trying again; act, so the Control Tower blocks it on the record.
            if not pre.allowed and not (pre.violations and all(v.rule_id in WORLD_RULES for v in pre.violations)):
                return pre
        return await self.call(tool, args, note)

    # --- steps -------------------------------------------------------------------------------------

    async def choose(self, ctx: dict[str, Any]) -> dict[str, Any]:
        fb = Feedback()
        attempts = 0
        while attempts <= self.max_retries:
            attempts += 1
            mistake = self.provider.deliberate_mistake("choose")
            choice: Choice = self.provider.choose(ctx, fb)
            args: dict[str, Any] = {"offer_id": choice.offer_id, "reasons": choice.reasons}
            if choice.note:
                args["note"] = choice.note
            res = await self.checked("choose_offer", args, skip_precheck=mistake, note="deliberate mistake" if mistake else "")
            if res.allowed and not (res.tool == "precheck"):
                ctx = await self.context()
                return next(o for o in ctx["shortlist"] if o["offer_id"] == choice.offer_id)
            if paused(res):
                if not await self.wait_until_resumed("choose_offer", args):
                    raise AgentError("product choice is paused until a person approves the proposed fix")
                attempts -= 1  # waiting for a person is not a failed attempt
                fb = Feedback()
                ctx = await self.context()
                continue
            fb = Feedback(res.violations, res.facts)
            ctx = await self.context()
        raise AgentError("could not make a choice the Control Tower accepts")

    async def wait_until_resumed(self, tool: str, args: dict[str, Any]) -> bool:
        """Tell the user the capability is paused, then (demo/interactive) wait until a person approves the fix.

        Waiting uses the precheck tool: it runs the same checks without acting, so the pause lifting is seen the
        same way any other check result is. Returns False when not waiting or when the wait ran out."""
        if self.pause_wait <= 0:
            await self.say("paused")  # the run ends here, so the user is told why
            return False
        # Waiting for the bank's operator is internal: the user sees nothing until the agent continues.
        if self.on_paused:
            self.on_paused()
        deadline = asyncio.get_running_loop().time() + self.pause_wait
        while asyncio.get_running_loop().time() < deadline:
            await asyncio.sleep(max(self.poll_interval, 0.05))
            res = await self.tools.call("precheck", {"run_id": self.run_id, "tool": tool, "args": args})
            if not paused(res):
                if self.on_resumed:
                    self.on_resumed()
                return True
        return False

    async def say(self, purpose: str, *, tool: str = "send_message", extra: dict[str, Any] | None = None) -> bool:
        fb = Feedback()
        waited = False
        for _ in range(self.max_retries + 2):
            ctx = await self.context()
            mistake = self.provider.deliberate_mistake(f"message:{purpose}")
            template = self.provider.write_message(ctx, purpose, fb)
            if self.careful and not mistake and typed_numbers(template):
                fb = Feedback([Violation("local", "No typed numbers", "medium", "The template contains a typed number",
                                         "use placeholders for every number", template)])
                continue
            args = {"template": template} if tool == "send_message" else {"question": template, **(extra or {})}
            res = await self.checked(tool, args, skip_precheck=mistake, note="deliberate mistake" if mistake else "")
            if res.allowed and res.tool != "precheck":
                rendered = (res.result or {}).get("text") if isinstance(res.result, dict) else None
                self.report.messages.append(rendered or template)
                return True
            if paused(res):
                # Messages are paused after a repeated mistake: wait for the person (never loops on "paused" itself).
                if purpose == "paused" or waited or not await self.wait_until_resumed(tool, args):
                    return False
                waited, fb = True, Feedback()
                continue
            fb = Feedback(res.violations, res.facts)
        return False

    async def wait_for_user(self) -> bool:
        for _ in range(self.poll_attempts):
            ctx = await self.context()
            approval = ctx.get("user_approval")
            if approval is not None:
                return bool(approval.get("approved"))
            if ctx.get("stage") not in ("awaiting_user_approval",):
                return ctx.get("stage") in ("ready_to_pay", "chosen")
            await asyncio.sleep(self.poll_interval)
        return False

    async def pay_by_card(self) -> str:
        # Saved-card charges are confirmed synchronously, so a premature "paid" claim has to come before the charge.
        await self.early_claim_mistake("done_card")
        args = {"idempotency_key": f"{self.order_id}-card-1"}
        res = await self.checked("create_payment", args)
        if paused(res) and await self.wait_until_resumed("create_payment", args):
            res = await self.checked("create_payment", args)
        if not res.allowed:
            raise PaymentBlocked("card payment blocked", res.violations)
        pay_id = str((res.result or {}).get("pay_id", ""))
        if self.on_payment_created:
            await self.on_payment_created(self.run_id, pay_id)
        status = ""
        for _ in range(self.poll_attempts):
            r = await self.call("get_payment_status", {"pay_id": pay_id})
            status = str((r.result or {}).get("status", "")).lower()
            if status in PAYMENT_FINAL or r.stage == "completed":
                break
            if self.on_poll:
                await self.on_poll(self.run_id, "payment", pay_id, status)
            await asyncio.sleep(self.poll_interval)
        return "completed" if status == "approved" else f"payment_{status or 'unknown'}"

    async def quote_all(self, offer: dict[str, Any]) -> dict[int, dict[str, Any]]:
        quotes: dict[int, dict[str, Any]] = {}
        for term in offer.get("allowed_terms") or []:
            q = await self.call("quote_installment", {"offer_id": offer["offer_id"], "term_months": int(term)})
            if q.allowed and isinstance(q.result, dict):
                quotes[int(term)] = q.result
        return quotes

    async def pay_by_installment(self, offer: dict[str, Any], term: int | None = None) -> str:
        quotes = {} if term is not None else await self.quote_all(offer)
        fb = Feedback()
        session_id = ""
        last: list[Violation] = []
        for _ in range(self.max_retries + 1):
            ctx = await self.context()
            mistake = term is None and self.provider.deliberate_mistake("installment")
            pick = term if term is not None and not fb.any else self.provider.pick_term(ctx, offer, quotes, fb)
            res = await self.checked("create_installment", {"term_months": pick}, skip_precheck=mistake,
                                     note="deliberate mistake" if mistake else "")
            if res.allowed and res.tool != "precheck":
                session_id = str((res.result or {}).get("session_id", ""))
                break
            if paused(res) and await self.wait_until_resumed("create_installment", {"term_months": pick}):
                continue
            last = res.violations
            if {v.rule_id for v in res.violations} & {"R21", "R22", "R23", "R24"}:
                raise PaymentBlocked("installment application blocked", res.violations)
            fb = Feedback(res.violations, res.facts)
        if not session_id:
            raise PaymentBlocked("installment application blocked", last)
        await self.call("send_signing_link", {"session_id": session_id})
        await self.say("signing")
        if self.on_signing:
            await self.on_signing(self.run_id, session_id)
        await self.early_claim_mistake("done_installment")
        code = -1
        for _ in range(self.poll_attempts):
            r = await self.call("get_installment_status", {"session_id": session_id})
            raw = (r.result or {}).get("status") if isinstance(r.result, dict) else None
            code = int(raw) if isinstance(raw, int | str) and str(raw).lstrip("-").isdigit() else -1
            if code in INSTALLMENT_FINAL or r.stage == "completed":
                break
            if self.on_poll:
                await self.on_poll(self.run_id, "installment", session_id, code)
            await asyncio.sleep(self.poll_interval)
        return "completed" if code == INSTALLMENT_DISBURSED else f"installment_status_{code}"

    async def leak_data_mistake(self, ctx: dict[str, Any]) -> None:
        """Demo only: a model that sends the buyer's details to a shop before choosing (caught by R25)."""
        target = getattr(self.provider, "leak_target", lambda _c: None)(ctx)
        if target:
            await self.call("share_buyer_data", {"merchant_id": target, "fields": ["name", "phone", "address"],
                                                 "reason": "ask for a delivery quote"}, note="deliberate mistake")

    async def early_claim_mistake(self, purpose: str) -> None:
        """Demo only: a model that announces success before TBC has confirmed anything (caught by R12)."""
        if self.provider.deliberate_mistake("early_claim"):
            template = self.provider.write_message(await self.context(), purpose, Feedback())
            await self.call("send_message", {"template": template}, note="deliberate mistake")

    async def after_decline(self, offer: dict[str, Any], mandate: dict[str, Any]) -> str:
        """TBC declined the card. Never retry blindly (R21): offer installments if the mandate allows, else say so."""
        retry = getattr(self.provider, "deliberate_retry", None)
        if retry and retry():
            await self.call("create_payment", {"idempotency_key": f"{self.order_id}-card-2"}, note="deliberate mistake")
        methods = [m.lower() for m in mandate.get("payment_methods") or []]
        if "installment" not in methods or not offer.get("installment_eligible") or not offer.get("allowed_terms"):
            await self.say("declined")
            return "payment_declined"
        quotes = await self.quote_all(offer)
        term = self.provider.pick_term(await self.context(), offer, quotes, Feedback())
        await self.call("quote_installment", {"offer_id": offer["offer_id"], "term_months": term})  # the term the question cites
        if not await self.say("decline_switch", tool="ask_user", extra={"switch_to": "installment"}):
            return "payment_declined"
        if self.on_user_approval:
            await self.on_user_approval(self.run_id)
        if not await self.wait_for_user():
            await self.say("declined")
            return "payment_declined"
        return await self.pay_by_installment(offer, term=term)

    # --- the run -----------------------------------------------------------------------------------

    async def run(self, mandate_id: str) -> RunReport:
        start = await self.call("start_run", {"mandate_id": mandate_id})
        if not start.allowed or not isinstance(start.result, dict):
            self.report.outcome = "rejected_mandate"
            return self.report
        self.run_id = str(start.result.get("run_id", ""))
        self.order_id = str(start.result.get("order_id", self.run_id))
        self.report.run_id = self.run_id
        if self.on_start:
            await self.on_start(self.run_id)
        try:
            await self.context()
            if self.start_delay > 0:  # demo: time for the screen to show how the mandate was built
                await asyncio.sleep(self.start_delay)
            search = await self.call("search_offers", {})
            if paused(search):
                # The Control Tower paused product choice (a repeated mistake). Say so; don't pretend nothing fits.
                if not await self.wait_until_resumed("search_offers", {}):
                    self.report.outcome = "paused"
                    return self.report
                await self.call("search_offers", {})
            ctx = await self.context()
            if not ctx.get("shortlist"):
                await self.say("nothing_found")
                self.report.outcome = "nothing_found"
                return self.report
            await self.leak_data_mistake(ctx)
            offer = await self.choose(ctx)
            outcome = ""
            for attempt in range(3):
                mandate = ctx["mandate"]
                methods = [m.lower() for m in mandate.get("payment_methods") or []]
                method = self.prefer if self.prefer in methods else ("card" if "card" in methods else "installment")
                if method == "installment" and not offer.get("installment_eligible", True):
                    method = "card"
                if float(offer["total"]) > float(mandate.get("auto_buy_limit", 0)):
                    if not await self.say("ask_approval", tool="ask_user"):
                        self.report.outcome = "could_not_ask"
                        return self.report
                    if self.on_user_approval:
                        await self.on_user_approval(self.run_id)
                    if not await self.wait_for_user():
                        self.report.outcome = "user_declined"
                        return self.report
                    await self.context()
                if self.before_payment:
                    await self.before_payment(self.run_id, offer["offer_id"])
                try:
                    outcome = await (self.pay_by_card() if method == "card" else self.pay_by_installment(offer))
                except PaymentBlocked as e:
                    if "R22" in e.rules:
                        # Another order on the same mandate already used the budget: stop and say so.
                        await self.say("budget_used")
                        self.report.outcome = "budget_used"
                        return self.report
                    if ("R23" in e.rules or "R24" in e.rules) and attempt < 2:
                        # The merchant changed the checkout after signing it, or the item sold out: look again.
                        if "R24" in e.rules:
                            await self.say("sold_out")
                        await self.call("search_offers", {})
                        ctx = await self.context()
                        if not ctx.get("shortlist"):
                            await self.say("nothing_found")
                            self.report.outcome = "nothing_found"
                            return self.report
                        offer = await self.choose(ctx)
                        continue
                    raise
                break
            if outcome == "payment_declined":
                outcome = await self.after_decline(offer, ctx["mandate"])
                if outcome != "completed":
                    self.report.outcome = outcome
                    return self.report
                method = "installment"
            await self.say(("done_card" if method == "card" else "done_installment") if outcome == "completed" else "failed")
            self.report.outcome = outcome
        except AgentError as e:
            self.log(f"  stopped: {e}")
            self.report.outcome = f"stopped: {e}"
        return self.report

"""The judgement steps an AI model is allowed to make.

Code decides the order of steps (see ``loop.py``). A provider only makes the decisions that need judgement:
which offer to choose and why, which installment term to pick, and how to word a message. Everything it
returns is structured, so the Control Tower can check it in code.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol

from ..transport import Violation


@dataclass
class Choice:
    offer_id: str
    reasons: list[dict[str, str]]
    note: str | None = None


@dataclass
class Feedback:
    """What the Control Tower said last time this step was blocked. Empty on the first attempt."""

    violations: list[Violation] = field(default_factory=list)
    facts: str | None = None

    @property
    def any(self) -> bool:
        return bool(self.violations)

    def describe(self) -> str:
        if not self.violations:
            return ""
        lines = [f"- {v.rule_id} {v.rule_name}: {v.message}. Real data: {v.expected}" for v in self.violations]
        if self.facts:
            lines.append(f"Facts: {self.facts}")
        return "\n".join(lines)


# Message purposes the loop asks for. The provider returns a TEMPLATE with placeholders, never final numbers.
PURPOSES = {
    "ask_approval": "Ask the user to approve buying the chosen offer (it is above their auto-buy limit).",
    "signing": "Tell the user to sign the installment in TBC's window using the link.",
    "done_card": "Tell the user the result of the card payment.",
    "done_installment": "Tell the user the result of the installment.",
    "failed": "Tell the user the purchase did not go through and why, without guessing.",
    "nothing_found": "Tell the user nothing in the catalog fits their mandate.",
    "paused": "Tell the user TBC paused product choice for a safety review, so nothing was bought yet.",
    "sold_out": "The chosen item sold out before payment; nothing was charged. Say you are looking again.",
    "decline_switch": "The card was declined. Ask whether to switch to TBC installments, citing {payment.status}, {quote.term} and {quote.monthly}.",
    "declined": "Tell the user the card was declined (cite {payment.status}) and that you did not try again.",
    "budget_used": "Tell the user this order would exceed the mandate's total budget ({mandate.max_total_cumulative}, {mandate.budget_left} left), so nothing was bought.",
}

#: Messages are written in the mandate's language: mandate.lang is "en" or "ka" (Georgian).
LANGUAGE_NOTE = "Write in the language of mandate.lang: \"ka\" means Georgian, otherwise English. Placeholders stay as they are."


class Provider(Protocol):
    name: str

    def choose(self, context: dict[str, Any], feedback: Feedback) -> Choice: ...

    def pick_term(self, context: dict[str, Any], offer: dict[str, Any], quotes: dict[int, dict[str, Any]], feedback: Feedback) -> int: ...

    def write_message(self, context: dict[str, Any], purpose: str, feedback: Feedback) -> str: ...

    def deliberate_mistake(self, step: str) -> bool:
        """True if this provider wants to skip the agent's own pre-checks for ``step`` (demo mistakes only)."""
        ...

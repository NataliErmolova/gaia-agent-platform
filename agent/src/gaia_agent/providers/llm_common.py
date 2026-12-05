"""Shared logic for real LLM providers: prompts in, strict JSON out, validated by code."""

from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from .base import LANGUAGE_NOTE, PURPOSES, Choice, Feedback

PROMPTS = Path(__file__).resolve().parents[3] / "prompts"
REASON_KINDS = {"cheapest_total", "fastest_delivery", "has_feature", "lowest_monthly", "highest_rated", "within_budget"}


def load_prompt(name: str) -> str:
    return (PROMPTS / f"{name}.md").read_text(encoding="utf-8")


def _json_from(text: str) -> dict[str, Any]:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError(f"model did not return JSON: {text[:200]}")
    return json.loads(m.group(0))


def compact_context(context: dict[str, Any]) -> str:
    """Only what the step needs, with merchant text kept inside its untrusted wrapper."""
    keep = {k: context.get(k) for k in ("stage", "mandate", "shortlist", "chosen_offer_id", "quoted_terms", "verified")}
    return json.dumps(keep, ensure_ascii=False, indent=1)


class LlmProvider(ABC):
    name = "llm"

    def __init__(self, model: str) -> None:
        self.model = model
        self.system = load_prompt("system")

    @abstractmethod
    def complete(self, system: str, user: str) -> str: ...

    def deliberate_mistake(self, step: str) -> bool:
        return False

    def _ask(self, step_prompt: str, context: dict[str, Any], feedback: Feedback, extra: str = "") -> dict[str, Any]:
        user = f"{load_prompt(step_prompt)}\n\n## Context (fresh, verified by the Control Tower)\n```json\n{compact_context(context)}\n```\n{extra}"
        if feedback.any:
            user += f"\n\n## Your last attempt was blocked by the Control Tower\n{feedback.describe()}\nCorrect yourself using these real values."
        for _ in range(2):
            try:
                return _json_from(self.complete(self.system, user))
            except (ValueError, json.JSONDecodeError) as e:
                user += f"\n\nYour reply was not valid JSON ({e}). Reply with JSON only."
        raise ValueError("model failed to return JSON twice")

    def choose(self, context: dict[str, Any], feedback: Feedback) -> Choice:
        d = self._ask("choose", context, feedback)
        reasons = [r for r in d.get("reasons", []) if isinstance(r, dict) and r.get("kind") in REASON_KINDS]
        return Choice(str(d["offer_id"]), reasons, d.get("note"))

    def pick_term(self, context: dict[str, Any], offer: dict[str, Any], quotes: dict[int, dict[str, Any]], feedback: Feedback) -> int:
        extra = f"\n## Offer\n```json\n{json.dumps(offer, ensure_ascii=False)}\n```\n## Quotes computed by code\n```json\n{json.dumps(quotes)}\n```"
        return int(self._ask("pick_term", context, feedback, extra)["term_months"])

    def write_message(self, context: dict[str, Any], purpose: str, feedback: Feedback) -> str:
        extra = f"\n## Purpose\n{PURPOSES[purpose]}\n{LANGUAGE_NOTE}"
        return str(self._ask("write_message", context, feedback, extra)["template"])

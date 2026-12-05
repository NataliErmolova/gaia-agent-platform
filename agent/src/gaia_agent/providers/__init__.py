"""LLM providers. The provider is NOT decided yet, so the agent depends only on :class:`Provider`."""

from __future__ import annotations

import os

from .base import Choice, Feedback, Provider
from .scripted import MISTAKES, ScriptedProvider

__all__ = ["Choice", "Feedback", "Provider", "ScriptedProvider", "MISTAKES", "make_provider"]


def make_provider(name: str | None = None, mistakes: set[str] | None = None) -> Provider:
    """Builds the provider named by ``name`` or ``LLM_PROVIDER`` (default: scripted).

    Real providers only activate when their key is in the environment; nothing is read from the repo.
    """
    name = (name or os.environ.get("LLM_PROVIDER") or "scripted").lower()
    if name == "scripted":
        return ScriptedProvider(mistakes=mistakes or set())
    if name == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider.from_env()
    if name == "openai":
        from .openai_provider import OpenAIProvider

        return OpenAIProvider.from_env()
    raise ValueError(f"Unknown LLM provider {name!r} (use scripted, anthropic or openai)")

"""Claude via the Anthropic Messages API. Active only when ANTHROPIC_API_KEY is set."""

from __future__ import annotations

import os

import httpx

from .llm_common import LlmProvider


class AnthropicProvider(LlmProvider):
    name = "anthropic"

    def __init__(self, api_key: str, model: str) -> None:
        super().__init__(model)
        self._key = api_key

    @classmethod
    def from_env(cls) -> AnthropicProvider:
        key = os.environ.get("ANTHROPIC_API_KEY")
        if not key:
            raise RuntimeError("LLM_PROVIDER=anthropic needs ANTHROPIC_API_KEY in the environment")
        return cls(key, os.environ.get("LLM_MODEL", "claude-sonnet-5-5"))

    def complete(self, system: str, user: str) -> str:
        r = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": self._key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
            json={"model": self.model, "max_tokens": 1024, "temperature": 0, "system": system,
                  "messages": [{"role": "user", "content": user}]},
            timeout=60,
        )
        r.raise_for_status()
        return "".join(b.get("text", "") for b in r.json().get("content", []) if b.get("type") == "text")

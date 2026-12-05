"""OpenAI-compatible Chat Completions. Active only when OPENAI_API_KEY is set (OPENAI_BASE_URL optional)."""

from __future__ import annotations

import os

import httpx

from .llm_common import LlmProvider


class OpenAIProvider(LlmProvider):
    name = "openai"

    def __init__(self, api_key: str, model: str, base_url: str) -> None:
        super().__init__(model)
        self._key = api_key
        self._base = base_url.rstrip("/")

    @classmethod
    def from_env(cls) -> OpenAIProvider:
        key = os.environ.get("OPENAI_API_KEY")
        model = os.environ.get("LLM_MODEL")
        if not key or not model:
            raise RuntimeError("LLM_PROVIDER=openai needs OPENAI_API_KEY and LLM_MODEL in the environment")
        return cls(key, model, os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1"))

    def complete(self, system: str, user: str) -> str:
        r = httpx.post(
            f"{self._base}/chat/completions",
            headers={"authorization": f"Bearer {self._key}"},
            json={"model": self.model, "temperature": 0, "response_format": {"type": "json_object"},
                  "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
            timeout=60,
        )
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]

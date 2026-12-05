"""How the agent reaches the Control Tower.

The agent has exactly two ways out:
- MCP tools (``/mcp``): its only way to act. Every call is checked by the Control Tower first.
- REST (``/api``): used only by the demo/eval tooling to play the user's phone and read results,
  never by the agent loop itself to act.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx


@dataclass
class Violation:
    rule_id: str
    rule_name: str
    severity: str
    message: str
    expected: str
    actual: str

    @classmethod
    def from_json(cls, d: dict[str, Any]) -> Violation:
        return cls(
            rule_id=str(d.get("rule_id", "")),
            rule_name=str(d.get("rule_name", "")),
            severity=str(d.get("severity", "")),
            message=str(d.get("message", "")),
            expected=str(d.get("expected", "")),
            actual=str(d.get("actual", "")),
        )


@dataclass
class ToolResult:
    """The envelope every Control Tower tool returns (docs/api.md, "Tool result envelope")."""

    tool: str
    allowed: bool
    stage: str
    result: Any
    violations: list[Violation] = field(default_factory=list)
    facts: str | None = None
    next: list[str] = field(default_factory=list)

    @classmethod
    def from_json(cls, tool: str, d: dict[str, Any]) -> ToolResult:
        return cls(
            tool=tool,
            allowed=bool(d.get("allowed", False)),
            stage=str(d.get("stage", "")),
            result=d.get("result"),
            violations=[Violation.from_json(v) for v in d.get("violations") or []],
            facts=d.get("facts") or d.get("error"),
            next=list(d.get("next") or []),
        )


class ToolTransport(Protocol):
    async def call(self, tool: str, args: dict[str, Any]) -> ToolResult: ...


class McpTransport:
    """Calls Control Tower tools over MCP (Streamable HTTP) with the official SDK."""

    def __init__(self, url: str) -> None:
        self.url = url
        self._client: Any = None

    async def __aenter__(self) -> McpTransport:
        from mcp import Client  # imported lazily so tests don't need a server

        self._client = Client(self.url, raise_exceptions=True)
        await self._client.__aenter__()
        return self

    async def __aexit__(self, *exc: object) -> None:
        if self._client is not None:
            await self._client.__aexit__(*exc)

    async def call(self, tool: str, args: dict[str, Any]) -> ToolResult:
        res = await self._client.call_tool(tool, args)
        payload: Any = res.structured_content
        if not isinstance(payload, dict):
            text = "".join(getattr(c, "text", "") for c in res.content)
            payload = json.loads(text) if text else {}
        if isinstance(payload, dict) and "allowed" not in payload and isinstance(payload.get("result"), dict):
            # Some servers wrap structured output as {"result": {...}}
            inner = payload["result"]
            if "allowed" in inner:
                payload = inner
        if res.is_error and "allowed" not in payload:
            payload = {"allowed": False, "stage": "", "result": None, "violations": [], "facts": str(payload)}
        return ToolResult.from_json(tool, payload)


class RestClient:
    """Thin REST client for the user-side and dashboard endpoints (demo, evals)."""

    def __init__(self, base_url: str, client: httpx.Client | None = None) -> None:
        self.base = base_url.rstrip("/")
        self.http = client or httpx.Client(timeout=20)

    def _req(self, method: str, path: str, body: Any = None, params: dict[str, Any] | None = None) -> Any:
        r = self.http.request(method, f"{self.base}{path}", json=body, params=params)
        r.raise_for_status()
        return r.json() if r.content else None

    def health(self) -> Any:
        return self._req("GET", "/health")

    def create_mandate(self, terms: dict[str, Any]) -> dict[str, Any]:
        return self._req("POST", "/api/mandates", terms)

    def run(self, run_id: str) -> dict[str, Any]:
        return self._req("GET", f"/api/runs/{run_id}")

    def user_approval(self, run_id: str, approve: bool) -> Any:
        return self._req("POST", f"/api/runs/{run_id}/user-approval", {"approve": approve})

    def sim_payment(self, pay_id: str, status: str) -> Any:
        return self._req("POST", f"/api/sim/payments/{pay_id}/outcome", {"status": status})

    def sim_installment(self, session_id: str, status: int) -> Any:
        return self._req("POST", f"/api/sim/installments/{session_id}/advance", {"status": status})

    def add_sim_product(self, product: dict[str, Any]) -> dict[str, Any]:
        return self._req("POST", "/api/sim/products", {k: v for k, v in product.items() if v is not None})

    def catalog(self) -> dict[str, Any]:
        return self._req("GET", "/api/catalog")

    def sim_plan(self, run_id: str, plan: dict[str, Any]) -> Any:
        return self._req("POST", f"/api/sim/runs/{run_id}/plan", plan)

    def sim_stock(self, offer_id: str, stock: int) -> Any:
        return self._req("POST", f"/api/sim/products/{offer_id}/stock", {"stock": stock})

    def sim_price(self, offer_id: str, price: float) -> Any:
        return self._req("POST", f"/api/sim/products/{offer_id}/price", {"price": price})

    def open_dispute(self, run_id: str, reason: str, note: str | None = None) -> dict[str, Any]:
        return self._req("POST", f"/api/runs/{run_id}/disputes", {"reason": reason, "note": note})

    def decide_dispute(self, dispute_id: str, accept: bool) -> dict[str, Any]:
        return self._req("POST", f"/api/disputes/{dispute_id}/merchant", {"accept": accept})

    def fault(self, run_id: str) -> dict[str, Any]:
        return self._req("GET", f"/api/runs/{run_id}/fault")

    def fixes(self, status: str = "pending") -> list[dict[str, Any]]:
        return self._req("GET", "/api/fixes", params={"status": status})

    def approve_fix(self, fix_id: str, operator: str) -> Any:
        return self._req("POST", f"/api/fixes/{fix_id}/approve", {"operator": operator})

    def run_eval_cases(self) -> dict[str, Any]:
        return self._req("POST", "/api/eval-cases/run")

    def metrics(self) -> dict[str, Any]:
        return self._req("GET", "/api/metrics")

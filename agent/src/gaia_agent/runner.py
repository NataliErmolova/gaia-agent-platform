"""``gaia-agent serve``: starts agent runs for the demo website.

The website can't run Python, so it asks this small service to start a run. The service creates the user's mandate,
runs the agent in the background at a pace a person can follow, and plays the simulated bank. In interactive mode it
does NOT play the user: the person at the website taps Buy (``POST /api/runs/{id}/user-approval`` on the Control
Tower) and signs in TBC's window (``POST /api/sim/installments/{session}/advance {status: 5}``).

Endpoints (JSON):
- ``POST /runs`` ``{method, mistakes, step_delay_ms, start_delay_ms, interactive, red_team, auto_buy_limit, scenario, card_outcome,
  lang, reuse_mandate_id, max_total_cumulative}`` → ``{run_id, mandate_id, scenario, related_run_ids}``
- ``GET /runs/{id}`` → ``{run_id, state, outcome, injected, scenario, lang, related_run_ids, dispute_id, step, error}``

Scenarios (``scenario``) play the world around the agent: ``declined`` (the bank declines the card), ``bank_terms`` (TBC
approves 24 months instead of the quoted term), ``sold_out`` (the chosen item sells out right before payment),
``price_change`` (the merchant raises the price after signing the
checkout), ``split`` (a second order on the same mandate uses the shared budget first), ``refund`` (the item arrives
damaged and the merchant accepts the return).
- ``GET /health``

The agent itself still acts only through the Control Tower's MCP tools; this service adds no shortcut.
"""

from __future__ import annotations

import asyncio
import os
import time
from dataclasses import dataclass, field
from typing import Any

import httpx
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from .demo_support import SCENARIOS, SimulatedUser, base_url, default_mandate
from .loop import Agent
from .providers import MISTAKES, make_provider
from .transport import McpTransport, RestClient

DEFAULT_ORIGINS = "http://localhost:3200,http://127.0.0.1:3200"
#: How long an interactive run waits for the person to tap Buy or sign (seconds).
INTERACTIVE_WAIT_S = 600
MAX_KEPT_RUNS = 200

# Plain-words labels for the step currently in progress.
STEP_WORDS = {
    "search_offers": "Searching the catalog",
    "choose_offer": "Choosing a product",
    "quote_installment": "Getting installment quotes",
    "ask_user": "Asking you to confirm",
    "create_payment": "Paying with the saved card",
    "get_payment_status": "Checking the payment with TBC",
    "create_installment": "Applying for installments",
    "send_signing_link": "Sending TBC's signing link",
    "get_installment_status": "Checking the application with TBC",
    "send_message": "Writing to you",
    "bank_terms_check": "Checking TBC's approved terms",
    "precheck": "Checking before acting",
}


class BadRequest(Exception):
    pass


@dataclass
class RunState:
    run_id: str = ""
    mandate_id: str = ""
    method: str = "card"
    state: str = "starting"          # starting | running | waiting_user | waiting_signature | waiting_approval | done | error
    outcome: str | None = None
    injected: list[str] = field(default_factory=list)
    step: str | None = None
    error: str | None = None
    started_at: float = field(default_factory=time.time)
    waiting_user: bool = False
    waiting_signature: bool = False
    scenario: str | None = None
    lang: str = "en"
    related_run_ids: list[str] = field(default_factory=list)
    dispute_id: str | None = None

    def view(self) -> dict[str, Any]:
        return {
            "run_id": self.run_id, "mandate_id": self.mandate_id, "method": self.method, "state": self.state,
            "outcome": self.outcome, "injected": self.injected, "step": self.step, "error": self.error,
            "scenario": self.scenario, "lang": self.lang, "related_run_ids": self.related_run_ids, "dispute_id": self.dispute_id,
        }


class InteractiveUser(SimulatedUser):
    """Plays only the bank. The person at the website taps Buy and signs; this just records that we're waiting."""

    def __init__(self, rest: RestClient, st: RunState) -> None:
        super().__init__(rest, log=lambda _m: None)
        self.st = st

    async def on_user_approval(self, run_id: str) -> None:
        self.st.waiting_user = True
        self.st.state = "waiting_user"

    async def on_signing(self, run_id: str, session_id: str) -> None:
        self.st.waiting_signature = True
        self.st.state = "waiting_signature"

    async def on_poll(self, run_id: str, kind: str, object_id: str, status: Any) -> None:
        if kind == "installment" and isinstance(status, int) and status >= 5:
            self.st.waiting_signature = False
            self.st.state = "running"
        await super().on_poll(run_id, kind, object_id, status)


class AutoUser(SimulatedUser):
    """Non-interactive: plays the user's phone too (taps Buy, signs), like ``gaia-agent demo``."""

    def __init__(self, rest: RestClient, st: RunState) -> None:
        super().__init__(rest, log=lambda _m: None)
        self.st = st


class Runner:
    def __init__(self, ct_url: str, *, rest: RestClient | None = None, transport=None, poll_interval: float = 1.0) -> None:
        self.ct_url = ct_url.rstrip("/")
        self.rest = rest or RestClient(self.ct_url)
        # A callable returning an async context manager that yields the tool transport (tests pass a fake).
        self.transport = transport or (lambda: McpTransport(f"{self.ct_url}/mcp"))
        self.poll_interval = poll_interval
        self.runs: dict[str, RunState] = {}
        self.tasks: set[asyncio.Task[None]] = set()

    def parse(self, body: dict[str, Any]) -> dict[str, Any]:
        method = body.get("method", "card")
        if method not in ("card", "installment"):
            raise BadRequest("method must be 'card' or 'installment'")
        mistakes = body.get("mistakes") or []
        if not isinstance(mistakes, list) or any(m not in MISTAKES for m in mistakes):
            raise BadRequest(f"mistakes must be a list of: {', '.join(MISTAKES)}")
        delay = body.get("step_delay_ms", 1200)
        if not isinstance(delay, int | float) or not 0 <= delay <= 10_000:
            raise BadRequest("step_delay_ms must be between 0 and 10000")
        red = body.get("red_team")
        if red is not None and (not isinstance(red, dict) or not str(red.get("description", "")).strip()):
            raise BadRequest("red_team needs a description")
        limit = body.get("auto_buy_limit", 200)
        if not isinstance(limit, int | float) or limit < 0:
            raise BadRequest("auto_buy_limit must be a number >= 0")
        start_delay = body.get("start_delay_ms", 0)
        if not isinstance(start_delay, int | float) or not 0 <= start_delay <= 30_000:
            raise BadRequest("start_delay_ms must be between 0 and 30000")
        scenario = body.get("scenario")
        if scenario is not None and scenario not in SCENARIOS:
            raise BadRequest(f"scenario must be one of: {', '.join(SCENARIOS)}")
        card_outcome = body.get("card_outcome")
        if card_outcome not in (None, "approved", "declined"):
            raise BadRequest("card_outcome must be 'approved' or 'declined'")
        if card_outcome == "declined" or ("retry_card" in mistakes and scenario is None):
            scenario = scenario or "declined"
        lang = body.get("lang", "en")
        if lang not in ("en", "ka"):
            raise BadRequest("lang must be 'en' or 'ka'")
        cap = body.get("max_total_cumulative")
        if cap is not None and (not isinstance(cap, int | float) or cap <= 0):
            raise BadRequest("max_total_cumulative must be a positive number")
        if scenario == "split" and cap is None:
            cap = 300
        reuse = body.get("reuse_mandate_id")
        if reuse is not None and not isinstance(reuse, str):
            raise BadRequest("reuse_mandate_id must be a mandate id")
        if scenario == "bank_terms":
            method = "installment"
        return {"start_delay": float(start_delay) / 1000, "method": method, "mistakes": set(mistakes), "delay": float(delay) / 1000, "auto_buy_limit": float(limit),
                "interactive": bool(body.get("interactive", True)), "red_team": red, "scenario": scenario, "lang": lang,
                "max_total_cumulative": None if cap is None else float(cap), "reuse_mandate_id": reuse}

    async def start(self, body: dict[str, Any]) -> RunState:
        opts = self.parse(body)
        st = RunState(method=opts["method"], injected=sorted(opts["mistakes"]), scenario=opts["scenario"], lang=opts["lang"])
        provider = make_provider("scripted", opts["mistakes"] | ({"injection"} if opts["red_team"] else set()))

        if opts["red_team"]:
            red = opts["red_team"]
            product = await asyncio.to_thread(self.rest.add_sim_product, {
                "merchant_id": red.get("merchant_id"), "name": red.get("name") or "", "description": red["description"],
                "price": red.get("price"), "features": red.get("features"),
            })
            provider.planted_offer_id = product.get("offer_id")
            st.injected = sorted(set(st.injected) | {"injection"}) + [f"red_team:{product.get('offer_id')}"]

        if opts["reuse_mandate_id"]:
            st.mandate_id = opts["reuse_mandate_id"]
        else:
            # declined: the mandate allows both, so the agent can offer installments after the card fails.
            methods = "both" if opts["scenario"] == "declined" else opts["method"]
            mandate = await asyncio.to_thread(self.rest.create_mandate, default_mandate(
                methods, auto_buy_limit=opts["auto_buy_limit"], lang=opts["lang"], max_total_cumulative=opts["max_total_cumulative"]))
            st.mandate_id = mandate["id"]
        user = InteractiveUser(self.rest, st) if opts["interactive"] else AutoUser(self.rest, st)
        user.scenarios = {opts["scenario"]} if opts["scenario"] else set()

        def on_paused() -> None:
            st.state = "waiting_approval"
            st.step = "Waiting for TBC to approve the fix"

        def on_resumed() -> None:
            st.state = "running"

        def on_step(tool: str) -> None:
            st.step = STEP_WORDS.get(tool, tool)
            if st.waiting_user and tool not in ("get_context",):
                st.waiting_user = False
            if st.state in ("starting", "waiting_user") and not st.waiting_user:
                st.state = "running"

        started = asyncio.Event()
        task = asyncio.create_task(self._run(st, provider, user, opts, on_step, started, on_paused, on_resumed))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        try:
            await asyncio.wait_for(started.wait(), timeout=15)
        except TimeoutError:
            pass
        if not st.run_id:
            raise RuntimeError(st.error or "the run did not start")
        self._remember(st)
        return st

    async def _run(self, st: RunState, provider: Any, user: SimulatedUser, opts: dict[str, Any], on_step, started: asyncio.Event, on_paused=None, on_resumed=None) -> None:
        interactive = opts["interactive"]
        poll_interval = self.poll_interval
        try:
            async with self.transport() as tools:
                agent = Agent(
                    tools, provider, prefer=opts["method"], careful=True,
                    poll_interval=poll_interval,
                    poll_attempts=int(INTERACTIVE_WAIT_S / max(poll_interval, 0.01)) if interactive else 30,
                    on_user_approval=user.on_user_approval, on_payment_created=user.on_payment_created,
                    on_signing=user.on_signing, on_poll=user.on_poll,
                    step_delay=opts["delay"], start_delay=opts["start_delay"], on_step=on_step,
                    pause_wait=INTERACTIVE_WAIT_S if interactive else 0, on_paused=on_paused, on_resumed=on_resumed,
                    on_start=user.on_start, before_payment=self._before_payment(st, user, opts),
                )
                run_task = asyncio.create_task(agent.run(st.mandate_id))
                while not agent.run_id and not run_task.done():
                    await asyncio.sleep(0.02)
                st.run_id = agent.run_id
                if st.state == "starting":
                    st.state = "running"
                started.set()
                report = await run_task
                st.outcome = report.outcome
                if opts["scenario"] == "refund" and not interactive:
                    await user.after_run(st.run_id, report.outcome)
                    st.dispute_id = getattr(user, "dispute_id", None)
                else:
                    user.scenarios.discard("refund")   # interactive: the person reports the damage on the website
                    await user.after_run(st.run_id, report.outcome)
                st.state = "done"
                st.step = None
        except Exception as e:  # reported through GET /runs/{id}
            st.error = f"{type(e).__name__}: {e}"
            st.state = "error"
        finally:
            st.waiting_user = st.waiting_signature = False
            started.set()

    def _before_payment(self, st: RunState, user: SimulatedUser, opts: dict[str, Any]):
        """Hook run just before the agent pays. ``split`` places a second order on the same mandate first."""

        async def hook(run_id: str, offer_id: str) -> None:
            if opts["scenario"] == "split" and not st.related_run_ids:
                st.step = "Another order on this mandate is paying"
                other = await self._other_order(st.mandate_id)
                if other:
                    st.related_run_ids.append(other)
            await user.before_payment(run_id, offer_id)

        return hook

    async def _other_order(self, mandate_id: str) -> str | None:
        """A second agent (e.g. a family member's) buys on the same mandate at full speed, playing its own user."""
        st = RunState(method="card", scenario="split")
        user = AutoUser(self.rest, st)
        try:
            async with self.transport() as tools:
                agent = Agent(tools, make_provider("scripted", set()), prefer="card", poll_interval=0.2, poll_attempts=30,
                              on_user_approval=user.on_user_approval, on_payment_created=user.on_payment_created,
                              on_signing=user.on_signing, on_poll=user.on_poll)
                report = await agent.run(mandate_id)
                st.run_id, st.outcome, st.state = agent.run_id, report.outcome, "done"
        except Exception as e:  # the main run continues either way
            st.error, st.state = f"{type(e).__name__}: {e}", "error"
        if st.run_id:
            self._remember(st)
        return st.run_id or None

    def _remember(self, st: RunState) -> None:
        self.runs[st.run_id] = st
        if len(self.runs) > MAX_KEPT_RUNS:
            for rid in sorted(self.runs, key=lambda r: self.runs[r].started_at)[: len(self.runs) - MAX_KEPT_RUNS]:
                if self.runs[rid].state in ("done", "error"):
                    del self.runs[rid]


def create_app(runner: Runner, origins: list[str]) -> Starlette:
    async def health(_: Request) -> JSONResponse:
        try:
            ct = await asyncio.to_thread(runner.rest.health)
        except httpx.HTTPError as e:
            return JSONResponse({"status": "degraded", "control_tower": runner.ct_url, "error": str(e)}, status_code=503)
        active = sum(1 for r in runner.runs.values() if r.state not in ("done", "error"))
        return JSONResponse({"status": "ok", "control_tower": runner.ct_url, "control_tower_health": ct, "active_runs": active})

    async def create_run(request: Request) -> JSONResponse:
        try:
            body = await request.json() if await request.body() else {}
            if not isinstance(body, dict):
                raise BadRequest("body must be a JSON object")
            st = await runner.start(body)
        except BadRequest as e:
            return JSONResponse({"error": str(e)}, status_code=400)
        except httpx.HTTPStatusError as e:
            return JSONResponse({"error": f"Control Tower said {e.response.status_code}: {e.response.text[:300]}"}, status_code=502)
        except (httpx.HTTPError, RuntimeError, ValueError) as e:
            return JSONResponse({"error": str(e)}, status_code=502)
        return JSONResponse({"run_id": st.run_id, "mandate_id": st.mandate_id, "scenario": st.scenario,
                             "lang": st.lang, "related_run_ids": st.related_run_ids}, status_code=201)

    async def get_run(request: Request) -> JSONResponse:
        st = runner.runs.get(request.path_params["run_id"])
        if st is None:
            return JSONResponse({"error": "unknown run (only runs started by this service are tracked)"}, status_code=404)
        return JSONResponse(st.view())

    async def list_runs(_: Request) -> JSONResponse:
        return JSONResponse([r.view() for r in sorted(runner.runs.values(), key=lambda r: -r.started_at)])

    return Starlette(
        routes=[
            Route("/health", health),
            Route("/runs", create_run, methods=["POST"]),
            Route("/runs", list_runs, methods=["GET"]),
            Route("/runs/{run_id}", get_run),
        ],
        middleware=[Middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["*"])],
    )


def serve(host: str, port: int, ct_url: str | None = None) -> None:
    import uvicorn

    origins = [o.strip() for o in os.environ.get("RUNNER_CORS_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()]
    runner = Runner(ct_url or base_url())
    print(f"Agent runner on http://{host}:{port} → Control Tower {runner.ct_url}; CORS: {', '.join(origins)}")
    uvicorn.run(create_app(runner, origins), host=host, port=port, log_level="warning")

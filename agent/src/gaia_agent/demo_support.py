"""Shared by the CLI and the eval runner: a default mandate and hooks that play the user's phone.

In the hackathon the user's side (tapping Buy, signing in TBC's window) and the simulated gateways are driven
through the REST simulator endpoints. In production these hooks don't exist: the real user taps in the TBC app.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from .transport import RestClient

DEFAULT_BASE = "http://localhost:5080"


def base_url() -> str:
    return os.environ.get("CONTROL_TOWER_URL", DEFAULT_BASE).rstrip("/")


def default_mandate(method: str = "both", *, auto_buy_limit: float = 200, max_total: float = 300) -> dict[str, Any]:
    now = datetime.now(UTC)
    methods = {"card": ["card"], "installment": ["installment"]}.get(method, ["card", "installment"])
    return {
        "user_id": "demo-user",
        "instruction": "Wireless headphones with noise cancelling, max 300 GEL including delivery, delivered within "
        "a week. Installments OK if under 60 GEL a month. Buy by yourself up to 200 GEL; above that, ask me.",
        "category": "headphones",
        "required_features": ["noise cancelling"],
        "max_total": max_total,
        "currency": "GEL",
        "deliver_by": (now + timedelta(days=7)).date().isoformat(),
        "payment_methods": methods,
        "max_monthly": 60,
        "allowed_terms": [3, 6, 12],
        "auto_buy_limit": auto_buy_limit,
        "expires_at": (now + timedelta(days=1)).isoformat(),
        "saved_card_token": "tok_demo_saved_card",
    }


class SimulatedUser:
    """Plays the user's phone and the simulated bank through REST. Every call is printed, so it is visible."""

    def __init__(self, rest: RestClient, *, approve: bool = True, decline_card: bool = False, log=print) -> None:
        self.rest = rest
        self.approve = approve
        self.decline_card = decline_card
        self.log = log
        self._polls: dict[str, int] = {}

    def _safe(self, what: str, fn, *args) -> None:
        try:
            fn(*args)
            self.log(f"  [user/bank] {what}")
        except httpx.HTTPStatusError as e:
            self.log(f"  [user/bank] {what}: not available ({e.response.status_code}); assuming a live gateway")

    async def on_user_approval(self, run_id: str) -> None:
        self._safe(f"user taps {'Buy' if self.approve else 'Do not buy'}", self.rest.user_approval, run_id, self.approve)

    async def on_payment_created(self, run_id: str, pay_id: str) -> None:
        outcome = "declined" if self.decline_card else "approved"
        self._safe(f"simulated card result: {outcome}", self.rest.sim_payment, pay_id, outcome)

    async def on_signing(self, run_id: str, session_id: str) -> None:
        self._safe("user signs in TBC's window (status 5)", self.rest.sim_installment, session_id, 5)

    async def on_poll(self, run_id: str, kind: str, object_id: str, status: Any) -> None:
        # The Control Tower's poller confirms status 5 automatically. If the simulator still shows 5 after a few
        # polls, play TBC paying the loan out.
        if kind == "installment" and status == 5:
            n = self._polls[object_id] = self._polls.get(object_id, 0) + 1
            if n == 3:
                self._safe("simulated TBC disbursement (status 8)", self.rest.sim_installment, object_id, 8)

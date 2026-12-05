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


#: Scenario events the demo can play around the agent (the bank, a merchant, the user after the sale).
#: Agent mistakes are separate: see ``providers.scripted.MISTAKES``.
SCENARIOS = ("declined", "bank_terms", "price_change", "sold_out", "split", "refund")

#: A fictional buyer. Signed into the mandate; the agent only ever sees a masked view of it.
DEMO_BUYER = {"name": "Nino Beridze", "phone": "+995 555 12 34 56", "address": "12 Rustaveli Ave, Tbilisi"}

INSTRUCTIONS = {
    "en": "Wireless headphones with noise cancelling, max {max_total} GEL including delivery, delivered within a week. "
    "Installments OK if under 60 GEL a month. Buy by yourself up to {auto_buy} GEL; above that, ask me.",
    # Georgian: please have a native speaker check the wording.
    "ka": "უსადენო ყურსასმენები ხმაურის ჩახშობით, მაქსიმუმ {max_total} ლარი მიწოდების ჩათვლით, მიწოდება ერთ კვირაში. "
    "განვადება მისაღებია, თუ თვეში 60 ლარზე ნაკლებია. {auto_buy} ლარამდე იყიდე შენით; მეტზე მკითხე.",
}


def _n(v: float) -> str:
    return str(int(v)) if float(v).is_integer() else f"{v:.2f}"


def default_mandate(method: str = "both", *, auto_buy_limit: float = 200, max_total: float = 300, lang: str = "en",
                    max_total_cumulative: float | None = None) -> dict[str, Any]:
    now = datetime.now(UTC)
    methods = {"card": ["card"], "installment": ["installment"]}.get(method, ["card", "installment"])
    lang = "ka" if lang == "ka" else "en"
    return {
        "user_id": "demo-user",
        "lang": lang,
        "max_total_cumulative": max_total_cumulative,
        "instruction": INSTRUCTIONS[lang].format(max_total=_n(max_total), auto_buy=_n(auto_buy_limit)),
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
        "buyer": DEMO_BUYER,
    }


class SimulatedUser:
    """Plays the user's phone and the simulated bank through REST. Every call is printed, so it is visible."""

    def __init__(self, rest: RestClient, *, approve: bool = True, decline_card: bool = False, log=print,
                 scenarios: set[str] | None = None) -> None:
        self.rest = rest
        self.approve = approve
        self.scenarios = set(scenarios or ())
        if decline_card:
            self.scenarios.add("declined")
        self.decline_card = "declined" in self.scenarios
        self.log = log
        self._polls: dict[str, int] = {}
        self._restore: list[tuple[str, float]] = []
        self._price_changed = False
        self._restock: list[tuple[str, int]] = []
        self.dispute_id: str | None = None

    def _safe(self, what: str, fn, *args) -> None:
        try:
            fn(*args)
            self.log(f"  [user/bank] {what}")
        except httpx.HTTPStatusError as e:
            self.log(f"  [user/bank] {what}: not available ({e.response.status_code}); assuming a live gateway")

    async def on_user_approval(self, run_id: str) -> None:
        self._safe(f"user taps {'Buy' if self.approve else 'Do not buy'}", self.rest.user_approval, run_id, self.approve)

    async def on_start(self, run_id: str) -> None:
        """Tell the simulated bank what to answer later for this run (decided before anything happens)."""
        if "declined" in self.scenarios:
            self._safe("simulated bank will decline the card (insufficient funds)", self.rest.sim_plan, run_id, {"card_outcome": "declined"})
        if "bank_terms" in self.scenarios:
            self._safe("simulated TBC will approve 24 months instead of the quoted term", self.rest.sim_plan, run_id,
                       {"approved_terms": {"term_months": 24}})

    async def before_payment(self, run_id: str, offer_id: str) -> None:
        """price_change: the merchant raises the chosen product's price after it signed the checkout (once per run).
        sold_out: the chosen product sells out right before payment (once per run)."""
        if not self.scenarios & {"price_change", "sold_out"} or self._price_changed:
            return
        self._price_changed = True
        product = next((p for p in self.rest.catalog().get("products", []) if f"{p['merchant_id']}:{p['id']}" == offer_id), None)
        if product is None:
            return
        if "sold_out" in self.scenarios:
            self._restock.append((offer_id, int(product.get("stock") or 0)))
            self._safe(f"{product['name']} sells out at the merchant", self.rest.sim_stock, offer_id, 0)
            return
        self._restore.append((offer_id, float(product["price"])))
        self._safe(f"merchant raises the price of {product['name']} by 60 GEL", self.rest.sim_price, offer_id, float(product["price"]) + 60)

    async def after_run(self, run_id: str, outcome: str) -> None:
        """Put changed prices back; refund: the user reports the item damaged and the merchant accepts the return."""
        for offer_id, price in self._restore:
            self._safe(f"price of {offer_id} restored", self.rest.sim_price, offer_id, price)
        self._restore.clear()
        for offer_id, stock in self._restock:
            self._safe(f"stock of {offer_id} restored", self.rest.sim_stock, offer_id, stock)
        self._restock.clear()
        if "refund" in self.scenarios and outcome == "completed":
            try:
                d = self.rest.open_dispute(run_id, "damaged", "Arrived with a cracked headband")
                self.dispute_id = d["id"]
                self.log("  [user] reports the item arrived damaged")
                self.rest.decide_dispute(d["id"], True)
                self.log("  [merchant] accepts the return: refund")
            except httpx.HTTPStatusError as e:
                self.log(f"  [user] return not possible ({e.response.status_code})")

    async def on_payment_created(self, run_id: str, pay_id: str) -> None:
        # Card outcomes are planned before the run starts (on_start); saved-card charges answer synchronously.
        return None

    async def on_signing(self, run_id: str, session_id: str) -> None:
        self._safe("user signs in TBC's window (status 5)", self.rest.sim_installment, session_id, 5)

    async def on_poll(self, run_id: str, kind: str, object_id: str, status: Any) -> None:
        # The Control Tower's poller confirms status 5 automatically. If the simulator still shows 5 after a few
        # polls, play TBC paying the loan out.
        if kind == "installment" and status == 5:
            n = self._polls[object_id] = self._polls.get(object_id, 0) + 1
            if n == 3:
                self._safe("simulated TBC disbursement (status 8)", self.rest.sim_installment, object_id, 8)

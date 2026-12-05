# ADR 006: Messages to users are templates filled by code

- **Status:** accepted (5 Dec 2026)

## Decision
The agent writes messages like `"{offer.name} costs {offer.total}, arrives {offer.delivery_date}"`. Code fills the
values from verified data. Purchase statuses come only from `{payment.status}` / `{installment.status}`, which render
verified states only. Free-text numbers and statuses are still scanned (R12, R13) as a backstop.

## Why
It turns "the agent stated a wrong price" from a caught error into an impossible one: the biggest single reduction in
mistakes, and it keeps checks simple.

## Consequences
The agent's prompt must teach the placeholders; unknown placeholders are rejected (R02).

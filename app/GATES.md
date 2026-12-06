> **Historical (2026-12-05, before the final build).** Superseded: the Swagger check ran (`../zoommer-mock/VALIDATION-SWAGGER.md`), Solana devnet is funded and tested (`SOLANA-PROOF.md`), `e2e-money.js` was replaced by `e2e-agent.js`. Current results: `REPORT.md`.

# Compatibility gates — results (2026-12-05, real runs)

| Gate | Result | Evidence |
|---|---|---|
| 1 Zoommer Swagger audit | **Not run** — `zoommer-swagger.json` not found on the demo machine, devbox or the Mac | — |
| 2 Flitt sandbox | **PASS, all 4** | `scripts/probe-preauth.js`, `scripts/test-handlers.js` (11/11), `scripts/e2e-money.js` (10/10) |
| 3 Solana devnet | **Blocked**: RPC airdrop closed (410); fund `3bzwZcYXtZHbA9zBnEtNhr5vCB5aC7fYcfWeEHVn3eFC` at faucet.solana.com | code ready: `src/solana.js`, `src/handlers.js` |
| 4 Shared contract | **Done**: `src/contracts.ts` | handlers implement it: `src/handlers.js` |

## Gate 2 detail (merchant 1549901, test cards)
- `checkout/url` + `preauth=Y` → payment page; after test card: `order_status=approved`, `capture_status=hold`.
- `capture/order_id` → `capture_status=captured` (note: `capture_amount` comes back in GEL, "65", not tetri).
- `reverse/order_id` after capture → `order_status=reversed`, `reversal_amount=6500`. Reverse on a hold releases it.
- `required_rectoken=Y` → `rectoken` returned by status after the card step.
- `recurring` with rectoken → approved server-to-server, no 3DS; with `preauth=Y` it holds, then capture works.
- Decline card 4444111155556666 → page shows "2000 declined"; order stays `processing` (shopper may retry) — never paid.
- Production: recurring needs Flitt's approval (per docs), sandbox allows it.

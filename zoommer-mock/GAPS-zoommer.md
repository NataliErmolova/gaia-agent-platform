# Gaps — Zoommer (business) side

Classification (project owner's rule): **1** = exists in Zoommer's Swagger → mirrored exactly; **2** = thin adapter state →
ours, labelled ours; **3** = the shop / PSP / bank would have to add it → built in the mock as an extension
(`ge.zoommer.*` namespace, `/ext/*` routes). This file lists every 2 and 3 (for merging into the top-level GAPS.md).

## 3 — Zoommer (or its PSP) would have to add

| # | Gap | Built in the mock as |
|---|---|---|
| Z1 | No UCP surface at all: no business profile, no MCP/REST UCP endpoint, no signing key. | `/.well-known/ucp`, `POST /ucp/mcp` (13 shopping tools), ES256 key in `keys[]` |
| Z2 | No OAuth authorization server: Zoommer's login is phone + OTP returning its own JWT; no authorize/consent page, PKCE, token, revoke, RFC 8414/9728 metadata, UCP scopes. | `/oauth/authorize` (+ `/oauth/authorize/decision`), `/oauth/token`, `/oauth/revoke`, both `.well-known` documents; scopes `dev.ucp.shopping.checkout:manage`, `dev.ucp.shopping.order:read` |
| Z3 | OTP is not purpose-bound: one code type for website login; linking an agent needs a code that is only delivered by SMS and only usable for consent. | `purpose: "oauth"` [EXT] on `/v1/Users/generate-and-send-otp`, real random codes sent via the SMS gateway |
| Z4 | No server-to-server way to take a payment already held by a PSP or on-chain: `/v1/Payments/start` only returns a hosted-page redirect for a human. | `POST /ext/agent-payments/settlement` (`ge.zoommer.agent_payments`): signed by the control plane, Zoommer re-verifies Flitt `status/order_id` or devnet `getTransaction` itself |
| Z5 | Stock is only taken when money is captured, and Zoommer's own flow oversells (negative stock). An agent hold needs an atomic check-and-take with a refusal. | `markPaidByAgent`: synchronous check + take, `409 OUT_OF_STOCK`, order stays unpaid |
| Z6 | No way to learn about refunds / disputes done outside Zoommer's own Flitt checkout. | `POST /ext/agent-payments/refund` (`refund` / `dispute_opened` / `dispute_resolved`) → UCP adjustments, append-only |
| Z7 | No order webhooks to platforms (UCP: SHOULD) and no merchant signature on them. | Webhooks to the platform's order `webhook_url`, `X-Merchant-Signature` + `Webhook-Id` / `Webhook-Timestamp` |
| Z8 | AP2 mandates are stored, not verified (no SD-JWT / key-binding verification, no check that the mandate's cart hash equals the signed checkout). | Stored on the checkout; control plane is trusted for it (documented) |
| Z9 | Payment references are not bound to a mandate: Zoommer does not check the Flitt `merchant_data` / Solana memo (`ap2:<hash>`) the control plane writes, so any unused, verified payment of the exact amount to the merchant can settle a checkout. | Shared ledger `data/used-psp-refs.json` (`src/ext/ledger.ts`): a reference settles / refunds / buys x402 once, ever (survives restart and demo reset); Zoommer website Flitt orders (`db.payments`) are refused; an OUT_OF_STOCK or cancelled-during-verification hold is burned. |
| Z10 | A Solana transfer carries no checkout reference (memo / reference key), so any confirmed transfer of the right amount to the merchant/escrow could be claimed once for any order of that amount. | Amount + receiver + mint + confirmation + single use only |
| Z11 | Flitt sandbox exposes no dispute / chargeback API; disputes cannot be verified with the PSP. | Recorded as reported by the signed call |
| Z12 | No paid, verifiable stock read for agents (x402 has no UCP touchpoint). | `GET /ext/x402/verified-stock/:productId` (`ge.zoommer.x402_verified_stock`), devnet-verified, replay-protected |
| Z13 | No payment handler definitions for "card held by the platform's control plane" or "tGEL on Solana". | `ge.zoommer.payment.flitt_card`, `ge.zoommer.payment.solana_tgel` (schemas + specs) |
| Z14 | `ge.zoommer.*` schemas must live on `https://zoommer.ge` (namespace authority binding); the mock cannot serve that host. | Canonical URLs on zoommer.ge, identical copies served by the mock (DECISIONS-zoommer.md #2) |
| Z15 | UCP has no order cancel / return / refund operation (the `order:manage` scope names them, no tool defines them). | Not exposed over UCP; refunds arrive via Z6 and show up as adjustments |
| Z16 | Agent-paid orders have no Zoommer `Payment` record, so Zoommer's own admin refund / customer cancel can't reverse them. | 409 `NO_PAYMENT`; refunds go through the control plane + Z6 |

## 2 — Thin adapter state (ours)

| # | State | Why Zoommer doesn't have it |
|---|---|---|
| A1 | UCP guest / linked carts (`cart_<uuid>`) | Zoommer carts are per logged-in user (the website cart) |
| A2 | UCP checkout sessions (`chk_<uuid>`), status machine, frozen terms, `expires_at` | Zoommer goes cart → order directly |
| A3 | Idempotency records for `complete_checkout` / `cancel_checkout` / `cancel_cart` | No idempotency keys in the Swagger |
| A4 | Zoommer order id ↔ UCP checkout id map | — |
| A5 | Order adjustments (refund / dispute / cancellation) | Zoommer has statuses, not an adjustment ledger |
| A6 | Settlement records (idempotent per checkout) | — |
| A7 | OAuth grants, codes, tokens, purpose-bound OTPs | see Z2/Z3 |
| A8 | Platform-profile cache | — |
| A9 | Demo products 900001–900003 and categories 901–904, demo stock rules | not scraped (CONTRACT §7) |

## 1 — Mirrored from the Swagger (used by the adapter via in-process HTTP)

`/v1/Products/search`, `/v1/Products/details`, `/v1/Users/profile`, `/v1/Cart` (GET/POST/DELETE),
`/v1/PromoCodes/set`, `/v1/Orders/checkout`, `/v1/Orders/get-order`, `/v1/Orders/cancel`,
`/v1/Users/generate-and-send-otp`, `/v1/Account/login`.

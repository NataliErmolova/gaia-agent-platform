# Zoommer mock store (DEMO — not zoommer.ge)

A mock of the Zoommer shop for the GAIA Agentic Payments hackathon. A person buys exactly as on zoommer.ge:
browse → product → add to cart → checkout (შეკვეთის დეტალები) → შემდეგი → pay on the **real Flitt sandbox page**
→ back to the shop → order paid. Cancel or return → refund through Flitt `reverse`. A declined card shows a failed
payment that can be retried.

| What | Real or mock |
|---|---|
| API paths, params, field names | Real: mirrored from `zoommer-swagger.json`; every response carries the Swagger model's full field set (null where unknown) |
| Catalog (100 phones: names, prices, old prices, monthly price, specs, branch availability) | Real: scraped zoommer.ge, `../catalog/zoommer/phones.jsonl`; images hotlinked from zoommer's CDN |
| Card payment and refund | Real Flitt **sandbox** (merchant 1549901, test cards only) |
| Users, OTP, stock counts, addresses, delivery fees, promo codes, branch hours | Mock (see Assumptions) |
| Admin back-office | Ours (the Swagger has none) |
| Assistant launcher + modal on the shop | Ours: iframe of the control plane's `/w/assistant` (DECISIONS #54) |

Every page carries a "DEMO — not zoommer.ge" bar. No real credentials are collected: login is a random 6-digit demo OTP
sent through the mock SMS gateway (the website login response also shows it as `demoOtp`), card data is typed only on
Flitt's own page.

## Run

```bash
npm install
./run.sh                                   # (re)starts detached on 100.80.255.1:4300, log data/server.log, pid data/server.pid
HOST=127.0.0.1 PORT=4300 npm start         # or in the foreground · shop /shop · admin /admin · Swagger UI /docs
node scripts/e2e.mjs                       # headless customer run against the Flitt sandbox (needs ../app's playwright)
node scripts/validate-ucp.mjs              # every UCP tool over MCP, validated with ucp-schema → VALIDATION-UCP.md
node scripts/test-oauth.mjs                # identity linking (PKCE, codes, refresh, revoke, 401s)
node scripts/test-ext.mjs                  # settlement / refund / x402 / webhooks against real Flitt sandbox + devnet
npm run typecheck
```

The three test scripts start their own server on a free port plus a stub control plane (own P-256 key, SMS inbox,
webhook sink: `scripts/lib/harness.mjs`); they never touch :4300.

## Agent layer (UCP 2026-08-25 business side, `app/docs/CONTRACT.md` §1–7)

| What | Where |
|---|---|
| Business profile | `GET /.well-known/ucp` (Cache-Control public, max-age=300; ES256 key `zoommer-2026-12`) |
| UCP shopping over MCP | `POST /ucp/mcp` — streamable HTTP, stateless, JSON responses; 13 tools from `mcp.openrpc.json` |
| Identity linking | OAuth 2.0 code + PKCE S256 over Zoommer's phone OTP: `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, `/oauth/authorize`, `/oauth/token`, `/oauth/revoke`; client `zoommer-chat-assistant`, redirect `C/oauth/callback` |
| Extensions (ours, `ge.zoommer.*`) | `POST /ext/agent-payments/settlement`, `POST /ext/agent-payments/refund`, `GET /ext/x402/verified-stock/:productId`, order webhooks to C; schemas `/ucp/schemas/*.json` |
| Demo scenarios | `GET /demo-admin/scenario`, `POST /demo-admin/scenario/restock` (no `productId`: iPhone 16 and black case 900005), `POST /demo-admin/scenario/out-of-stock`, `POST /demo-admin/orders/:id/deliver`, `POST /demo-admin/reset` |

Env: `PUBLIC_UCP_BASE` (public origin = OAuth issuer, default `http://HOST:PORT`), `CP_BASE_URL` (control plane, default
`http://100.80.255.1:8880`; its port is also the shop's assistant iframe port), `CP_PUBLIC_URL` (assistant iframe URL for an https shop), `PLATFORM_PROFILE_OVERRIDE_URL`, `SMS_GATEWAY_URL` / `SMS_GATEWAY_KEY`, `ORDER_WEBHOOK_URL`,
`SOLANA_RPC_URL`, `UCP_ALLOWED_PROFILE_ORIGINS`, `ZOOMMER_SCHEMA_AUTHORITY`. Choices: `DECISIONS-zoommer.md`; what Zoommer
would have to add: `GAPS-zoommer.md`; validation run: `VALIDATION-UCP.md`.

Env: `FLITT_MERCHANT` / `FLITT_SECRET` (default sandbox 1549901 / test), `PUBLIC_BASE_URL` (only if Flitt can reach
this server; then `server_callback_url` is sent), `DEMO_ADMIN_TOKEN` (protects `/demo-admin/*`), `JWT_SECRET`.

Test cards (expiry 12/30, CVV 123): `4444555511116666` approves, `4444111155556666` declines.

## Payments, the Zoommer way

```
shop ──POST /v1/Orders/checkout──▶ order PENDING_PAYMENT
     ──POST /v1/Payments/start {orderId}──▶ Flitt checkout/url (amount in tetri, order_id gaia-zm-<order>-<payment>-<t>,
                                           response_url = /v1/Payments/result/<paymentId>/true)
     ◀── payRedirectUrl (Flitt page) ── browser goes there, shopper pays
Flitt ──POST form to response_url──▶ /v1/Payments/result/{paymentId}/{success}
     server IGNORES the posted fields and {success}; it calls Flitt status/order_id, checks signature, amount
     and currency, then: approved → PAID (stock taken) · declined/expired/declined-attempt → PAYMENT_FAILED
     ──303──▶ /shop#/order/<id>?payment=success|failed|pending
```

- A background poller re-reads Flitt every 10 s for open payments, because on a declined card Flitt shows "Declined"
  on its own page and never redirects back. Observed in the sandbox: a declined attempt leaves `order_status`
  `processing` with `response_code` 1097 ("Decline, refer to card issuer"); we treat a `processing` status with a
  non-zero response code as a failed attempt.
- Retry: `POST /v1/Payments/start` on a `PAYMENT_FAILED` order opens a new Flitt order id.
- Refund: cancel of a `PAID` order, or admin "accept return" / "refund", calls Flitt `reverse/order_id` for the full
  amount, re-reads status, and marks the order `REFUNDED` only once Flitt says `reversed`.
- `/v1/Payments/tbcresult/{paymentId}` is served by the same handler as `/result`.

## Order lifecycle

```
PENDING_PAYMENT ─Flitt approved─▶ PAID ─ship─▶ SHIPPED ─deliver─▶ DELIVERED
PENDING_PAYMENT ─Flitt declined─▶ PAYMENT_FAILED ─retry─▶ PENDING_PAYMENT
PENDING_PAYMENT | PAYMENT_FAILED ─cancel─▶ CANCELLED                 (no money moved)
PAID ─customer cancel─▶ Flitt reverse ─▶ REFUNDED
PAID | SHIPPED | DELIVERED ─return-order─▶ RETURN_REQUESTED ─admin accept─▶ Flitt reverse ─▶ REFUNDED
```

## Routes

Zoommer (Swagger paths): Account/login, Users/generate-and-send-otp, Users/profile, Address, Products/v3, Products/search,
Products/details, Products/check-availability, Categories, Cart, Orders/checkout, Orders, Orders/get-order,
Orders/cancel, Orders/cancel-post, Orders/check-cart, Orders/return-order (GET, POST), Payments/start,
Payments/result/{paymentId}/{success}, Payments/tbcresult/{paymentId}, Deliveries, Shops/branches, Shops/cities,
Content/cities, PromoCodes/check, PromoCodes/set.

Ours: `/demo-admin/*` (orders with Flitt status, ship / deliver / accept-return / refund / re-read Flitt, stock, activity
log, reset), `/v1/Payments/callback` (Flitt server callback, only used with `PUBLIC_BASE_URL`).

## Assumptions

Values the Swagger does not give. Each is our choice, not Zoommer's.

1. `paymentType` accepted value: `card` (Swagger: free string).
2. `deliveryType` values: `courier` (ადგილზე მომიტანეთ) and `pickup` (ჩემით წავიღებ).
3. `recipientType`: 0 = physical person (ფიზიკური პირი), 1 = legal entity (იურიდიული პირი). Required: first and last
   name (physical) or company name and id (legal), plus phone. Personal number is optional.
4. Courier fee 0 ₾ (the reference checkout shows 0 ₾ for a 1099 ₾ phone in Tbilisi). Pickup is free.
5. `/v1/Deliveries` time slots (`დღესვე 12:00 - 16:00` …) are invented; the checkout does not ask for a slot.
6. Cities list (8 cities) and branch → city mapping; branch NAMES are real (from the scraped stock lists), branch
   ids, hours (10:00–22:00, Sun 10:00–20:00), phone `*7007`, coordinates (null) and addresses (null) are not.
7. Stock: 10 units for every phone scraped as in stock, 0 otherwise. Stock is taken when Flitt approves; if it ran
   out meanwhile the payment is still honoured and stock goes negative (visible in admin).
8. Order statuses (`PENDING_PAYMENT`, `PAYMENT_FAILED`, `PAID`, `SHIPPED`, `DELIVERED`, `RETURN_REQUESTED`, `CANCELLED`,
   `REFUNDED`) and order numbers (from 50001) are ours.
9. Returns are whole-order only (Flitt full reverse); a partial `products` list gets 422. A customer may cancel a
   `PAID` order before it ships (refund right away); after shipping it is a return that the admin accepts.
10. Promo codes: `GAIA10` (10 %, `discountType` `Percent`), `ZOOMMER20` (20 ₾, `Amount`). Set on the cart via
    `POST /v1/PromoCodes/set?code=`, applied at checkout.
11. `amountOverride` on `/v1/Payments/start` is refused (400): the order total is always charged.
12. Category ids/routes for the left menu; only მობილურები → მობილური ტელეფონები (id 855) has products.
13. `BEST PRICE` badge shown whenever there is an old price.
14. Fields beyond the Swagger (`recipient`, `payment`, `statusHistory`, `monthlyFrom`, `flittOrderId` …) are
    additive extensions.
15. The store is in memory; a restart or reset clears orders (and UCP/OAuth state). Flitt order ids carry a time suffix so they never
    repeat on the shared test merchant. Exception: used agent payment references (Flitt order ids, Solana signatures) are kept in
    `data/used-psp-refs.json` so a payment can never be counted twice, across restarts and resets.

## Layout

```
src/app.ts            Fastify setup (no response-schema stripping; form parser for Flitt's return POST)
src/lib/shape.ts      full(model, values): every field of the real Swagger model
src/lib/flitt.ts      Flitt client (checkout/url, status, reverse, signature)
src/lib/payments.ts   start / sync (status re-read) / refund via reverse / poller
src/lib/orders.ts     order rules (checkout, paid, failed, refunded, return)
src/lib/places.ts     cities and branches
src/routes/*          Zoommer routes + demo admin
src/data/seed.ts      catalog from ../catalog/zoommer/phones.jsonl
public/shop.html      zoommer.ge-style storefront     public/admin.html  back-office
scripts/e2e.mjs       Playwright run: approve, decline, return-refund, cancel-refund
src/ucp/              UCP business layer: profile.ts, mcp.ts (endpoint), tools.ts (13 tools over /v1 via app.inject),
                      order.ts (UCP Order), keys.ts + jcs.ts (ES256 / RFC 8785), platform.ts, state.ts (adapter state, ours),
                      tool-schemas.json (generated by scripts/gen-tool-schemas.mjs), ext-schemas/ (ge.zoommer.*)
src/oauth/            OAuth AS over the phone OTP (page, codes, tokens)      src/lib/sms.ts  mock SMS gateway client
src/ext/              settlement / refund / x402 / order webhooks              src/lib/solana.ts  devnet JSON-RPC
scripts/validate-ucp.mjs, test-oauth.mjs, test-ext.mjs, lib/harness.mjs, lib/oauth-client.mjs
```

# victordov/ucp-demo: a complete map for the GAIA hackathon team

Written 2026-12-05. Sources:

- Original repo **victordov/ucp-demo @ 1c8a92c** (clone on devbox `~/coding/widgera/agentic-commerce-refs/runs/ucp-demo/repo`).
  Every `path:line` below is at this commit unless it says "GE".
- Our copy **ucp-demo-ge, branch georgia-demo @ 9c30c1a** (devbox `…/runs/ucp-demo-ge`), container `ucpdemo-ge` on
  100.121.139.37:4200-4203. "GE path:line" means a line in that copy.
- Earlier checker run: `~/coding/widgera/agentic-commerce-refs/CHECK.md` (2026-12-02). Where it already verified
  something I cite it and did not repeat it.

**Licence:** none (`license: null`, CHECK.md Part 1). All rights reserved. We can read it, run it privately and learn
from it, but must not copy its code into anything we ship or publish. This document describes it and quotes at most
a line or two.

Marks: **INFERRED** means I reasoned it from code or docs and did not see it happen. **OBSERVED** means I ran it
today against the GE container (section 10).

---

## 0. Shape in one paragraph

Four Node/TypeScript Express servers (run with `tsx`, no build), started together by `npm run dev`
(`package.json:8`): a shopping agent ("Shoppy", port 4100), a merchant portal hosting four merchants as tenants (4101),
a credentials provider / wallet ("Walletly", 4102) and a PSP ("PayStream", 4103). They talk to each other only through
**JSON-RPC 2.0 `tools/call` over HTTP (the UCP MCP binding)**, every request signed with **RFC 9421 HTTP message
signatures** whose keys are found through each party's `/.well-known/ucp` profile (`packages/common/src/jsonrpc.ts:1-22`,
`httpsig.ts:1-11`). AP2 mandates are SD-JWT+kb (human present) or a two-hop delegate SD-JWT chain (human not present).
All state is in in-memory `Map`s and every signing key is generated at boot (`crypto.ts:47`, e.g.
`merchant-portal/src/server.ts:125`), so a restart wipes orders, tokens, mandates and keys. UCP version
`2026-04-08` (`packages/common/src/types.ts:7`). Dependencies are only `express` and `@simplewebauthn/server`
(`package.json:20-23`).

---

## 1. The apps

### 1.1 packages/common (shared library)

| File | What it does |
|---|---|
| `config.ts` | Ports/URLs from env (`AGENT_PORT`… `UCP_HOST`, `:12-26`); profile URLs (`:28-33`); `defaultTrust` allowlist = URL prefix of the four services (`:39-43`); patches global `fetch` to add a localtunnel header (`:2-9`). |
| `crypto.ts` | ES256 keys as JWK (`:47-56`), compact JWS over JCS-canonical JSON (`:95-118`), detached JWS for `merchant_authorization` (`:124-147`). No DIDs. |
| `jcs.ts` | RFC 8785 JSON canonicalisation. |
| `httpsig.ts` | RFC 9421 request signing over `@method @authority @path content-digest content-type ucp-agent idempotency-key` (`:45`), response signing over `@status content-digest content-type` (`:76-92`), verification that fetches the signer profile from the `UCP-Agent` header and finds the key by `kid` (`:147-209`). |
| `jsonrpc.ts` | `mcpHandler` (server side, `:147-343`) and `callTool` (client side, `:371-424`). Details in 5.x. |
| `negotiation.ts` | Capability intersection (`:58`), namespace authority check (`:90-141`), profile shape validation (`:143`), error-code → HTTP/JSON-RPC status table (`:173`). |
| `sdjwt.ts` | SD-JWT issue / present with key-binding JWT / verify (`:54`, `:75`, `:114-160`). Verify checks issuer sig, `exp` (`:133`), disclosure digests (`:142`), kb typ, kb signature, `aud`, `nonce`, `sd_hash` (`:151-158`). |
| `dsdjwt.ts` | Delegate SD-JWT chains (open root ~~ closed terminal), mirroring the AP2 Python SDK (`:1-26`). `verifyDelegateChain` (`:226-256`). |
| `ap2.ts` | Merchant authorization sign/verify (`:100-121`), `checkout_jwt` + hash (`:64-80`), passkey challenge = checkout hash (`:87`), mandate `vct`s (`:123-129`), closed checkout mandate verify (`:155-172`), constraint builders (`:190-226`), constraint evaluation for open checkout (`:248-279`) and open payment (`:284-344`), agent-signed closed mandates (`:383-410`). |
| `types.ts` | Wire types (Checkout, LineItem, Total, Order, mandates, policy). |
| `otel.ts` | Optional OTLP span export when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (`:12-15`). |
| `schemas/` (repo root) | Vendored UCP JSON Schemas incl. ones the code never uses (split payments, loyalty, embedded, a2a). |

### 1.2 shopping-agent (port 4100) — the "platform"

Files: `src/server.ts` (HTTP, profile, MCP, webhook, UI API, SSE), `src/orchestrator.ts` (all flow logic, trace,
scenarios, 2,306 lines), `src/agent-loop.ts` (LLM tool loops), `src/nlu.ts` (intent parsing), `src/schema-resolver.ts`
(ajv schema composition), `public/*.jsx` (React via in-browser Babel).

**Own key:** `agentKey` `shoppy-platform-2026` (`orchestrator.ts:58`). **State:** `sessions` map (`orchestrator.ts:147`),
each session holds trace, constraints, merchants/endpoints, negotiated caps, products, selection, checkout,
instrument, mandates, order, chat history (`:109-145`).

Endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /.well-known/ucp` (`server.ts:81`) | Platform profile: checkout, catalog.search, order (with `config.webhook_url` = `/webhooks/ucp`, `:110-111`), fulfillment, ap2_mandate; signing key. |
| `POST /mcp` (`server.ts:214`) | The agent is also an MCP server for other clients: `search_catalog` (fans out to all merchants, `:160-181`), `get_product`, `get_checkout`, `get_order` (route to one merchant, `:182-211`). |
| `POST /webhooks/ucp` (`server.ts:221-238`) | Receives merchant order webhooks; RFC 9421 verified, 401 if not. |
| `GET /api/trace/:sessionId` (`server.ts:457`) | SSE stream of trace events (replays history then live). |
| `GET /oauth/callback` (`server.ts:453`) | Identity-linking redirect target. |
| `POST /api/*` (`server.ts:245-344, 421-436`) | UI API, **no authentication**: `session`, `intent`, `mode`, `autonomous`, `autonomy/prepare`, `autonomy/authorize`, `select`, `accessory`, `checkout`, `qty`, `address`, `shipping`, `promo`, `payment-methods`, `checkout/view`, `pay`, `pay/confirm`, `pay/3ds`, `passkey/*`, `policy`, `approval/request|status`, `audit/verify`, `audit/bundle`, `delivery/check|remediate`, `track`, `refund`, `dispute`, `orders`, `scenarios`, `scenario`, `agent` (LLM autonomous), `chat` (LLM chat), `GET mcp` (MCP explorer), `GET debug/:id`. Errors map to user hints (`:253-276`). |

UI screens (`public/`): welcome hero + sample prompts (`chatui.jsx:115`), chat bubbles and product/offer cards
(`chatui.jsx:29-113`), checkout card with address edit (`checkout.jsx:20-123`), the wallet **payment sheet** as an
iframe served by the CP (`checkout.jsx:145`, CP `public/sheet.html`), 3-D Secure modal iframing the PSP page
(`checkout.jsx:227`), receipt (`checkout.jsx:257`), HNP setup card (choose merchants + method, `app.jsx:1014`),
scenario console (`app.jsx:1058`), MCP explorer (`app.jsx:1155`), protocol trace drawer (`inspector.jsx:85`),
tweaks panel (`tweaks-panel.jsx`), "Export evidence bundle" action (`app.jsx:722-733`).

### 1.3 merchant-portal (port 4101) — four UCP businesses

Files: `src/server.ts` (1,305 lines), `src/data.ts` (catalog seeds: wavelength, soundhub, electromart, audionest,
`data.ts:212-262`), `src/rest-conformance.ts` (REST binding, only with `UCP_REST=1`, `server.ts:1291-1301`).

**State per tenant** (`server.ts:106-131`): signing key, `checkouts`, `carts`, `orders` maps, decline counter. Global:
OAuth codes and access tokens (`:118-119`), activity log (`:136`).

HTTP endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /m/:mid/.well-known/ucp` (`:1014-1097`) | Business profile: MCP service endpoint, capabilities (checkout, cart, catalog.search, catalog.lookup, order, fulfillment, discount, ap2_mandate with `vp_formats_supported dc+sd-jwt`, identity_linking), payment handlers `com.google.pay` + `com.paystream.rtp`, signing key. `Cache-Control: public, max-age=300`. |
| `GET /m/:mid/.well-known/oauth-authorization-server` (`:1102`) | RFC 8414 metadata, scope `dev.ucp.shopping.order:read`. |
| `GET /m/:mid/oauth/authorize` (`:1119-1133`) | Auto-approves, always user `user_alex`, no consent screen, no PKCE check. |
| `POST /m/:mid/oauth/token` (`:1136-1148`) | Code → bearer token, 1 h. |
| `POST /m/:mid/mcp` (`:1167-1182`) | MCP tools below; negotiation enforced; `complete_checkout` responses signed. |
| `GET /api/portal/state`, `POST /api/portal/catalog|deliver|ship` (`:1186-1288`) | Portal UI API, unauthenticated: edit price/stock, ship (optionally late), mark delivered. |

MCP tools (`tenantTools`, `:332-921`):

| Tool | Input | Output / effect |
|---|---|---|
| `search_catalog` (`:345-379`) | `query`, `filters.price.max`, `ship_within_days`, `in_stock`, `attributes` | `{ucp, products[] (product.json shape via productWire :926), merchant}` |
| `lookup_catalog` (`:742`) | `ids[]` | products |
| `get_product` (`:756`) | `id` | product |
| `create_cart` / `get_cart` / `update_cart` / `cancel_cart` (`:768-834`) | cart line items | cart with subtotal/total only |
| `create_checkout` (`:382-410`) | `checkout.{line_items, buyer, fulfillment}` | checkout, USD, 6 h expiry, signed `ap2.merchant_authorization` |
| `get_checkout` (`:412`) | `id` | checkout |
| `update_checkout` (`:419-455`) | `id`, `checkout.{buyer, line_items qty, fulfillment, discounts.code}` | re-totalled, re-signed checkout; unknown code → warning message |
| `cancel_checkout` (`:457`) | `id` (idempotency key required) | canceled |
| `complete_checkout` (`:472-738`) | `id`, `checkout.{payment.instruments[], signals, ap2.checkout_mandate, ap2.challenge_attestation}` | KYA lookup, mandate verify, PSP authorize+capture, order, receipts; or `requires_escalation` for 3DS. See section 2. |
| `get_order` (`:837`) | `id` | order |
| `list_orders` (`:849-864`) | `access_token` | orders for the linked user |
| `refund_order` (`:867-895`) | `id`, `amount?`, `reason?` | PSP `refund_payment`, adjustment, `order.refunded` webhook |
| `file_dispute` (`:896-920`) | `id`, `reason?` | adjustment with evidence summary |

Checkout maths (`:182-217`): fixed $5 "agent discount", 8.625 % tax, shipping standard (free) or express ($15),
promo codes `SHOPPY10` and `SAVE20`. Orders auto-ship after 8 s with a signed webhook (`:736`, `:957-1005`).

Portal UI (`public/index.html`): per-merchant catalog editor, checkout sessions, orders with "Ship now", "Ship LATE",
"Mark delivered", analytics (orders, revenue, AOV, rails, declines, refunds), activity log.

### 1.4 credentials-provider "Walletly" (port 4102) — the user's wallet

File: `src/server.ts` (921 lines), `public/index.html` (dashboard), `public/sheet.html` + `passkey-client.js` (payment sheet).

**Keys:** `serviceKey walletly-cp-2026` and `userDeviceKey alex-device-key` (`:39-42`). The "user device key" lives
**on the server**; a passkey, when enrolled, only gates its use (`:426-437`).

**State:** passkeys by RP ID (`:150`), five payment methods with a demo `behavior` ok/challenge/decline and a `rail`
(`:182-189`: Visa 4291 ok, MC 8844, Amex 0005 → 3DS, Visa 0341 → decline, RTP checking 7702), the agent policy
(`:200-212`), approvals (`:227`), policy audit (`:260`), minted tokens (`:288`), mandate log (`:300`).

MCP tools (`:312-743`):

| Tool | Input → output |
|---|---|
| `list_payment_methods` | → user + methods without `pan_ref` |
| `mint_instrument` (`:325-374`) | `method_id`, `context{checkout_id, merchant_id, amount, currency, human_present}` → single-use token + cryptogram + rail + handler name + policy snapshot. **Policy checked here** (`:338`). |
| `sign_mandate` (`:376-537`) | `kind` ∈ OpenCheckoutMandate / OpenPaymentMandate / CheckoutMandate / PaymentMandate, `payload`, `webauthn?` → signed mandate. Policy checked for PaymentMandate (`:397-404`). |
| `get_agent_policy` | → policy |
| `request_approval` / `check_approval` (`:550-580`) | approval inbox |
| `passkey_status`, `passkey_register_options`, `passkey_register`, `passkey_auth_options` (`:583-696`) | WebAuthn / SPC enrolment and checkout-bound assertions |
| `release_credentials` (`:698-727`) | called **by the PSP** with `token` → PAN ref, network, last4, `behavior`, policy snapshot, rail; single use (2 releases allowed for the 3DS retry, `:706`); adds amount to `spent` on first release (`:714`) |
| `resolve_challenge` (`:729-742`) | `challenge_id`, `outcome` → random 3DS attestation string |

HTTP: `/.well-known/ucp` (`:774-828`, publishes **both** keys), `/sheet-config.js`, static sheet with
`frame-ancestors` = agent origin (`:750-769`), and unauthenticated dashboard API `/api/wallet/merchants|policy|approval|passkey/remove|token/revoke|state` (`:834-917`).

Dashboard UI: wallet cards, agent permissions (autonomy, ask-above, per-tx cap, budget, allowlist, validity, rail),
approval inbox (Approve/Deny), passkey enrol/remove, consent audit of policy changes, signed mandates with decoded/raw
tabs, minted tokens with revoke, activity.

### 1.5 payment-provider "PayStream" (port 4103) — PSP / AP2 merchant payment processor

File: `src/server.ts` (589 lines), `public/index.html`.

**Key:** `paystream-psp-2026` (`:42`). **State:** agent registry with KYA level/status/reputation (`:54-74`, Shoppy
pre-registered at reputation 92), velocity log (`:88-99`, default 60 auths/60 s/agent), transactions (`:101-126`),
open-mandate ledger for recurrence/budget (`:47`).

MCP tools: `authorize_payment` (`:137-357`, see 2 and 5), `capture_payment` (`:359-373`, +1 reputation),
`refund_payment` (`:375-394`, full or partial), `lookup_agent` (`:396-413`), `get_payment` (`:415`).

HTTP: `/.well-known/ucp` (`:465-509`; services `org.ap2.payments`, capabilities processing/agent_registry/multi_rail,
handler `com.paystream.rtp`), `GET /challenge/:id` simulated bank 3DS page posting `threeds.result` to the agent
origin (`:518-544`), unauthenticated admin `/api/psp/state|registry|refund|velocity` (`:546-585`).

Dashboard UI: traffic, agent registry with Suspend/Restore, velocity limit, transactions with decoded mandate and
"Refund remaining", activity.

---

## 2. Purchase flow, call by call

All arrows are signed `tools/call` unless marked HTTP. `→` = request, `⇐` = response. Function names are in
`apps/shopping-agent/src/orchestrator.ts` unless stated.

### 2.1 Human present (scenario `happy`, UI "Pay with Google Pay")

1. **Discovery** (`runIntent :297-309`): Agent → HTTP `GET /m/{mid}/.well-known/ucp` for each of the 4 merchants;
   picks the `transport: "mcp"` endpoint. Trace "Capability Discovery".
2. **Namespace check + negotiation** (`:334-370`): local; drops capabilities whose spec/schema host does not match the
   reverse-domain name; intersects with platform caps (`:65-71`); a merchant is eligible only if checkout **and**
   ap2_mandate survive (`:360-362`).
3. **Schema resolution** (`:375-391`): local ajv composition of checkout + active extensions.
4. **Federated search** (`:401-412`): Agent → each eligible merchant `search_catalog {query, filters{price.max,
   attributes, ship_within_days}}` ⇐ products. Agent merges into per-product offers, cheapest first (`:415-444`).
5. (HNP only: open mandates here, see 2.2.)
6. **Select** (`select :596`): Agent → merchant `search_catalog {query:"accessory"}` to find an upsell.
7. **Create checkout** (`createCheckout :672-701`): Agent → merchant `create_checkout {checkout{line_items[{item.id,
   quantity}], buyer{email, first_name, last_name}, currency, fulfillment.methods[{type:"shipping", destinations[addr]}]}}`
   ⇐ `{checkout}` with `ap2.merchant_authorization` (detached JWS over JCS(checkout − ap2), merchant `:253-276`).
   Agent verifies it with the merchant's profile key (`verifyAndTraceMerchantAuth :651-670`).
8. Optional **update_checkout** for quantity/address (`:703-732`), shipping option (`selectShipping :1300`), promo
   (`applyPromo :1316`); each re-signed and re-verified.
9. **Prepare payment** (`preparePayment :771-844`): Agent → CP `list_payment_methods`; Agent → CP `get_agent_policy`;
   rail choice (explicit method, else policy `preferred_rail`, else RTP if total ≥ $500, `:788-806`); Agent → CP
   `mint_instrument {method_id, context{checkout_id, merchant_id, amount, currency, human_present}}` ⇐
   `{instrument{type network_token|rtp_token, token, network, last4, cryptogram, rail}, handler, policy}`;
   Agent → CP `passkey_status`, and if enrolled `passkey_auth_options {uv_challenge = checkout hash}`.
10. Browser shows the CP sheet; on a passkey device the user does Touch ID over the checkout hash (UI, not observed).
11. **Checkout Mandate** (`confirmAndPay :912-931`): Agent → CP `sign_mandate {kind:"CheckoutMandate", webauthn?,
    payload{checkout, human_present:true, aud: merchant profile URL, nonce: checkout id, reveal:["sub"]}}` ⇐ SD-JWT+kb:
    issuer CP service key, holder/kb = user device key; claims `vct mandate.checkout.1, checkout_jwt, checkout_hash,
    checkout, human_present, exp +30 min`; `sub` disclosed, `buyer_email` withheld (CP `:441-471`).
12. **Payment Mandate** (`:991-1023`): payload `{vct mandate.payment.1, id, transaction_id = checkout_hash, payee{id,
    name, website}, payment_amount{amount, currency}, payment_instrument{id,type,description}, checkout_id, handler,
    agent, rail, authorized_by, human_present, exp +15 min, expires_at}`; Agent → CP `sign_mandate {kind:"PaymentMandate"}`
    ⇐ SD-JWT+kb with `aud` = payee website, `nonce` = checkout id, `payment_instrument` disclosed (CP `:472-510`).
13. **Complete** (`submitComplete :1125-1172`): Agent → merchant `complete_checkout {id, checkout{payment.instruments
    [{handler_id gpay_{mid}|rtp_{mid}, type, selected, display, billing_address, credential{type:"AP2_COMPOSITE",
    token{network_token: instrument, payment_mandate: jws}}}], signals{dev.ucp.buyer_ip, dev.ucp.user_agent},
    ap2{checkout_mandate}}}`.
14. Merchant → PSP `lookup_agent {profile_url: authenticated caller}`; blocks suspended or reputation < 40
    (merchant `:492-509`).
15. Merchant verifies the checkout mandate against the CP profile keys, aud = itself, nonce = checkout id
    (`:518-551`); checks its own `merchant_authorization` inside the mandate (`:557-564`); compares id, currency,
    total and line items with the live session (`termsMatch :234-244`, `:567-571`); validates `handler_id` was
    advertised (`:590-592`).
16. Merchant → PSP `authorize_payment {payment{merchant_id, merchant_profile, checkout_id, checkout_hash, amount,
    credential (composite), human_present, open_checkout_digest, challenge_attestation}, signals}` (`:600-620`).
17. PSP verifies the payment mandate (`:165-186`), vct, registry status/reputation (`:196-210`), velocity
    (`:213-219`), `expires_at`, amount, `transaction_id == checkout_hash`, payee, checkout id (`:222-242`).
18. PSP → CP `release_credentials {token}` ⇐ PAN ref, behavior, policy snapshot, rail (`:251`). PSP re-checks the
    token-bound per-tx cap (`:282-289`). Behavior `decline` → 402 `payment_declined`; `challenge` without attestation →
    `requires_challenge` + `continue_url /challenge/{id}` (`:296-323`).
19. PSP signs an AP2 **Payment Receipt** (`:332-342`) ⇐ `{transaction_id, status authorized, payment_mandate_id, rail,
    verification, payment_receipt}`.
20. Merchant → PSP `capture_payment {transaction_id}` (`:643`).
21. Merchant creates the order (`:648-725`) and signs a **Checkout Receipt** (`:651-658`); returns the completed
    checkout with `order{id, permalink_url, label, estimated_delivery}` and both receipts; response signed RFC 9421
    `@status` (`jsonrpc.ts:333-340`).
22. Agent verifies the response signature (`:1182-1189`) and decodes the receipts (`:1230-1262`).
23. After 8 s merchant → HTTP `POST {platform webhook_url}` `{event:"order.shipped", order}` signed (merchant
    `:736, :989-1005`); agent verifies (`server.ts:221-238`) and stores it (`onWebhook :172`).

3DS branch (`threeds`): at 18 the merchant sets `requires_escalation` with the PSP `continue_url` (merchant `:633-640`);
the agent either returns to the UI to iframe the bank page (`interactive`, `:1214`) or calls CP `resolve_challenge`
(`:1215`) and repeats 13 with `ap2.challenge_attestation` (`:1224`). The token allows a second release for this
retry (CP `:706`). CHECK.md Part 2 observed this end to end.

### 2.2 Human not present (scenario `human_not_present`, `/api/autonomous`, LLM `buy_autonomously`)

Differences from 2.1:

- **Open mandates, before shopping** (`issueOpenMandates :486-582`): Agent → CP `sign_mandate {kind:"OpenCheckoutMandate",
  payload{vct mandate.checkout.open.1, constraints[checkout.allowed_merchants, checkout.line_items(acceptable_items =
  top 8 search results, qty 1)], cnf{jwk: agent key}, exp +30 min}}` and `{kind:"OpenPaymentMandate", constraints
  [payment.amount_range (from "under $X" or "buy if below $X"), payment.reference = digest of the open checkout
  mandate, + budget/agent_recurrence for the subscription scenario, + allowed_payment_instruments when chosen in the
  UI]}`. The CP signs each as the **root of a dSD-JWT chain with the user device key** (CP `:410-417`).
- Agent-side autonomy check before signing (`confirmAndPay :864-898`): if the policy says always_ask, or ask_above
  and total > threshold, and no approved inbox item → `request_approval` and stop with `approval_pending`.
- **Closed mandates signed by the agent itself** (`:932-951`, `:1024-1034`): terminal hop `typ kb+sd-jwt` signed by
  `agentKey`, `sd_hash` = hash of the root, aud/nonce bound; joined as `root~~terminal`.
- Merchant verifies the chain (`verifyDelegateChain`, merchant `:532-537`), requires a chain when
  `human_present:false` (`:554-555`), and evaluates the open checkout constraints against the embedded checkout
  (`:575-579`).
- PSP verifies the payment chain (`:168-172`), requires it when not human present (`:188-189`), and evaluates the open
  payment constraints with a ledger for occurrences and cumulative spend (`:262-277`).
- The autonomous runner picks the cheapest offer that fits the cap with a 9 % tax buffer, re-checks after the real
  total and **holds** instead of buying if over (`runAutonomous :1619-1671`, `pickOffer :1610-1617`).

---

## 3. UCP capabilities vs spec 2026-04-08

I did not re-read the 2026-04-08 spec text today; the "spec" column is what the repo's vendored schemas and its own
comments claim, plus CHECK.md. Treat spec-conformance statements as INFERRED unless a test is named.

| Capability / extension | Implemented? | How | Gaps |
|---|---|---|---|
| Discovery profile `/.well-known/ucp` | Yes, all four parties | merchant `:1014-1097`, agent `server.ts:81`, CP `:774`, PSP `:465`; `{ucp:{version, services, capabilities, payment_handlers}, signing_keys}`; Cache-Control 300 s | REST service only with `UCP_REST=1`. |
| Negotiation | Yes | `negotiation.ts:58` intersection; merchant enforces version, shape, non-empty intersection (`jsonrpc.ts:244-275`) | — |
| MCP binding | Yes | `tools/call`, `initialize`, `tools/list`, dual output `structuredContent` + `content[]` (`jsonrpc.ts:136-191`); `meta["ucp-agent"].profile` required (`:200-215`) | Plain HTTP POST, not MCP streamable-HTTP sessions (INFERRED). |
| REST binding | Partial, fenced | `rest-conformance.ts` for the official conformance suite | Separate in-memory store; not used by the agent. |
| `catalog.search` | Yes | `search_catalog`, `filters.price.max` + non-standard `ship_within_days`, `in_stock`, `attributes` | No pagination; substring match. |
| `catalog.lookup` | Yes | `lookup_catalog`, `get_product` | — |
| Cart | Yes | `create/get/update/cancel_cart` | Checkout is not created **from** a cart id; agent builds checkout from its own selection. |
| Checkout | Yes | create/get/update/cancel/complete; statuses incomplete → ready_for_complete → complete_in_progress → completed / requires_escalation / canceled; `messages` with severity | USD only in original. |
| Discount | Yes | `update_checkout {discounts.code}` (`:440-450`); negative total lines | Two hard-coded codes. |
| Fulfillment | Yes | single shipping method, one group, two options (`:296-328`) | No pickup, no multi-group. |
| Order | Yes | Order object, `get_order`, fulfillment events, adjustments for refund/dispute | Merchant-only `order.shipped/delivered/refunded` events. |
| Webhooks | Yes | platform declares `webhook_url` in order capability config; merchant pushes RFC 9421-signed POST with idempotency key (`:989-1005`) | No retry or delivery log. |
| Identity linking | Demo | OAuth 2.0 code flow per tenant, scope `dev.ucp.shopping.order:read` (`:1102-1148`), `list_orders` checks token + scope (`:849-864`) | Auto-approve, fixed user `user_alex`, PKCE advertised but not checked, and `list_orders` returns **every** order to `user_alex` (`:859`). |
| Signals | Pass-through only | agent sends `dev.ucp.buyer_ip`, `dev.ucp.user_agent` (`orchestrator.ts:1163`), merchant forwards to PSP (`:619`), PSP stores them (`:121`) | Nobody evaluates them. |
| AP2 mandate extension | Yes | section 4 | — |
| Payment handlers | Yes, two | section 6 | Handler config is decorative; execution happens against the CP. |
| Split payments, loyalty, embedded checkout, A2A | No | schemas vendored only (`schemas/…`); `types.ts:25` lists the transports | — |
| Payment terms (installments) | No | The `dev.ucp.common.payment.terms` extension appeared in UCP 2026-08-25, after this repo's 2026-04-08 target (CHECK.md cross-cutting table) | Needed for TBC installments. |

The repo also ships `scripts/conformance.ts`, `scripts/validate-compliance.ts`, the official Python conformance tests
in `conformance-official/` and `scripts/run-official-conformance.sh`. I did not run these.

---

## 4. AP2

### 4.1 Keys

| Key (kid) | Holder | Published in | Signs |
|---|---|---|---|
| `shoppy-platform-2026` | agent | agent profile | every agent request (RFC 9421); HNP closed checkout + payment mandates (terminal hop) |
| `{mid}-2026` | each merchant | merchant profile | requests to PSP; `merchant_authorization`; checkout receipt; `complete_checkout` responses; webhooks |
| `walletly-cp-2026` | CP | CP profile | CP requests; **issuer** of human-present closed checkout and payment mandates |
| `alex-device-key` | CP server, on the user's behalf | CP profile | kb-JWT of human-present closed mandates; **root** of open mandates |
| `paystream-psp-2026` | PSP | PSP profile | PSP requests (`release_credentials`); payment receipt |

### 4.2 Mandate types

| Mandate | vct | Format | Signed by | Verified by |
|---|---|---|---|---|
| Open Checkout | `mandate.checkout.open.1` | dSD-JWT root; `allowed`, `acceptable_items` selectively disclosed; `cnf.jwk` = agent | user device key (CP `:410-417`) | merchant, as chain root (`dsdjwt.ts:238-244`) |
| Open Payment | `mandate.payment.open.1` | dSD-JWT root; `allowed` disclosed; `cnf.jwk` = agent | user device key | PSP, as chain root |
| Closed Checkout (HP) | `mandate.checkout.1` | SD-JWT+kb, `sub`/`buyer_email` disclosable | issuer CP service key, kb user device key (CP `:441-471`) | merchant `verifyCheckoutMandate` (`ap2.ts:155-172`): sdjwt checks + vct + `checkout_hash == hash(checkout_jwt)` |
| Closed Payment (HP) | `mandate.payment.1` | SD-JWT+kb, `payment_instrument` disclosed | CP service key + user device key (CP `:472-510`) | PSP `sdJwtVerify` (`:174`) + scope checks (`:191-242`) |
| Closed Checkout (HNP) | `mandate.checkout.1` | dSD-JWT terminal `kb+sd-jwt` | agent key (`orchestrator.ts:949`) | merchant `verifyDelegateChain` |
| Closed Payment (HNP) | `mandate.payment.1` | dSD-JWT terminal | agent key (`orchestrator.ts:1026`) | PSP `verifyDelegateChain` |
| Merchant authorization | — | detached JWS over JCS(checkout − ap2) | merchant (`ap2.ts:100`) | agent after every create/update (`orchestrator.ts:651`); merchant again inside the mandate (`server.ts:561`) |
| Checkout Receipt | — | JWS `ap2-receipt+jwt`, `reference` = hash of closed mandate | merchant (`:651-658`) | decoded, not verified, by agent (`orchestrator.ts:1230-1238`) |
| Payment Receipt | — | same, with `psp_confirmation_id`, `network_confirmation_id` (simulated) | PSP (`:332-342`) | decoded only |
| 3DS attestation | — | random string | CP `resolve_challenge` | PSP only checks it is present (`:305, :325`) |

Binding chain: `checkout_jwt` is rebuilt from the merchant's detached signature (`ap2.ts:64-71`), its hash becomes
`checkout_hash` in the checkout mandate and `transaction_id` in the payment mandate; the merchant sends
`checkout_hash` to the PSP and the PSP requires equality (`payment-provider :232-234`). So the payment cannot be
moved to different terms.

Known weaknesses (from code, INFERRED as exploits, not tried):

- `verifyOpenCheckoutMandate` / `verifyOpenPaymentMandate` are imported but never called
  (`merchant-portal :38`, `payment-provider :23`), and `dsdjwt.ts` has no `exp` check, so an **expired open mandate**
  or an HNP closed checkout mandate past its `exp` is accepted by the merchant. The PSP still checks the closed
  payment mandate's `expires_at` (`:222`).
- The human-present "device key" is a server key in the CP (`credentials-provider :42`). Without an enrolled passkey,
  the CP signs on any authenticated `sign_mandate` call from a trusted peer (`approvedVia` "simulated", `:393`).
- The 3DS attestation is not bound to anything the PSP can verify.

### 4.3 RFC 9421 (HTTP message signatures)

Sign: `httpsig.ts:34-69`. Verify (`:147-209`): Content-Digest over the raw body, profile URL from `UCP-Agent`,
profile fetched (60 s cache, `jsonrpc.ts:39-50`), key by `kid`, ES256 only. `mcpHandler` adds: `meta["ucp-agent"]`
must equal the header profile (`jsonrpc.ts:213-215`) and the profile must be on the trust allowlist (`:218-220`).

Weaknesses (INFERRED): the verifier rebuilds the base from **whatever component list the signer put in
`Signature-Input`** (`httpsig.ts:163`), so a signer may sign fewer components; `created` is never checked, so there is
no freshness window (replay is caught only by the idempotency cache, and only for 48 h and only per process).

---

## 5. Security controls, one by one

| Control | Mechanism | Where (file:line) | Scenario that shows it |
|---|---|---|---|
| Spend policy: per-tx cap, budget, allowlist, validity window, autonomy | `checkPolicy` | CP `:237-256`; enforced at `mint_instrument` (`:338`) and `sign_mandate` PaymentMandate (`:397-404`); snapshot travels in the token and PSP re-checks per-tx cap (`payment-provider :282-289`); agent pre-checks autonomy (`orchestrator.ts:864-898`) | `over_budget`, `merchant_blocked`, `autonomy` |
| Budget accounting | `spent += amount` on first release | CP `:714` | (dashboard meter) |
| KYA registry + reputation | registry map, `lookup_agent`; merchant blocks suspended or < 40 using the **authenticated** caller (`merchant :492-509`); PSP blocks using the `agent` **claim in the mandate**, defaulting to Shoppy if missing (`payment-provider :196-210`); reputation −8 on decline/policy breach, −10 on velocity, +1 on capture (`:215, :284, :300, :369`) | `kya_blocked` |
| Velocity | sliding 60 s window per agent | `payment-provider :88-99, :213-219`, 429 with `retry_after` (`jsonrpc.ts:318-322`) | `velocity` |
| Idempotency | `meta["idempotency-key"]` required on state-changing tools; cache keyed by server + key, body hash compared, 409 on mismatch, 48 h TTL, in memory | `jsonrpc.ts:132-133, :281-295, :331` | `replay` |
| Tamper detection | merchant authorization re-verified + `termsMatch` (id, currency, total, line items) | `merchant :557-571`, `:234-244` | `tamper` |
| Expiry | SD-JWT `exp` (`sdjwt.ts:133`), payment `expires_at` (PSP `:222`) | — | `expired` |
| Stolen / unpublished key | `key_not_found` when the `kid` is not in the claimed profile | `httpsig.ts:181-182` | `stolen_key` |
| Trust allowlist | `defaultTrust` URL prefix list | `config.ts:39-43`, `jsonrpc.ts:218-220` | (implicit in all) |
| Handler allowlist | `handler_id` must be advertised on this checkout | `merchant :589-592` | none |
| Single-use token / revocation | `used`, `releases`, `revoked` | CP `:704-709`, `/api/wallet/token/revoke :896` | none (manual in dashboard) |
| Open-mandate constraints | allowed merchants, line items (merchant); amount range, budget, recurrence, payees, instruments, PISPs, execution date, reference (PSP) | `ap2.ts:248-344`; merchant `:575-579`; PSP `:262-277` | `hnp_over_cap`, `hnp_merchant_blocked`, `subscription`, `hnp_price_drop` |
| Autonomy + approval inbox | `request_approval`, dashboard Approve, approval waives only the autonomy gate for 15 min | CP `:214-234, :550-580, :871-880`; agent `orchestrator.ts:868-897` | `approval`, `autonomy` |
| Passkeys | WebAuthn/SPC assertion over the checkout hash, required once a passkey is enrolled; RP ID derived from the signed clientData with a host allowlist incl. ngrok/cloudflare suffixes | CP `:44-138, :426-437, :583-696` | none (browser only; not observed by CHECK.md or me) |
| Audit hash chain | each trace event hashed with `seq`, `prev_hash`, metadata and payload hash | `orchestrator.ts:189-217`; `/api/audit/verify` | UI "Export evidence bundle" |
| Evidence bundle | chain status + mandates + order + event hashes | `orchestrator.ts:220-234`; merchant keeps mandate, merchant_authorization, receipts and verification per order (`:713-721`); `file_dispute` attaches a summary (`:908-914`) | `dispute` |
| Sandboxed sheet / 3DS frame | `frame-ancestors` = agent origin; postMessage pinned to agent origin | CP `:750-769`, PSP `:524, :539-540` | UI |
| Error hygiene | protocol vs business errors, HTTP status table | `jsonrpc.ts:60-82, :305-330`, `negotiation.ts:173` | — |
| **Untrusted text / prompt injection** | **None.** Merchant product titles go straight into LLM tool results (`agent-loop.ts:25`); tool results are pasted into the conversation truncated to 2,000 chars (`:188, :220`); grep finds no sanitising or injection handling | — | none |

Gaps worth knowing before we demo:

- **Every admin/UI API is unauthenticated**: agent `/api/*`, CP `/api/wallet/policy|approval|token/revoke`, PSP
  `/api/psp/registry|velocity|refund`, merchant `/api/portal/*`. Anyone who can reach the ports can raise caps, approve
  purchases or suspend the agent. Only the MCP endpoints are signed.
- The audit chain lives in the same process that writes it, with no external anchor; it detects edits to the array,
  not a rewrite of the whole chain (INFERRED).
- The PSP's KYA and velocity key on a self-asserted `agent` claim (`payment-provider :196`).

---

## 6. Payment handlers and rails

### 6.1 How it works now

| Step | `com.google.pay` (card) | `com.paystream.rtp` (instant bank) |
|---|---|---|
| Declared | merchant `GPAY_HANDLER` id `gpay_{mid}` (`:145-152`), in profile (`:1090-1093`) and in every checkout's `ucp.payment_handlers` (`:165-178`); CP lists `gpay_wallet` (`:804-813`) | `RTP_HANDLER` id `rtp_{mid}` (`:155-162`); CP `rtp_wallet`; PSP `rtp_paystream` (`:495-504`) |
| Chosen | agent: explicit method, else policy, else amount ≥ $500 → RTP (`orchestrator.ts:788-806`) | same |
| Minted | CP `mint_instrument` → `network_token` (`:360-372`) | same tool → `rtp_token` |
| Sent | `complete_checkout` instrument with `handler_id` by prefix (`orchestrator.ts:1129-1131`) and credential `AP2_COMPOSITE{network_token, payment_mandate}` (`:1159`) | same |
| Authorized | PSP verifies mandate, calls CP `release_credentials`, then simulated issuer `behavior` (`:251-323`) | same path; `rail` from the CP (`:281`); no card network step |
| Captured | merchant → PSP `capture_payment` (`merchant :643`) | same |
| Refunded | merchant `refund_order` → PSP `refund_payment` | same |

The `config`/`schema` URLs of the Google Pay handler are real Google URLs but nothing ever talks to Google: the
handler is executed against Walletly. Both rails share one code path; the only differences are the token `type`,
the `rail` string and the analytics bucket.

### 6.2 Touch points to add a handler (e.g. TBC installments, Flitt card, x402/Solana USDC)

| # | Party | Touch point | What changes |
|---|---|---|---|
| 1 | merchant | handler constant like `:145-162` | new id prefix, `available_instruments` type, config |
| 2 | merchant | `checkoutUcpEnvelope :165-178` and profile `:1090-1093` | advertise it |
| 3 | merchant | `complete_checkout :586-593` | credential is assumed to be a `CompositeToken`; accept the new credential shape |
| 4 | merchant | `:600-620` | call the right processor (PSP tool or real Flitt / TBC / facilitator API) |
| 5 | merchant | `:633-640` | reuse `requires_escalation` + `continue_url` for any redirect/approval step (3DS-like) |
| 6 | merchant | order record `:705-711`, analytics `:1228-1229` | handler name is derived from the id prefix; rail union is `card_network | rtp` |
| 7 | CP | methods `:165-189`, `mint_instrument :325-374`, profile `:804-824`, policy `preferred_rail :856` | new method type/rail and what "minting" means |
| 8 | PSP | `authorize_payment :149-150` | requires `network_token` + `payment_mandate`; rail derivation `:281`; `Txn.rail` union `:114`; behaviors `:293-323` |
| 9 | PSP | profile `:465-509` | declare the handler/capability |
| 10 | agent | `preparePayment :788-806`, `confirmAndPay :852`, payment mandate `payment_instrument.type` hard-coded `"card"` (`:1000`), `submitComplete :1130-1159` | rail selection, handler string, instrument type, credential |
| 11 | common | `types.ts` (`CompositeToken`, `PaymentMandatePayload`, rail unions) | types |
| 12 | common | `ap2.ts:298-304` amount_range compares currency | for USDC: currency code and minor units (6 decimals) |
| 13 | UI | `checkout.jsx` (`GPayMark`, `RtpMark`, sheet), CP `sheet.html`, PSP/portal dashboards | button, sheet copy |

Per rail (INFERRED design notes):

- **Flitt card**: closest to `com.google.pay`. Replace steps 18-20 in the PSP (or have the merchant call Flitt
  directly) and keep the mandate checks. 3DS maps onto the existing escalation path.
- **TBC installments**: needs a terms/offer step before the mandate (monthly amount, months) and an asynchronous
  bank approval. The mandate should carry the plan; the approval maps to `requires_escalation` + `continue_url`. UCP
  only got `dev.ucp.common.payment.terms` in 2026-08-25 (CHECK.md), so this repo has nothing to reuse for terms.
- **x402 / Solana USDC**: a different shape. The payment is a signed on-chain transfer, not a token released by a
  wallet to a PSP. Points 3, 4, 7, 8 change most: the "credential" becomes a signed transaction or payment payload,
  "authorize" becomes verify + settle through a facilitator, and capture is a no-op. The open payment mandate's
  `amount_range` can still bound it if currency and decimals are handled (12). See our `research/SOLANA-X402.md`.

---

## 7. The 27 scenarios

Defined at `orchestrator.ts:1756-1784`, implemented in `runScenarioInner :1820-2250`. All except `cart`, `lookup`,
`hnp_*` and `stolen_key` start with `toCheckout` (headphone intent, Wavelength, Cadence ANC Pro, `:1788-1812`).
"Expected" is the outcome string the code returns. CHECK.md ran happy, threeds, decline, expired, refund and the
e2e suite (80/80 passing) on the original.

| # | id | What it does | Controls / paths | Expected outcome |
|---|---|---|---|---|
| 1 | happy | full HP purchase | 2.1 entire | `order_created` |
| 2 | express | switch to next-day, re-sign, pay | fulfillment, re-signing | `order_created` (+$15) |
| 3 | promo | apply SHOPPY10, pay | discount | `order_created` |
| 4 | human_not_present | HNP purchase | open mandates, chain, constraints | `order_created` |
| 5 | threeds | Amex 0005 → 3DS → attestation → retry | escalation, token re-release | `order_created_after_3ds` |
| 6 | decline | Visa 0341 → hard decline | PSP decline, reputation −8 | `payment_declined` |
| 7 | tamper | sign mandates, then change shipping, submit stale mandate | `termsMatch` | `rejected` / `mandate_scope_mismatch` |
| 8 | replay | same signed `get_checkout` twice, then same key with altered body | idempotency | `replay_handled` (200, 409) |
| 9 | expired | checkout mandate with `exp_override -3600` | sdjwt `exp` | `rejected` / `mandate_expired` |
| 10 | stolen_key | request signed by a fresh key under Shoppy's profile URL | `key_not_found` | `rejected` |
| 11 | refund | buy, then `refund_order` | PSP refund, adjustment, webhook | `refunded` |
| 12 | dispute | buy, then `file_dispute` | evidence | `disputed` |
| 13 | identity | buy, then OAuth link + `list_orders` | identity linking | `linked` |
| 14 | cart | `create_cart` + `update_cart` | cart | `cart_built` |
| 15 | lookup | `get_product` | catalog.lookup | `looked_up` |
| 16 | over_budget | per-tx cap $100, buy ~$300 | CP policy at mint | `blocked_by_policy`; restores cap 100,000 |
| 17 | merchant_blocked | allowlist SoundHub, buy at Wavelength | CP allowlist | `blocked_by_policy` |
| 18 | autonomy | always_ask + HNP | CP + agent autonomy | `autonomy_enforced`; restores ask_above |
| 19 | rtp_rail | pay with RTP checking | multi-rail | `order_created` (rail rtp) |
| 20 | kya_blocked | suspend Shoppy in PSP registry | merchant KYA lookup (and PSP) | `agent_untrusted`; restores active |
| 21 | velocity | limit 2/min, 3 purchases | PSP velocity, reputation −10 | `velocity_exceeded` |
| 22 | late_delivery | buy, ship late, agent checks and refunds 10 % | order events, refund | `late_detected_refunded` |
| 23 | approval | ask_above $100, HNP ~$300 → inbox → approve → buy | approval inbox | `approved_after_review`; restores ask_above 50,000 |
| 24 | subscription | one open payment mandate with recurrence ×2, two purchases | ledger, budget, recurrence | `subscription_cycles_completed` |
| 25 | hnp_price_drop | open payment cap $260, price set to $220, auto-buy | open mandate + trigger | `order_created`; restores price 27,400 |
| 26 | hnp_over_cap | open payment cap $50, ~$329 checkout | PSP amount_range | `rejected` / `mandate_scope_mismatch` |
| 27 | hnp_merchant_blocked | open checkout allows SoundHub only, buys Wavelength | merchant allowed_merchants | `rejected` / `mandate_scope_mismatch` |

---

## 8. Trace drawer and UI

The drawer (`public/inspector.jsx:85-149`) shows the session's SSE events (`server.ts:457-472`) with tabs All / UCP /
Mandates (AP2) / PKI and a text search. Each event has name, method line, description, full JSON payload (for
signed calls: request + `UCP-Agent`, `Signature-Input`, `Signature`, `Content-Digest`, `Idempotency-Key`,
`orchestrator.ts:244-260`), the audit hash `#seq · hash` (`inspector.jsx:72`) and, for mandates, a card with rows and
a signature excerpt (`MandateCard :21`).

What it is: the **agent's view only**, built by `emit` calls inside the orchestrator. Known gaps:

1. **Failed calls never appear.** `tracedTool` emits request and response only after `callTool` returns
   (`orchestrator.ts:242-243`), and `submitComplete` emits "Complete Checkout" only after the merchant answered
   successfully (`:1133-1180`). Any thrown error (decline, expired, policy block, scope mismatch) leaves no event. This
   is the root cause of the CHECK.md finding. OBSERVED again today on GE: the `decline` trace has 27 events and ends at
   "Payment Mandate (closed)".
2. Calls the agent makes with plain `callTool` (search, `get_agent_policy`, `passkey_*`, `sign_mandate`,
   `resolve_challenge`, `check_approval`) appear only as summary events or not at all.
3. Merchant → PSP, PSP → CP (`release_credentials`), authorize and capture are invisible; they are in each server's
   console log and dashboard activity only (CHECK.md).
4. Scenario setup done through admin HTTP (`setPolicy`, registry suspend, price change) is not traced except as a
   "Scenario: …" note.

Fix sketch: wrap `callTool` so the record callback emits in a `finally`, including the error body; optionally have
merchant/PSP/CP push their own events to the agent session keyed by checkout id.

---

## 9. LLM modes

Enabled when `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is set (`agent-loop.ts:141-149`); OpenAI wins if both. Models:
`OPENAI_MODEL` default `gpt-4o-mini`, `ANTHROPIC_MODEL` default `claude-haiku-4-5-20251001` (`:166, :196`). Raw `fetch`
to each vendor API, no SDK.

| Mode | Entry | Tools given to the model | Prompt | Notes |
|---|---|---|---|---|
| Autonomous loop | `POST /api/agent` → `runAgentLoop` (`:234-244`), max 8 steps | `search_products`, `select_offer`, `go_to_checkout`, `set_shipping`, `apply_discount`, `pay` (`:18-63`) | `SYSTEM` (`:121-126`): "human-not-present… Be decisive." | modality defaults to **HNP** unless `human_present:true` (`:240`) |
| Interactive chat | `POST /api/chat` → `chatTurn` (`:157-226`), max 6 steps per turn, history kept on session | `search_products`, `add_to_cart`, `open_checkout`, `set_shipping`, `apply_discount`, `buy_autonomously` (`:70-119`) | `CHAT_SYSTEM` (`:130-139`): present options, user pays from the card, autonomous only when explicitly told | `buy_autonomously` holds if total > cap (`:110-114`) |
| Intent parsing | `parseIntent` (`nlu.ts`) | none; JSON extraction prompt (`nlu.ts:72`) | — | deterministic regex parser is the default and fallback; autonomy detection is always regex (`nlu.ts:20-35`) |

Tools are thin wrappers over orchestrator functions, so the model never sees mandates, keys or raw UCP; it sees
summarised product lists and checkout views. Tool results are not marked as untrusted. Without a key everything still
runs scripted (CHECK.md; LLM mode not observed by anyone yet).

---

## 10. Our georgia-demo copy (9c30c1a)

`git diff --stat 1c8a92c..9c30c1a`: 27 files, +1,466 / −345.

| Area | Change |
|---|---|
| Merchants | `data.ts` now loads four simulated shops (Alta, Zoommer, iStore, AppleCity) from `data/ge/*.json|csv` through `src/adapters/{alta,zoommer,istore,applecity,common}.ts`; products carry `name_ka`, `installments[]`, `stock_by_branch` (GE `adapters/common.ts`). Domains `*.ge.example`. |
| Currency | USD → GEL in checkout, cart, product wire, mandates' `amount_range`, UI money formatting (₾), CP sheet, PSP 3DS page; tax rate 0 (VAT included); CP policy scaled to ₾5,000 ask-above / ₾10,000 per tx / ₾50,000 budget. |
| Search | Unicode word match, **every** query word must match a whole word; our extension filter `ge.demo.installments.monthly_max` (GE `merchant-portal/src/server.ts` search_catalog). |
| Agent | `MERCHANT_IDS` = the four shops; NLU reads model names, "under N GEL", "N GEL a month", Georgian words (GE `nlu.ts`); one discovery and one search trace event per shop; cross-shop ranking = cheapest per shop, top 3, labelled "OUR EXTENSION" (tag `EXT`); `create_cart` before `create_checkout`; Georgian default address. |
| Scenarios | `toCheckout`, cart, lookup, HNP scenarios retargeted to Zoommer `ZM-IP16`; allowlist scenarios to Alta. **But** `HEADPHONES` (the USD headphone sentence) is still the intent text for `toCheckout` and HNP scenarios (GE `orchestrator.ts:1817, 1820, 2209, 2249`). |
| Ops | `start-ge.sh` (Docker, host network, bound to the Tailscale IP via new `BIND_HOST`), `verify-ge.sh` smoke test, `README-GE.md`. All four servers now `listen(port, BIND_HOST)`. |

What is broken there. OBSERVED today against the running container, which I did not stop or modify on disk:

- **`npm run e2e` crashes.** 7 of the 8 profile checks fail and it then crashes at `scripts/e2e.ts:64` because the
  test still fetches `merchantProfileUrl("wavelength")` (GE `scripts/e2e.ts:46`) and expects headphones and $274.
- Scenario runs (fresh session each):

| Works | Broken | Passes for the wrong reason |
|---|---|---|
| happy, express, promo, threeds, decline, tamper, replay, expired, stolen_key, refund, dispute, identity, cart, lookup, rtp_rail, late_delivery | human_not_present and subscription fail with "Open Checkout Mandate constraint failed" | hnp_over_cap and hnp_merchant_blocked return `rejected`, but with the **line_items** error, not the amount cap / merchant allowlist they are meant to show |

  Cause (from code): the HNP scenarios search with the English headphone sentence, which matches no Georgian product, so
  `acceptable_items` in the open checkout mandate is empty (`issueOpenMandates`, orig `orchestrator.ts:501`), and the
  merchant's line-items constraint fails before the constraint the scenario wants to show.
- **Not run on purpose, because they would damage the live demo state** (INFERRED from code): `over_budget` restores
  the per-tx cap to 100,000 (₾1,000, GE `orchestrator.ts:2010`), and `approval` restores ask-above to 50,000 (GE `:2146`), both below
  the GE defaults; after either, iPhone purchases would be blocked. `hnp_price_drop` resets `ZM-IP16` to 27,400 tetri
  (₾274) (GE `:2273`). `merchant_blocked`, `autonomy`, `kya_blocked` and `velocity` would likely work, but they also
  change shared state.
- `identity` returned 9 orders: all orders in the tenant, because the linked user is `user_alex` (`:859`).
- Side effects of my runs on the live demo: about 20 extra orders, `spent` went up, Shoppy's reputation is now 88
  (was 95). Nothing that blocks purchases.
- The in-browser pay step needs a passkey only if one is enrolled (none is: `enrolled: False`). README-GE's warning
  that the plain-http tailnet URL may break passkeys applies only after enrolment.

---

## 11. Fit for our hackathon

Legend: **Reuse** as is, **Change**, **Cut**, **Missing** (build). Remember the licence: anything we ship must be our own
code. "Reuse" here means reuse the design and run their code privately for comparison, not copy.

| Our need | Verdict | Why / touch points |
|---|---|---|
| **Discovery across Georgian shops** (done) | Reuse | Already working in GE: profiles, negotiation, per-shop search, cross-shop ranking extension. Keep the "OUR EXTENSION" labelling honest. |
| **Shopper identity** | Change + Missing | What exists: per-merchant OAuth identity linking (auto-approve, fixed user, PKCE not checked, `list_orders` leak `:859`), a buyer hard-coded in `DEFAULT_ADDRESS` (`orchestrator.ts:73`), a wallet user hard-coded in CP (`:163`), and a passkey that gates a **server-held** device key. Missing: real login, per-user wallet/keys, consent screen, PKCE. The passkey-over-checkout-hash idea (`ap2.ts:87`, CP `:426-437`) is the part worth rebuilding; it needs https (tailnet http will not do once enrolled). |
| **Payment: Flitt card** | Change | Follow 6.2 touch points 1-4, 8, 10. Keep mandates and `termsMatch`; replace the simulated PSP authorize/capture with Flitt (INFERRED: Flitt's 3DS maps onto the existing `requires_escalation` path). |
| **Payment: TBC installments** | Missing | No terms/plan concept in the code; GE only shows plan numbers in product metadata. Needs: plan selection on checkout (we could model it after UCP `dev.ucp.common.payment.terms`, 2026-08-25), plan in the payment mandate, asynchronous bank approval through `requires_escalation` + `continue_url`, and a handler (6.2). |
| **Payment: USDC on Solana via x402** | Missing | Nothing on-chain. Mandate binding (`transaction_id = checkout_hash`) and `amount_range` are reusable ideas; credential, authorize and capture are different (6.2 rows 3, 4, 7, 8, 12). See `SOLANA-X402.md`. |
| **Security moment 1: prompt injection blocked** | Missing | No untrusted-text handling at all (`agent-loop.ts:25, :188`). The demoable version: put an injection in a GE product title/description, show the LLM tool result marked as untrusted and the action refused; and show that even if the model is fooled, the **open mandate** stops the purchase (merchant/amount constraints). Needs an LLM key; LLM mode has never been run by us. |
| **Security moment 2: mandate breach blocked** | Change | The mechanism exists and is the strongest part of the repo (`hnp_over_cap` at the PSP, `hnp_merchant_blocked` at the merchant, `tamper`). In GE both HNP scenarios currently reject for the wrong reason: fix the intent text to a Georgian query and the caps to GEL, then show the right error. Also fix the trace so the rejection is visible (section 8), otherwise the audience sees nothing. |
| **Orders** | Reuse (design) | Order object, signed webhooks, refund, dispute evidence, late-delivery remediation all work in GE today. |
| Spend policy, approval inbox, KYA, velocity | Reuse (design) | Good demo material; lock down the unauthenticated admin APIs if anyone outside the team can reach the ports. |
| Trace drawer | Change | Must show failures (8.1) and ideally merchant/PSP hops (8.3). |
| e2e and 27 scenarios | Change or cut | e2e is fully headphone-specific; either port the checks to GE data or cut it and keep `verify-ge.sh`. Scenarios 16, 23 and 25 must restore GE values, not the USD constants. |
| Google Pay / RTP handler, REST conformance router, ngrok tooling, OTel | Cut | Not needed for our flow. |

### Things I could not verify

- The UCP 2026-04-08 spec text itself (section 3 compares against the repo's vendored schemas and comments).
- Passkey / Touch ID path, LLM modes, the official conformance suite, `validate-compliance.ts`.
- Scenarios 16, 17, 18, 20, 21, 23, 25 on GE (not run to protect the live demo state; 16, 23 and 25 would break it).
- That an expired open mandate is accepted, and that a signer can drop signature components: both read from code, not tried.

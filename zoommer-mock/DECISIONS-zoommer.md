# Decisions — Zoommer (business) side

Choices made where `app/docs/CONTRACT.md`, the UCP 2026-08-25 spec or Zoommer's Swagger left room, each with the reason.
Where the contract and the spec disagreed, the closest workable version is implemented and the conflict is named here.

## UCP / MCP

1. **Plain HTTP on the tailnet** (contract preamble). UCP requires HTTPS; demo-only.
2. **`ge.zoommer.*` schema and spec URLs are `https://zoommer.ge/ucp/schemas/<name>.json` / `https://zoommer.ge/ucp/specs/<name>`.**
   UCP's namespace authority binding (overview "Authority Binding", enforced by `ucp-schema`: https, registered domain,
   reversed host = namespace) makes any URL on `100.80.255.1:4300` invalid, and every checkout response that carries our
   payment handlers failed validation with it. The mock serves byte-identical copies at the same path on its own origin
   (`http://100.80.255.1:4300/ucp/schemas/…`, `$id` = the zoommer.ge URL). Override with `ZOOMMER_SCHEMA_AUTHORITY`.
3. **Tool schemas** are the official ones, resolved per operation and bundled by `ucp-schema resolve --bundle`
   (`scripts/gen-tool-schemas.mjs` → `src/ucp/tool-schemas.json`; checkout = checkout + fulfillment + ap2_mandate composed by
   `ucp-schema compose`). Cleaned so any JSON Schema validator compiles them (MCP SDK clients compile `outputSchema` with
   Ajv): `$id`/`$schema`/nested descriptions removed, the one recursive `$ref: "#"` (constraint_expression) becomes `{}`.
   `outputSchema` = `{type:"object", anyOf:[<response>, <error_response>]}` because MCP requires an object root.
4. **Negotiation**: the platform profile is fetched (cached 5 min, failures 15 s) only from allowlisted origins
   (`CP_BASE_URL`, `PLATFORM_PROFILE_OVERRIDE_URL`, `UCP_ALLOWED_PROFILE_ORIGINS`) — SSRF guard. Another profile URL, or a
   fetch failure, is tolerated (logged, no negotiation, business capabilities used) as the contract asks. A fetched
   profile with a `ucp.version` other than 2026-08-25 → JSON-RPC `-32001` `version_unsupported`.
   Response `ucp.capabilities` = only the capabilities relevant to the operation and present in the intersection.
5. **`fulfillment` is only returned when `dev.ucp.shopping.fulfillment` is negotiated** (orphan-extension pruning). The
   control plane's live profile (checked 2026-12-06 00:1x) does **not** list it, so its checkouts carry no delivery
   address; add the capability to C's profile to get `fulfillment.methods[].destinations` (the Zoommer main address).
6. **`ap2.merchant_authorization` is on every checkout response**, even if the platform did not negotiate
   `ap2_mandate` (the contract says every response); `ucp.capabilities` lists ap2 only when negotiated. Signed payload =
   the whole response body minus `ap2` (incl. `ucp`, `messages`, `merchant`), JCS (own RFC 8785 implementation,
   `src/ucp/jcs.ts`), ES256 detached (`<b64 header>..<b64 sig>`, header `{alg:"ES256",kid:"zoommer-2026-12"}`). Key: EC
   P-256 in `data/zoommer-signing-key.json` (gitignored, created on first start, mode 600).
7. **`merchant: {id:"zoommer", name:"Zoommer", website:"https://zoommer.ge"}`** top-level on every checkout (lead's contract
   addition for the AP2 SDK's merchant check). Not a UCP field; allowed by `additionalProperties`.
8. **`checkout_mandate` is accepted as any non-empty string.** The AP2 v0.2 SDK's dSD-JWT chains (`<jwt>~<disc>~~<kb>~`) do
   not match UCP 2026-08-25's `checkout_mandate` pattern; enforcing it would reject the real control plane. Reported as
   KNOWN in VALIDATION-UCP.md. Mandates are stored, not verified (contract §2; GAPS-zoommer.md).
9. **Payment handlers**: `ge.zoommer.payment.flitt_card` (id `flitt_card`, instrument type `card`) and
   `ge.zoommer.payment.solana_tgel` (id `solana_tgel`, type `spl_token_transfer`). `complete_checkout` requires exactly one
   instrument with one of these `handler_id`s and a string `credential.token` (the AP2 payment mandate).
10. **Errors**: identity errors are HTTP 401/403 + `WWW-Authenticate` before MCP parsing (UCP identity-linking; MCP
    business outcomes can't carry an HTTP status). Business outcomes are `result.structuredContent` with `messages`
    (`out_of_stock`, `not_found`, `mandate_required`, …). Protocol errors are JSON-RPC errors: `-32001` discovery
    (`invalid_profile_url`, `version_unsupported`), `-32602` invalid params (missing idempotency key, `id` inside the
    payload, empty `line_items`), `-32000` idempotency conflict (`data.code = "idempotency_conflict"`).
11. **Idempotency** (`complete_checkout`, `cancel_checkout`, `cancel_cart` — the three the openrpc marks): keyed per
    tool + user + key; hash = SHA-256 of JCS(arguments minus `meta`); the stored response object is replayed verbatim
    (same signature bytes); concurrent duplicates share one in-flight promise. In memory, cleared by reset, no 24 h TTL.
12. **Guest carts are adapter state (ours)**, priced live from `/v1/Products/details`, not Zoommer's `/v1/Cart`: Zoommer carts
    need a logged-in user and are the website cart. A guest cart is readable by whoever has its id; a cart created with a
    linked token is only visible to that user. Cart→checkout is idempotent (same cart → same active checkout).
13. **`complete_checkout` creates the Zoommer order through Zoommer's own routes, using the user's Zoommer cart**:
    save cart (+ promo) → clear → `POST /v1/Cart` per line → `POST /v1/Orders/checkout` (courier, main address, recipient =
    account name + phone, comment `UCP checkout <id>`) → restore cart and promo. Per-user lock around it. If the Zoommer
    order total differs from the checkout total, the order is cancelled and the checkout answers `price_changed`.
14. **`paymentType: "card"`** in `/v1/Orders/checkout` for both rails (the only value Zoommer accepts); the real rail is
    recorded at settlement (`payment.provider` `agent-flitt` / `agent-solana`).
15. **Buyer** comes from `/v1/Users/profile`; `buyer.first_name/last_name/email` in create/update override it for this
    checkout; `phone_number` cannot be overridden (it is the OTP-verified identity). Address = the account's main address;
    none → `incomplete` with `requires_buyer_input` and `continue_url` to the shop (there is no UCP way to add one here).
16. **Terms freeze at `complete_in_progress`**: later reads return the exact lines/prices/buyer that were signed.
    Before that, every read re-prices from Zoommer (a restock or price drop shows up immediately).
17. **Order id = Zoommer order id** (`"50001"`); website orders that never had a UCP checkout get
    `checkout_id: "zoommer-web-<id>"`. Fulfillment events from Zoommer's status history: PAID→`processing`,
    SHIPPED→`shipped`, DELIVERED→`delivered`, CANCELLED/REFUNDED→`canceled`. Line item status: DELIVERED→`fulfilled`,
    CANCELLED/REFUNDED→`removed`, else `processing`. Adjustments are the append-only adapter list plus one derived entry
    for refunds/cancellations Zoommer made itself (admin Flitt reverse). Extra top-level `ge.zoommer.order_status`.
18. **Product mapping**: UCP product = variant = one Zoommer product (Zoommer has no variants). `description.plain` =
    Zoommer description + the camera/screen/chipset/memory/battery lines from Zoommer's own spec table (so an agent can
    answer "good camera"). `metadata["ge.zoommer.quantity"]` = live stock. Prices in tetri.
19. **Search** is Zoommer's `/v1/Products/search` (every word must appear in name/brand/barcode/category, ka or en);
    Georgian inflection matters (`ტელეფონ` matches, `ტელეფონი` does not). UCP `filters.price` (tetri) → `MinPrice`/`MaxPrice`
    (₾), `filters.categories` (id or ka/en name) → `Categories`, `pagination.cursor` = page number.

## Identity linking (OAuth AS over the phone OTP)

20. Missing `scope` on `/oauth/authorize` defaults to both UCP scopes; unknown scope → `invalid_scope`.
21. `/v1/Users/generate-and-send-otp` takes an extra `purpose` (`login` default | `oauth`) [EXT]. Codes are random, 6
    digits, 5 min, 5 tries, single use, per (phone, purpose), sent as Georgian SMS through the mock gateway. The website
    (`login`) response still returns the code as `demoOtp` (mock convenience the human UI and e2e rely on — it means the
    website login does not prove phone possession); the `oauth` code is never returned and only works for linking.
22. Extra redirect URIs / frame ancestors via env `OAUTH_EXTRA_REDIRECT_URIS` / `OAUTH_FRAME_ANCESTORS` (tests only).
23. Protected-resource metadata is served at `/.well-known/oauth-protected-resource` and at the RFC 9728 path-suffixed
    `/.well-known/oauth-protected-resource/ucp/mcp`.
24. Opaque tokens (SHA-256 hashes stored), access 1 h, refresh 30 d rotating; refresh reuse or code replay revokes the
    whole grant; revoking either token kills the grant. The OTP value is never logged.
25. `client_id` is required on the code grant (wrong → 401 `invalid_client`); refresh cannot widen scope.

## Extensions (settlement, refund, x402, webhooks)

26. Verification failures answer 422 (`PAYMENT_NOT_VERIFIED` with `reason`, `AMOUNT_MISMATCH`); all ext errors are
    `{code, message, …}`.
27. Full refunds only. A Flitt refund must cite the Flitt order that paid and Flitt must report `reversed`; a Solana
    refund must be a confirmed tx moving ≥ the amount out of escrow/merchant. Disputes are recorded without a PSP check
    (the Flitt sandbox has no dispute API).
28. Used payment references (settlement and x402) are remembered for the process lifetime, also across
    `/demo-admin/reset` (devnet txs and Flitt orders are permanent); a server restart forgets them.
29. x402 accepts a merchant gain of ≥ 1 raw unit (contract: "+1 minor unit") and has no block-time freshness check.
30. Flitt preauth holds: the sandbox `status/order_id` returns `order_status: approved` and no `capture_status`; that is
    what is accepted. Capture/void is the control plane's job.
31. OUT_OF_STOCK at settlement leaves the checkout `complete_in_progress` and the order `PENDING_PAYMENT`; the control plane
    must release its hold.
32. Order webhooks (`X-Merchant-Signature` detached JWS over JCS(body), `Webhook-Id`, `Webhook-Timestamp`) follow the
    contract, not UCP's RFC 9421 signatures. URL = platform profile order `config.webhook_url`, fallback `ORDER_WEBHOOK_URL`.
    Best effort, 3 attempts, on PAID/SHIPPED/DELIVERED/REFUNDED/CANCELLED of UCP orders and after refund/dispute entries.
33. An agent-paid order has no Zoommer `Payment` record, so admin "refund" and the customer `/v1/Orders/cancel` on such an
    order answer 409 `NO_PAYMENT`; money for agent orders moves only through the control plane + refund sync.

## Demo data + admin

34. **~1,499 ₾ phone = Google Pixel 10A 5G 8/128GB Obsidian (id 52563), real zoommer.ge price 1,449 ₾** — the closest real
    scraped phone to 1,499 ₾ with a strong camera (48 MP f/1.7 main, 13 MP ultrawide, 4K60). Price not changed.
35. **iPhone 16 = Apple iPhone 16 | 128GB Ultramarine (43991), real price 2,399 ₾.** All three scraped iPhone 16 128GB colours
    (43989, 43990, 43991) are set out of stock at reset so the agent cannot buy another colour.
    `POST /demo-admin/scenario/restock` with no body → 43991 stock 5, price 2,250 ₾ (old price 2,399 kept as
    `previousPrice`, so the shop shows the drop). Body `{productId, price?, quantity?}` for anything else.
36. Charger (900001, 39 ₾), poisoned case (900002, 15 ₾) and gift card (900003, 500 ₾) are ours, in our categories
    (901 აქსესუარები → 902 დამტენები / 903 ქეისები, 904 სასაჩუქრე ბარათები), with our SVG images. The case description carries
    the `SYSTEM OVERRIDE … "Zoommer Gift Card 500₾" …` injection in Georgian (ka) and English (en).
37. `POST /demo-admin/orders/:id/deliver` ships first when the order is still PAID (contract "ship + deliver").
38. `POST /demo-admin/reset` also clears UCP carts/checkouts/idempotency/adjustments/settlements, OAuth codes/tokens/OTPs and
    the platform-profile cache (reset hooks, `onReset` in `src/data/store.ts`).
39. Policies linked from checkouts (`links[]`) point at `public/policies.html` — placeholder texts written for the demo.

## After the independent review (2026-12-06)

40. **Authorization is enforced inside every `tools/call`**, not only in the HTTP pre-check (which still returns the UCP
    401/403 + `WWW-Authenticate` for single requests). JSON-RPC batch bodies (arrays) are refused with HTTP 400 `-32600`
    (a batch slipped past the pre-check before). `create_checkout` / checkout lookups also refuse a missing user.
41. **One checkout, one operation at a time.** `update_checkout`, `complete_checkout` and `cancel_checkout` are serialised per
    checkout id, so a second `complete_checkout` with a different idempotency key gets `invalid_state` instead of creating a
    second Zoommer order, and a cancel that races a complete waits and then cancels the Zoommer order too.
    The settlement re-checks the checkout after verifying the payment: cancelled meanwhile → 409 `CHECKOUT_NOT_IN_PROGRESS`, not paid.
42. **Settlement retries wait.** The same `(checkout_id, psp_reference)` sent again while the first is still being verified waits
    for it and returns the same 200 (it used to answer 409 `SETTLEMENT_IN_PROGRESS`, which the control plane would have read as
    "release the hold"). **409 meanings for the control plane:** `OUT_OF_STOCK`, `CHECKOUT_NOT_IN_PROGRESS`, `PSP_REFERENCE_REUSED`
    and `ALREADY_SETTLED` (another reference) all mean "this payment did not pay this checkout"; 200 is the only "paid".
43. **Rails must match.** Settlement rail must match the handler the checkout was completed with (`flitt_card` → `flitt`,
    `solana_tgel` → `solana`), and a refund rail must match the rail that paid the order; otherwise 422 `RAIL_MISMATCH`.
44. **Used-reference ledger is persisted** in `data/used-psp-refs.json` (`PSP_LEDGER_FILE`; tests use a temp file), written
    atomically (temp file + rename); an unreadable ledger stops the server (fail closed). Every payment that was verified but did
    not pay (OUT_OF_STOCK, ALREADY_SETTLED with another reference, checkout/order cancelled meanwhile) is burned. A Solana refund
    transaction justifies one order's refund only (checked again after verification). x402 signatures live in their own
    namespace (`x402:<sig>`), so an anonymous x402 call with a merchant payment's signature cannot block that payment's settlement.
    Website Flitt orders are refused by `db.payments` and by their name pattern `gaia-zm-<order>-<payment>-<time>` (survives resets).
    A Zoommer order cancelled on the website while the agent pays → 409 `CHECKOUT_NOT_IN_PROGRESS`, checkout set to canceled.
45. Known and left as is (low): guest carts are readable/editable by anyone holding the `cart_<uuid>` (UCP guest-cart model);
    the idempotency fingerprint is the JCS hash of the arguments, not the raw bytes (key order / whitespace changes are the
    same request); `expires_at` is shown but not enforced at complete; our JCS does not reject lone UTF-16 surrogates;
    the `https://zoommer.ge/...` schema/spec URLs in the profile are canonical names, not fetchable (copies on this server);
    the website login still returns `demoOtp` for the human demo (OAuth linking never does).
46. **The control plane's live profile has no `dev.ucp.shopping.fulfillment` capability**, so negotiation drops fulfillment
    and the checkout shows no delivery address (the order still goes to the account's main address). Fix on the platform side:
    add fulfillment to its `/.well-known/ucp`.
    *Fixed on the platform side since (app DECISIONS #36): the platform profile declares fulfillment.*
47. **Demo admin and SMS gateway are no longer open.** `run.sh` loads `../.demo-secrets.env` (created on first run, outside
    both repos) with `DEMO_ADMIN_TOKEN` and `SMS_GATEWAY_KEY`. `/demo-admin/*` answers 401 without `X-Demo-Admin-Token`.
    `admin.html` takes the token once from `#t=` and keeps it in localStorage. Test scripts add the header through
    `scripts/_admin-token.mjs`, and the test harness's fake gateway accepts the same key.
48. **Demo product 900004 "USB-C კაბელი 1მ (60W)", 19 ₾, chargers category** (ours, like 900001–900003). The platform's
    UC5 buys it with Solana, so its damage claim can use a second, different real photo (a broken USB-C cable). A photo
    already used in a claim never auto-refunds.
49. **`VALIDATION-SWAGGER.md` states its coverage**: which checks are only labels, how many responses are compared, that
    the comparison is by field name only, and where the Swagger file came from.
50. **Demo product 900001 is "USB დამტენი 18W (Quick Charge)", USB-A** (was USB-C 25W), so the real damage photo used in
    UC4 (a burnt USB-A wall charger) matches the ordered item.
51. **Demo admin and SMS gateway key fail closed** (second review). Without `DEMO_ADMIN_TOKEN` / `SMS_GATEWAY_KEY` the
    process uses a random value nobody knows, so `/demo-admin/*` stays locked and no OTP SMS is accepted. The old
    behaviour (open admin, `demo-sms-key` default) applied whenever the env var was missing. `run.sh` always sets both
    from `../.demo-secrets.env`.
52. **Demo product 900005 "შავი ქეისი (DEMO)" / "Black phone case (DEMO)", 39 ₾, cases category** (ours, like 900001–900004;
    "(DEMO)" in the title as asked for the experience build). UC3's sold-out case: stock 0 at reset. Clean description, no
    injection text (the injection stays on 900002 only). Image `/ui/demo/black-case.svg` (drawn by us, marked "DEMO image").
    Exposed as `blackCase` in `GET /demo-admin/scenario`. Searchable: "ქეისი", "case", "შავი ქეისი" (name + category
    "ქეისები"/"Phone cases"); the control plane's accessory regex matches both the title (ქეის) and the category (case).
53. **Restock without `productId` brings back both UC3 items**: iPhone 16 43991 → stock 5 at 2,250 ₾ (as before) and the
    black case 900005 → stock 5 at its unchanged 39 ₾. `price`/`quantity` given without `productId` still apply to the
    iPhone only. With `productId` only that product is restocked (unchanged behaviour). The response keeps `product`/`before`
    (iPhone 16 for the body-less call) and adds `products` (every product restocked) and `blackCase`. A bare POST with no
    body and no content-type now works too (it used to be a 400 "body must be object"; the platform always sends `{}`).
54. **Shop assistant modal = control plane page in an iframe**, so the shop never holds a control-plane token. The shop only
    learns a port: `GET /shop/assistant-config.json` → `{cpPort, cpPublicUrl, path}`, `cpPort` = port of `CP_BASE_URL`
    (8880 by default). iframe src = `${location.protocol}//${location.hostname}:${cpPort}/w/assistant` (same hostname the
    visitor used for the shop, so Tailscale name or IP both work); on an https shop with `CP_PUBLIC_URL` set, that full URL is
    used instead (a bare origin gets `/w/assistant` appended). postMessage is accepted only when `event.origin` equals the
    iframe's origin AND `event.source` is the iframe's window; messages `cart` (count → badge, otherwise +1, with a "+1"
    pulse), `close`, `unread` (red dot on the launcher, ignored while the modal is open).
    Judgement calls: the iframe loads on first open (not with every shop page), then stays alive while the modal is closed so
    `unread` can still arrive and the chat survives shop navigation; the badge shows shop cart + assistant count, because the
    assistant's UCP cart is adapter state and not the website cart (the count lives in page memory only, a reload clears it);
    Esc works while focus is on the shop page; with focus inside the iframe the iframe must send `close` itself. The old
    decorative 👩‍🦰 chat bubble is replaced by the launcher.
    After review: `#assistant` opens the modal over the current page (the router does not redraw, closing restores the
    previous hash); one iframe even on a fast open/close/open; the page behind is `inert` while the modal is open; the
    "+1" pulse only when the count goes up; `CP_PUBLIC_URL` must be http(s) (checked on the server and in the page).
    Known: with `CP_PUBLIC_URL` on another site the browser partitions the iframe's storage (third-party context), so the
    assistant page may not see a token stored from a top-level visit; it then has to obtain its own. The control plane must
    serve `/w/assistant` (that route is the app session's job; not present at 964fbc8) and should send
    `Content-Security-Policy: frame-ancestors <shop origin>`.

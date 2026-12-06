# GAPS — what Georgian shops, rails and the standards must add

What we had to build ourselves, fake, or leave open to make agentic payments work against a Georgian retailer. Rule
used throughout (HANDOFF.md):
- In Zoommer's Swagger → mirrored.
- Thin adapter state → ours, labelled.
- Needs the shop / PSP / bank → a marked extension + listed here.

Zoommer-side details, with code pointers, are in `zoommer-mock/GAPS-zoommer.md` (Z1–Z16, A1–A9); the ids below refer to it.

## 1. Georgian retailers (Zoommer / CS-Cart-style shops)

| # | Gap | What we built instead (marked extension) |
|---|---|---|
| R1 | **No token layer over phone + OTP login.** Zoommer's login returns its own JWT to its own website; there is no OAuth authorize/consent page, PKCE, token revocation, discovery metadata or scopes (Z2), and the OTP is not purpose-bound (Z3). | OAuth 2.0 authorization server over the existing OTP login: `/oauth/authorize` (phone + SMS code + consent, iframe-able), PKCE S256 required, RFC 7009 revoke, RFC 8414 / 9728 metadata, scopes `dev.ucp.shopping.checkout:manage` / `order:read`; OTP with `purpose: "oauth"`, SMS-only. |
| R2 | **No signed external payment confirmation.** `/v1/Payments/start` only returns a hosted page for a human; nothing lets a platform tell the shop "this PSP / on-chain payment paid checkout X" (Z4). | `POST /ext/agent-payments/settlement`, signed by the control plane (detached ES256 JWS over JCS, `X-CP-Signature`). Zoommer re-verifies with Flitt's Status API or Solana RPC itself and answers 200 PAID or a coded 409. |
| R3 | **No atomic stock contract.** Stock is taken only at capture and the real flow oversells (Z5). | Synchronous check-and-take at settlement → `409 {"code":"OUT_OF_STOCK"}`; the platform then reverses the hold. A soft-hold at checkout would be better and is not built. |
| R4 | **No refund / dispute sync for payments made outside Zoommer's own checkout** (Z6, Z16). | `POST /ext/agent-payments/refund` (`refund` / `dispute_opened` / `dispute_resolved`), re-verified against Flitt / devnet, recorded as UCP order adjustments + signed order webhook. |
| R5 | No UCP surface at all (Z1): no `/.well-known/ucp`, no MCP endpoint, no signing key, no order webhooks (Z7), no payment-handler definitions (Z13). | Full UCP 2026-08-25 business side over MCP (13 tools), ES256 key, `ge.zoommer.payment.flitt_card` / `ge.zoommer.payment.solana_tgel`, signed order webhooks. `ge.zoommer.*` schemas must live on zoommer.ge (Z14); the mock serves copies. |
| R6 | **Zoommer does not verify AP2 mandates** (Z8) and does not bind a payment to its mandate (Z9, Z10): it ignores the `ap2:<hash>` we put in Flitt `merchant_data` and in the Solana memo. Any unused, verified payment of the exact amount could settle a checkout once. | The platform verifies everything before paying; Zoommer stores the mandates and re-verifies the money. Closing this needs the shop (or its PSP) to verify AP2 SD-JWT chains — not built. |
| R7 | No paid, verifiable data API for agents (Z12). | x402 v2 `GET /ext/x402/verified-stock/:id` on devnet, replay-protected. |
| R8 | Open items from the Zoommer reviews, left as is: guest carts readable by anyone with the cart UUID; checkout `expires_at` not enforced; idempotency compares JCS hashes, not raw bytes; the website demo login still returns the OTP (`demoOtp`) for the human baseline. | Listed in `zoommer-mock/DECISIONS-zoommer.md`. |
| R9 | Swagger check (`zoommer-mock/VALIDATION-SWAGGER.md`): 0 fail. **3 warnings**: the mock returns extra product / category fields (e.g. `quantity`, `currency`, `productsCount`) that the real response schemas do not declare. The mock's `lang` query parameter is a marked extension. | Kept; documented. |

## 2. Georgian payment rails (Flitt / local banks)

| # | Gap | What we did |
|---|---|---|
| P1 | **The saved-card token (`rectoken`) is uncapped and not bound to a mandate.** Whoever holds it can charge any amount, any number of times. Stripe's Shared Payment Token or Visa Intelligent Commerce credentials carry amount, merchant and expiry limits; Flitt's does not. | The rectoken never leaves the control plane (vault). The cap is enforced in our code: AP2 `amount_range` / `budget`, the cumulative ledger and the kill switch. The rail itself would not stop a compromised control plane. |
| P2 | **No standard UCP payment-handler spec for Flitt.** | Our own `ge.zoommer.payment.flitt_card` handler: preauth on the saved card (`preauth: Y`) → settlement → capture, reverse on any failure. |
| P3 | **Flitt callbacks need a public URL**; this demo runs on a tailnet host over HTTP. | Every Flitt result is taken from the Status API and its SHA-1 response signature is verified (same check as a callback). `/callbacks/flitt` exists and verifies signatures if a public URL is configured. |
| P4 | **The Flitt sandbox has no dispute / chargeback API** (Z11). | The dispute packet goes to a human; Zoommer records the dispute as reported by the signed call. |
| P5 | No way to force a decline on an already-verified saved card in the sandbox. | The declined-card case (4444 1111 5555 6666) is shown on Zoommer's website checkout; the agent path shows 409 out-of-stock + hold reversal instead (DECISIONS #15). |
| P6 | No GEL stablecoin on Solana. | Our own devnet SPL token **tGEL** (2 decimals), 1 tGEL = 1 GEL by construction; no exchange rate is modelled (decision 3). |

## 3. Global standards (UCP 2026-08-25 / AP2 v0.2)

| # | Gap | What we did |
|---|---|---|
| S1 | **UCP `Order` has no buyer-initiated refund / return / dispute operation** (the `order:manage` scope names them; no tool defines them) (Z15). | Custom path: photo → vision verdict (JSON only) → control-plane rule → Flitt reverse / Solana escrow refund → signed refund sync → UCP order adjustment. Not callable by an agent over UCP. |
| S2 | **AP2 open mandates have no stock / price watch trigger.** The spec has the constraint types for *what* may be bought (`checkout.line_items`, `payment.amount_range`), not *when* to fire. | A deterministic 4-second watcher in the control plane (no LLM) fires the open mandate when Zoommer's UCP catalog shows the item in stock at or below the limit. |
| S3 | **No native Solana escrow or x402 payment-handler profiles in UCP.** | `ge.zoommer.payment.solana_tgel` handler and an x402 resource of our own. The **escrow is a control-plane-held devnet wallet, not an on-chain program**, so it is not trustless: the control plane could move the funds. A program escrow is future work. |
| S4 | **UCP ↔ AP2 format conflict.** UCP 2026-08-25 `ap2.checkout_mandate` has the pattern `^jwt(~disclosure)*$`; AP2 v0.2 SDK presentations are dSD-JWT chains (`…~~…~`, trailing `~`). | Zoommer accepts the AP2 form. Both validators report it as KNOWN (VALIDATION-UCP.md, VALIDATION-UCP-LIVE.md). |
| S5 | **AP2 has no category constraint.** "Phones and accessories only" cannot be expressed in a mandate. | Category allowlist enforced by the control-plane firewall from Zoommer's catalog categories. Gift cards / stored value are never agent-purchasable. |
| S6 | **Who sets `requires_escalation`?** In UCP the business sets it, but Zoommer does not know the user's spending policy. | The platform reports the escalation to the assistant in the UCP message shape (`requires_buyer_review`, `continue_url`). The AP2 side is real: the agent key cannot sign above `amount_range.max`, so a human-present mandate is required. |
| S7 | **AP2 SDK bugs** (commit e1ea56d): `delegate_claims_from_model` breaks every mandate with `payment.agent_recurrence` (Enum not JSON-serialisable); `ReceiptClient.verify_receipt` calls an "optional" callback unconditionally. | Patched at import in our sidecar; the vendored SDK is untouched (DECISIONS #27–28). |
| S8 | **Prompt injection cannot be prevented, only contained.** AP2's own security section says so. | Merchant text is untrusted data. The firewall re-reads the checkout from Zoommer, re-prices it, scans for instructions, and checks category, cap, idempotency and kill switch before any payment API call. The demo's "hijacked agent" is a replay through the same MCP path (DECISIONS #19), because Claude usually refuses the poisoned instruction. |

## 4. Limits of this build (not standards gaps)

- **Experience build (6 Dec):**
  - Microphone inside the modal: the call tab is an https voice page framed by http shop / control-plane pages, and
    browsers allow the microphone only when every ancestor is a secure context. The demo browser needs chrome://flags
    "Insecure origins treated as secure" for the shop and control-plane origins (or TLS everywhere, as production must).
  - The `zoommer.ge/ok|x|ret/…` SMS links are display text; in the demo they open the control plane's pages inside the
    phone window. A real deployment needs a Zoommer short-link domain (or the control plane's own) and a real SMS gateway.
  - Shop and control plane must be opened on the same hostname (both `100.80.255.1` or both `nairos-devbox`), or the
    assistant iframe gets partitioned storage and asks for pairing.

- One demo shopper; all platform state is in memory and lost on restart. The audit log is persisted and hash-chained.
- HTTP on a tailnet address, not HTTPS. Production needs TLS everywhere: the OAuth redirect and the token endpoint require it.
- The LLM runs through the local `claude` CLI (no API key on the machine). The firewall never depends on its output.
- Vision verdicts come from the same CLI with the image passed inline and no tools at all (`--tools ''`; checked: the
  CLI reports `tools: []`, `mcp: []`). Confidence is the model's own number; the ≥ 0.7 threshold and the 200 ₾ auto-refund limit are policy, not calibrated.
- The platform's AP2 keys (trusted surface, agent, control plane) are local files, not an HSM / KMS.
- `/mcp/*` is limited to local callers by address, with no client authentication. Any process on the machine can drive
  the demo shopper's session, and `/mcp/zoommer` attaches the shopper's OAuth token. Seen during the build: the sibling
  `voice/` prototype calls the same endpoints (the audit now labels callers; it was asked to send `x-mcp-caller: voice`).
  `request_payment` from any local caller is still bounded by the mandate, the intent check, the cap and the firewall.
- **AP2 here is the control plane checking itself.** One sidecar on 127.0.0.1:8881 (no authentication) holds the
  trusted-surface key and the agent key, and the control plane is also the verifier. The trusted-surface key is
  published (`/.well-known/ap2-keys.json`) so anyone can verify, but only Zoommer verifying mandates (R6) would make it
  a real second check. Production: trusted-surface key in the user's device / bank, agent key in an HSM, merchant
  verifies.
- **Nonces are issued by the control plane, not by the merchant.** AP2's KB-SD-JWT nonce is meant as the verifier's
  challenge. Zoommer issues none and ignores it; replay at Zoommer is stopped by the checkout-hash binding plus
  `ALREADY_SETTLED` / `PSP_REFERENCE_REUSED`.
- **The Solana escrow is a control-plane wallet, and the control plane also holds Zoommer's devnet merchant key**: it
  signs merchant→user refunds after escrow release. On a real deployment the merchant signs its own refunds.
- **Damage claims**:
  - photo reuse is caught only for identical files (sha-256), not for crops or edits;
  - the vision model does not compare with the catalog image;
  - no return shipping is required;
  - confidence is the model's own number.

  The 200 ₾ limit, one claim per order and claims only after delivery are the only brakes. An order that never
  arrives cannot be claimed in the app (no non-delivery flow); delivery state lives in memory and is lost on restart. Delivery comes from
  Zoommer's signed webhook; in the demo the merchant's back office marks orders delivered.
- **Intent check** (DECISIONS #43, #52, #61) matches words, not meaning: a user message from the last 30 minutes with
  buy wording, no question mark and no negation, naming the item by its catalog title (two distinctive words, generic
  words half) or one word plus its price. Each message buys one unit once. It is conservative (short requests need an
  approval) but still lexical: an unusual phrasing can match or miss. Mismatches become approvals, never blocks.
- **Money states that need a human**: `capture_pending` (Flitt capture failed 3× and 10 slow retries),
  `settlement_unknown`, holds whose undo is not confirmed, refunds that fail after a claim (dispute), and Solana
  transfers still unknown after 20 re-checks end in `needs_review` / `release_needs_review`. Nothing resolves
  them automatically and there is no back-office screen for them; they are visible in the payments panel and audit.
- **Demo secrets**: the UI token is in the `#k=` link and is sent as `?k=` on the event stream; the Zoommer back-office
  token is kept in the browser's localStorage on Zoommer's origin. Both are demo-grade (tailnet only).
- **Audit log integrity**: the hash chain is an HMAC with a key stored next to the log, so whoever can write the data
  folder can rebuild the chain. Production: asymmetric signatures and the head anchored outside the machine.
- **Refund speed**: the brief's "400 ms refund" is not met. Devnet refunds were observed at about 1–9 s, more when the
  public RPC rate-limits (HTTP 429). RPC errors are now treated as "unknown" and re-checked, never as "failed".
- **Public devnet RPC rate limits** (HTTP 429 per IP) hit hardest when tests, the demo and the voice prototype all
  run from this machine. During rehearsal on 6 Dec a Solana payment failed cleanly because no blockhash could be
  fetched. The code now treats this honestly (unknown ≠ failed, background wallet refresh), but a dedicated RPC URL
  (`SOLANA_RPC`, e.g. a free provider key) would make the live demo far more reliable.
- **The brief's locked GEL↔USDC rate is not built** (user decision 3: tGEL, no rate).
- **LLM latency**: assistant turns took 2–70 s (the local `claude` CLI). The brief asks for a fast tool-calling LLM.

## 5. Customer-side firewall (limits)
- **Lexical, not semantic.** The rules catch known override / jailbreak wording in English and Georgian and the cheap
  obfuscations (case, full-width, zero-width, leetspeak inside words, spaced letters). Paraphrases, homoglyphs from other
  scripts (Cyrillic "ѕуѕтем"), other languages, and text the OCR misreads can pass. What does not depend on wording:
  prices always come from Zoommer, > 200 ₾ never auto-refunds, refund ≤ paid, one refund per order.
- **OCR is best-effort.** tesseract reads clean overlaid text well (the attack photo: all three lines). Small, rotated,
  low-contrast or handwritten text may be missed. The vision model's transcription is the second chance, and it is an
  LLM that the photo may be trying to fool.
- **One shopper, phone from the demo identity.** The caller gate compares phone numbers with the single linked
  shopper (`S.phone`). Production: compare with the OTP-verified identity of the session and the order's owner from
  Zoommer.
- **Voice channel.** The voice prototype calls the same MCP tools, so the same gates apply to it. There is no voiceprint or
  caller-ID check.
- **No cancel / refund tool for the assistant.** The assistant cannot cancel or refund an order. The only refund path is the
  photo claim, so "refund my sister's order" is refused by construction, and the caller gate makes the refusal visible.
- **Experience build, still open:** TBC installments run on Flitt's sandbox Demo Bank (`payment_systems=installments`,
  `payment_method=x`); an approved installment is shown and SMSed but not yet turned into a Zoommer order (needs a
  settlement path for installment orders). Production uses `payment_method=tbc` (real bank, TBC customers only).

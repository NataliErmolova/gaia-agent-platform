# AP2 inventory (commit e1ea56d, 2026-04-29) vs our "AP2-style" control plane

Citations are `file:line`, relative to `research/specs/AP2/`. Short forms:
SPEC=docs/ap2/specification.md, AUTH=docs/ap2/agent_authorization.md, CM=docs/ap2/checkout_mandate.md,
PM=docs/ap2/payment_mandate.md, FLOW=docs/ap2/flows.md, SEC=docs/ap2/security_and_privacy_considerations.md,
IMPL=docs/ap2/implementation_considerations.md, OV=docs/overview.md, FAQ=docs/faq.md,
GEN=code/sdk/python/ap2/sdk/generated/ (source of truth for v0.2 objects), TY=GEN/types/,
CON=code/sdk/python/ap2/sdk/constraints.py, LEG=code/sdk/python/ap2/models/ (v0.1 legacy objects),
SAMP=code/samples/python/. Ours: `app/src/control.js` (CTL), `app/src/contracts.ts` (CT).

## 1. Version and status

- Spec title "Agentic Payment Protocol (v0.2)" SPEC:1. Index links "AP2 v0.2 Release and FIDO Alliance Donation" docs/index.md:49; standardization continues in FIDO Agentic Authentication + Payments Technical WGs docs/index.md:190. Open source project created by Google FAQ:104.
- Status: pre-1.0, non-final. Normative core = SPEC + AUTH + CM + PM; FLOW examples are explicitly non-normative FLOW:15. Normative dependency on an *individual draft* "Delegate SD-JWT" AUTH:543.
- Schema versioning by `vct` suffix: implementations MUST match exact string incl. `.1` SPEC:136-143.
- **Two generations in the repo.** v0.2 (normative): Checkout Mandate + Payment Mandate, open/closed, SD-JWT (GEN/*, schemas code/sdk/schemas/ap2/*.json). v0.1 legacy: IntentMandate / CartMandate / PaymentMandate (W3C PaymentRequest based) in LEG/mandate.py, still used by the older A2A samples. SPEC:106-107 says AP2 defines **two** mandate types; IntentMandate/CartMandate are NOT part of v0.2.
- Scope: AP2 is a security layer inside a commerce protocol; catalog/checkout APIs out of scope; designed for UCP SPEC:20-24. MCP server/SDK "working on it" FAQ:38-41.

## 2. Complete inventory

### 2.1 Roles (SPEC:30-57)
| Role | Duty | Agentic? |
|---|---|---|
| Shopping Agent (SA) | discovery, builds checkout, executes purchase SPEC:35-36 | expected agentic SPEC:82-84 |
| Credential Provider (CP) | source of payment credentials; verifies agent is authorized; scopes the credential SPEC:37-40 | MAY be either SPEC:72-76 |
| Merchant (M) | provides/completes checkout; integrity of inventory, pricing, discounts SPEC:41-44 | MAY be either |
| Merchant Payment Processor (MPP) | processes payment; verifies credential is scoped to this checkout SPEC:45-48 | MAY be either |
| Trusted Surface (TS) | UI trusted to get informed consent before user-signed mandate SPEC:49-51 | MUST be non-agentic SPEC:78-80 |
| Network / issuer | not a formal role, but verifies Payment Mandate and receives Payment Receipt SPEC:147-161, 319-333 | — |
| User Credential Issuer, Agent Provider | trust anchors for delegation AUTH:44-59 | — |

- One entity may play several/all roles, taking all duties SPEC:53-55; roles MAY delegate SPEC:57, 297-300.
- All validation for any role MUST be deterministic code SPEC:96-98. LLMs/agents MUST be treated as attackers; prompt-injection prevention assumed infeasible SEC:5-8.
- Legacy v0.1 also named a "Payment Agent" role docs/glossary.md:24.

### 2.2 Mandate types (v0.2, normative)
General SD-JWT mandate claims AUTH:433-447: `vct` REQUIRED; `constraints` OPTIONAL array of `{type, ...}`; `cnf` OPTIONAL, REQUIRED while open. Open mandate need not have all required fields; closed MUST AUTH:444-446. New mandate/constraint types MAY be defined, rDNS/URN naming RECOMMENDED AUTH:449-453.

**CheckoutMandate (closed)** GEN/checkout_mandate.py:12-35; CM:14, 26-33
| field | type | req | meaning |
|---|---|---|---|
| vct | Literal `mandate.checkout.1` | default | type id :17 |
| checkout_jwt | str | REQ | base64url merchant-signed JWT of the Checkout; selectively disclosable :21-24. With UCP MUST be the UCP Checkout object CM:30-33 |
| checkout_hash | str | REQ | base64url hash of checkout_jwt; alg = `_sd_alg` or sha-256 :26-28, CM:26-28 |
| iat / exp | int? | opt | unix epoch :30-34 |

**OpenCheckoutMandate** GEN/open_checkout_mandate.py:69-91 — `vct` `mandate.checkout.open.1`:74; `constraints: list[AllowedMerchants|LineItems]` REQ :78; `cnf: dict` REQ (RFC 7800) :82; `iat`,`exp` opt :86-90.

**PaymentMandate (closed)** GEN/payment_mandate.py:16-55
| field | type | req | meaning |
|---|---|---|---|
| vct | `mandate.payment.1` | default | :21 |
| transaction_id | str | REQ | base64url hash of checkout_jwt (= checkout_hash) :25-27 |
| payee | Merchant | REQ | receiving merchant :29 |
| pisp | PISP? | opt | payment initiation service provider :32 |
| payment_amount | Amount | REQ | int minor units + ISO 4217; final value confirmed by user :35-37 |
| payment_instrument | PaymentInstrument | REQ | :39 |
| execution_date | str? | opt | ISO 8601; absent = immediate :42-44 |
| risk_data | dict? | opt | risk signals collected by the TS at mandate creation :46-48 |
| iat / exp | int? | opt | :50-54 |

**OpenPaymentMandate** GEN/open_payment_mandate.py:148-200 — `vct` `mandate.payment.open.1` :153; `constraints` REQ, union of 8 types :157-168; `cnf` REQ :170; optional preset `payee`,`payment_amount`,`payment_instrument`,`pisp`,`execution_date`,`risk_data`,`iat`,`exp` :174-199. Preset values MUST appear identically in closed (AUTH:461-462; CON:433-488 checks payee, amount, instrument, execution_date only).

**Receipts** (Verifier-signed JWT; MUST be returned on accept or reject AUTH:496-497, SPEC:130-131, 159-161). Generic: `iss` REQ (verifier), `result` success|error, `reference` = hash of final SD-JWT computed like `sd_hash`, `error` REQ if error, `error_description` AUTH:503-516. Typed (note: typed models use `status`, not `result`):
- CheckoutReceipt GEN/checkout_receipt.py:22-81: `status` 'Success'|'Error', `iss`, `iat`(int REQ), `reference`, `error`/`error_description` (REQ on Error :64-69), `order_id` (REQ on Success :44).
- PaymentReceipt GEN/payment_receipt.py:22-91: same + `payment_id` REQ always :44/:76, `psp_confirmation_id`, `network_confirmation_id` REQ on Success :45-51.
- Error codes: `invalid_credential` (terminal), `unresolved_constraint` (MAY fall back to HP/non-agentic), `invalid_mandate` (terminal), `mandates_not_supported` AUTH:521-535.

**Shared types**: Amount{amount:int minor, currency:str} TY/amount.py:10-19. Merchant{id REQ, name REQ, website?} TY/merchant.py:10-18. PaymentInstrument{id REQ, type REQ, description?} TY/payment_instrument.py:10-21 (no extra=allow → unknown fields such as x402 `payee_address` are dropped on validation). PISP{legal_name, brand_name, domain_name(eIDAS QWAC)} TY/pisp.py:10-19. JWK: kty 'EC', crv 'P-256', alg 'ES256' only, extra=forbid TY/jwk.py:39-59. Checkout (UCP 2026-04-08, extra=allow) TY/checkout.py:30-64: `id`,`line_items`,`status`(incomplete|requires_escalation|ready_for_complete|complete_in_progress|completed|canceled :17-28),`currency`,`totals`(exactly one subtotal + one total :51-53),`links` REQ :55, opt `merchant`,`buyer`,`messages`,`expires_at`,`continue_url`. LineItem{id, item, quantity≥1, totals, parent_id?} TY/line_item.py:13-27. Item{id, title, price int≥0 minor, image_url?} TY/item.py:10-24. Total{type: subtotal|discount|items_discount|fulfillment|tax|fee|total, display_text?, amount int signed} TY/total.py:10-20. Message error/warning/info TY/message*.py.

### 2.3 Constraints (open mandates). Unknown constraint MUST fail AUTH:465.
Checkout (CM:35-143):
- `checkout.allowed_merchants` {allowed: Merchant[] (SD array)} — merchant MUST be among revealed elements; empty → invalid CM:45-58; GEN/open_checkout_mandate.py:14-26.
- `checkout.line_items` {items:[{id, acceptable_items:[{id,title}] (SD), quantity>0}] min 1} — each requirement filled exactly by matching IDs, no reuse, max-flow == both totals CM:71-105; GEN/open_checkout_mandate.py:29-66. Cannot split across multiple checkouts CM:107-110.
Payment (PM:29-266; GEN/open_payment_mandate.py):
- `payment.agent_recurrence` {frequency ON_DEMAND|DAILY|WEEKLY|BIWEEKLY|MONTHLY|QUARTERLY|ANNUALLY, max_occurrences?} — spacing + count PM:47-62; :63-88.
- `payment.allowed_payees` {allowed: Merchant[]} PM:73-87; :17-29.
- `payment.allowed_payment_instruments` {allowed: PaymentInstrument[]} PM:102-117; :121-134.
- `payment.allowed_pisps` {allowed: PISP[]} PM:138-150; :137-145.
- `payment.amount_range` {currency, max:int minor REQ, min?} PM:166-180; :32-47.
- `payment.budget` {max: **float**, currency} — cumulative over all closed mandates from this open one, add after approval PM:192-208; :91-102. SDK multiplies max×100 (major units) CON:303 while amount_range is minor units — inconsistency.
- `payment.reference` {conditional_transaction_id = digest of open Checkout Mandate} — checkout chain MUST contain that open mandate PM:219-234; :50-60.
- `payment.execution_date` {not_before?, not_after?} PM:244-257; :105-118.
- New constraint type MUST specify unique `type`, schema incl. SD fields, evaluation algorithm SPEC:371-379.

### 2.4 Signing / verifiable credentials
- Format: SD-JWT (RFC 9901) VCs SPEC:396-401, AUTH:418-431; other VDCs (mDoc) allowed AUTH:94-95, 429-431.
- Delegation models: (a) User Credential: issuer-backed credential held by TS, presented via OpenID4VP with `transaction_data` `{type:"delegate", format, delegate_payload[], delegate_disclosures?}` AUTH:69-117; DC API RECOMMENDED AUTH:119-121; example uses EMVCo DPC `com.emvco.dpc` + ES256 AUTH:126-283. (b) Trusted Agent Provider: provider key signs after TS consent; agent MUST NOT access the key AUTH:289-312.
- Human present: TS signs closed mandates with `user_sk` (or Agent Provider key) FLOW:57-61. HNP: user/provider signs open mandates with `cnf`=agent_pk FLOW:109-116, SPEC:225; agent signs closed with `agent_sk` as KB-SD-JWT, `sd_hash` binds closed→open FLOW:146-150, SEC:32-35.
- Merchant MUST sign the Checkout JWT SPEC:126-128; must be non-deterministic signature (ECDSA, not Ed25519) to resist rainbow tables SPEC:154-157, SEC:139-148. SD digests MUST be salted SEC:141-143. Receipts: ES256 JWTs code/sdk/python/ap2/sdk/README.md:28. Same hash alg for SD digests and checkout_hash IMPL:115-116; store compact serialization for disputes IMPL:108-113.
- Verification rules for chains: verify per Delegate SD-JWT; open claims unchanged in closed; evaluate every constraint AUTH:455-465.

### 2.5 Flows
Human present (FLOW:18-77; SPEC:192-219): shop → merchant signs checkout → SA picks instrument from CP → SA builds Checkout+Payment mandate content → TS renders, authenticates (biometric), signs → SA sends Payment Mandate to CP (may go to network, returns scoped token) → SA sends token + Checkout Mandate to Merchant → Merchant verifies vs current cart, initiates payment with token + checkout hash → MPP verifies Payment Mandate in token + hash binding → MPP-signed Payment Receipt to SA/CP/Network; Merchant-signed Checkout Receipt to SA. Push payments: merchant instead receives confirmation of funds sent SPEC:207-209. HP may collapse to a traditional e-commerce journey SPEC:217-219.
Human not present (FLOW:79-167; SPEC:221-254): 1a user approves open mandates (open Payment includes hash of open Checkout = `payment.reference`) → user leaves → 1b agent builds cart, merchant signs → 2 agent selects open mandates, signs closed ones → CP verifies open+closed, issues token → merchant verifies closed + open constraints → MPP verifies bindings incl. open checkout hash → receipts. `exp` as small as possible RECOMMENDED SPEC:227-229. Only needed disclosures MUST be presented SPEC:242-243, AUTH:486-488. HNP→HP by `unresolved_constraint` FLOW:11-13; merchant can force user back OV:258-262. Agent-to-agent delegation out of scope SPEC:256-260.

### 2.6 Challenge / step-up
- Any party (issuer, CP, merchant) may challenge via existing mechanisms like 3DS2; presented on a TS (hosted 3DS), may need redirect; user resolves on trusted surface OV:227-233. Not normative in SPEC.
- Sample: MPP raises OTP challenge as A2A `input_required` task; mock OTP "123" SAMP/src/roles/merchant_payment_processor_agent/tools.py:97-123, 227; SA retries with `challenge_response` SAMP/src/roles/shopping_agent/tools.py:278-310; README SAMP/scenarios/a2a/human-present/cards/README.md:46-49. x402 samples skip OTP SAMP/scenarios/a2a/human-not-present/x402/README.md:47-48.

### 2.7 Payment methods
- Instrument-agnostic; new instruments = unique `type` (+ type-specific props MAY) SPEC:389-394. Initial version: pull (cards); roadmap: e-wallets, push (UPI, PIX), digital currencies docs/index.md:107-111. Push: CP may "initiate sending of funds" and release a "funding reference number" IMPL:72-73; PISP fields/constraint for open-banking PM:138-150.
- x402: "AP2 compatible x402 extension is coming soon" SAMP/scenarios/a2a/human-present/x402/README.md:6-9; FAQ points to a2a-x402 FAQ:43-58. v0.2 sample instrument `type='x402', id='x402-base-sepolia-usdc'` + payee_address/facilitator SAMP/src/roles/shopping_agent_v2/shopping_agent/mandate_tools.py:93-100; PSP MCP tool `settle_payment(payment_token, checkout_jwt_hash, open_checkout_hash)` SAMP/src/roles/x402_psp_mcp/server.py:54-59. Legacy method id `https://www.x402.org/` SAMP/src/roles/credentials_provider_agent/tools.py:374. Network in samples: Base Sepolia USDC (EVM), not Solana.

### 2.8 Risk signals
- `risk_data` map on Payment Mandate (closed and open), collected by TS at mandate creation GEN/payment_mandate.py:46-48; GEN/open_payment_mandate.py:191-193. No schema. Sample passes an opaque fake JWT SAMP/src/roles/shopping_agent/subagents/shopper/tools.py:78-80. Agent-presence signals appended to issuer auth OV:223-226 (non-normative).

### 2.9 Dispute / refund / accountability
- Dispute evidence = Checkout Mandate+Receipt and Payment Mandate+Receipt; who can provide each SPEC:262-290. Dispute verification MUST: re-verify checkout mandate, recompute checkout_jwt hash, receipt `reference` = hash of closed mandate (both), verify payment mandate with checkout_hash SPEC:344-364. Retention/retrieval out of scope SPEC:266-268; future retrieval keyed by `transaction_id` SPEC:286-290. Network adjudicator compares user-signed mandate vs claim FAQ:76-85.
- Refunds: **no refund object, flow or mandate in v0.2.** Only legacy `PaymentItem.refund_period` (days, default 30) LEG/payment_request.py:63 and IntentMandate `requires_refundability` LEG/mandate.py:69-72.
- Double spend: SA MUST NOT present another open mandate before a rejection receipt SPEC:237-240; receipts integrity-protected from the LLM SEC:109-112; CP/MPP MAY reject overlapping mandates SEC:113-114. Agent reduces open mandate scope after success receipt AUTH:498-501. Mandate management + user notifications SHOULD IMPL:129-135.

### 2.10 A2A and MCP bindings
- A2A: no normative binding doc at this commit. Samples declare AgentCard extension `uri: https://github.com/google-agentic-commerce/ap2/v1`, `required: true` SAMP/src/roles/credentials_provider_agent/agent.json:5-10 (also merchant/MPP in code/samples/go/pkg/roles/*/agent.json:11-13); legacy DataPart keys `ap2.mandates.CartMandate|IntentMandate|PaymentMandate` LEG/mandate.py:27-29 and `payment_request.PaymentMethodData` LEG/payment_request.py:31.
- MCP: no normative binding. v0.2 sample uses MCP servers per role: merchant `search_inventory, check_product, assemble_cart, create_checkout, complete_checkout` SAMP/src/roles/merchant_agent_mcp/server.py:478-796; CP `issue_payment_credential, revoke_payment_credential, verify_payment_receipt` SAMP/src/roles/credentials_provider_mcp/server.py:125-276; MPP `initiate_payment` SAMP/src/roles/merchant_payment_processor_mcp/server.py:173-174.
- UCP: Checkout object type mirrors UCP 2026-04-08 TY/message.py:25; UCP extension points RECOMMENDED SPEC:381-387.

### 2.11 Legacy v0.1 objects (LEG, non-normative now)
- IntentMandate LEG/mandate.py:32-76: `user_cart_confirmation_required` bool default True (must be true if not user-signed); `natural_language_description` str REQ; `merchants` list?; `skus` list?; `requires_refundability` bool? (False); `intent_expiry` str REQ ISO 8601.
- CartContents :79-104: `id`, `user_cart_confirmation_required`, `payment_request: PaymentRequest`, `cart_expiry`, `merchant_name` (all REQ). CartMandate :107-136: `contents` REQ, `merchant_authorization` JWT? (iss/sub/aud/iat/exp/jti/cart_hash).
- PaymentMandateContents :139-164: `payment_mandate_id`, `payment_details_id`, `payment_details_total: PaymentItem`, `payment_response: PaymentResponse`, `merchant_agent`, `timestamp` (default now). PaymentMandate :167-203: `payment_mandate_contents`, `user_authorization` (SD-JWT-VC KB over cart+payment hashes)?
- W3C types LEG/payment_request.py: PaymentCurrencyAmount{currency, value **float**} :34-44; PaymentItem{label, amount, pending?, refund_period=30} :47-64; PaymentShippingOption :68; PaymentOptions :89; PaymentMethodData{supported_methods, data} :117; PaymentDetailsModifier :136; PaymentDetailsInit{id, display_items, shipping_options?, modifiers?, total} :160; PaymentRequest{method_data, details, options?, shipping_address?} :184; PaymentResponse{request_id, method_name, details?, shipping_*, payer_*} :204.

### 2.12 Conformance digest (MUST/SHOULD)
MUST: TS non-agentic SPEC:78; validation deterministic SPEC:96; exact vct SPEC:141; merchant-signed checkout JWT SPEC:126; receipts on accept/reject SPEC:130, 159, AUTH:496; non-deterministic checkout signature SPEC:155; open mandates carry `cnf` SPEC:225, SEC:34; present user-signed open + agent-signed closed SPEC:233; no new open presentation without rejection receipt SPEC:237; minimal disclosures SPEC:242, AUTH:486; merchant verifies checkout_hash + constraints SPEC:304-317; CP/network verify payment mandate before credential SPEC:321-333; MPP verifies credential scoped to checkout SPEC:340; dispute steps SPEC:346-361; unknown constraint fails AUTH:465; open mandates key-bindable AUTH:415; provider key inaccessible to agent AUTH:310; closed mandates carry `sd_hash` SEC:32; token released only after final Payment Mandate verified SEC:82; salted digests SEC:141; SD used for privacy SEC:120-122. SHOULD/RECOMMENDED: small `exp` SPEC:227; DC API AUTH:119; rDNS names AUTH:451; mandate management IMPL:131.

## 3. Applicability to our use cases (Zoommer chat agent + control plane, Flitt + Solana devnet)

| AP2 part | Applies? | What we must do to comply exactly | Automatic verification |
|---|---|---|---|
| Roles | yes | Map explicitly: chat LLM = SA; control plane = TS (approval UI) + CP (holds rectoken / session wallet) + mandate verifier; Zoommer mock = Merchant; Flitt / Solana verifier = MPP. Control plane already deterministic (CTL:1-2) — satisfies SPEC:96. | test: no LLM call reachable from control.js imports |
| vct versioning | yes | Emit `mandate.checkout.1`, `mandate.payment.1`, `.open.1` exactly. We have no vct (CT:29-39). | `PaymentMandate.model_validate(json)` (pydantic Literal fails otherwise) |
| Open Payment Mandate (our "IntentMandate") | yes | Our mandate (CTL:32-34) → OpenPaymentMandate: `amount_range{currency:GEL,max:300000}` (per-order), `budget{max:5000.0,currency:GEL}` + `agent_recurrence{MONTHLY}` (approx monthly cap), `allowed_payees` (merchants as Merchant objects), `allowed_payment_instruments` (Flitt card, Solana wallet), `exp` = expires_at as epoch, `cnf.jwk` = agent P-256 key. | dump to JSON → `OpenPaymentMandate.model_validate`; run `check_payment_constraints` (CON:489) on each closed mandate |
| Open Checkout Mandate | partly | `allowed_merchants` maps; categories have NO AP2 constraint → define custom `ge.gaia.checkout.allowed_categories` (SPEC:375-379; AUTH:451). Verifiers that don't know it MUST fail (AUTH:465) → only our own verifier can accept. | `OpenCheckoutMandate.model_validate` rejects unknown constraint types (union) — test that custom one is in a separate extension schema |
| Closed Checkout Mandate (our CartMandate) | yes | Merchant mock must return an ES256-signed `checkout_jwt` of a UCP Checkout; closed mandate = {vct, checkout_jwt, checkout_hash=b64url(sha256(jwt))}. Ours: unsigned `{checkout_id,total,merchant,intent_mandate_hash}`, hex sha256 of JSON.stringify (CTL:74-75) — not AP2. | `CheckoutMandate.model_validate`; recompute hash; verify JWT sig with merchant JWK |
| Closed Payment Mandate | yes | Build per payment: transaction_id = checkout_hash, payee, payment_amount{amount:int tetri,currency:'GEL'}, payment_instrument{id,type:'card'|'solana'}, risk_data. Ours stores GEL floats (`amount_gel`, CTL:71). | `PaymentMandate.model_validate`; assert `transaction_id == CheckoutMandate.checkout_hash` |
| UCP Checkout object | partly | Rename totals `delivery`→`fulfillment` (TY/total.py:17), add required `links` (TY/checkout.py:55), drop non-UCP status `refunded` (CT:19 vs TY/checkout.py:17-28), int minor `price` on Item. | `Checkout.model_validate(checkout)` on every merchant response |
| SD-JWT signing / key binding | yes (HNP), partly (HP) | Trusted Agent Provider model: control plane key signs open mandates after human approves in our UI (AUTH:289-312); agent key signs closed KB-SD-JWT with `sd_hash`. Agent key must not be readable by the LLM. Ours: no signatures at all (CT:36 optional, unused in CTL); audit HMAC is not a mandate signature. | SDK `MandateClient.present` / chain verify (code/sdk/python/ap2/sdk/mandate.py:153) on our tokens |
| HP flow (Flitt hosted page) | yes | Our "pending_human" approval + Flitt page = TS + issuer 3DS. To comply: approval screen must show closed mandate contents and produce user/provider-signed closed mandates before credential use (FLOW:51-62). | e2e test: no Flitt order created without a signed closed PaymentMandate in the audit log |
| HNP flow (saved rectoken, Solana session wallet) | yes | Agent-signed closed mandates validated against open ones before `flitt.recurring` / `sol.transfer` (CTL:97-109). We gate (CTL:46-65) but never produce/verify the mandate chain. | run CON `check_payment_constraints` + `check_checkout_constraints` in a Python sidecar on each request |
| auto-approve threshold → HITL | partly | No AP2 field. Model as: open mandate `amount_range.max = auto_approve`; above it the verifier returns `unresolved_constraint` → fall back to HP (FLOW:11-13). | test: 250 GEL cart yields receipt error `unresolved_constraint` then HP signing |
| Receipts | yes | Emit ES256 CheckoutReceipt (merchant) and PaymentReceipt (control plane as MPP) with `reference` = hash of closed mandate; on blocks return Error receipts with `invalid_mandate`. Ours: plain status objects. | `PaymentReceipt.model_validate`, `CheckoutReceipt.model_validate`; `ReceiptClient.verify_receipt` (code/sdk/python/ap2/sdk/receipt_wrapper.py:18) |
| Double-spend rule | yes | Our idempotency check (CTL:62-63) + reserved budget (CTL:43) covers intent; add: no second closed mandate from same open one until error receipt. | test concurrent requests → one mandate |
| Challenge / 3DS / OTP | yes (Flitt) | Flitt hosted page = trusted surface for 3DS (OV:227-233). For rectoken (MIT) there is no challenge; record that in risk_data. | Flitt status `approved` only after page; audit shows TS step |
| Payment methods: card | yes | instrument `type` e.g. `card` with masked PAN description; never give rectoken to agent (SEC:82; we keep it in `vault`, CTL:145). | grep agent tool outputs for rectoken |
| Push / crypto / x402 | partly | Solana transfer = push payment (SPEC:207-209); x402 has no AP2-compatible spec yet (x402 README:6-9). Define instrument `type:'solana'` and attach mandate hash; AP2 hash is b64url sha256 of checkout_jwt, we put `ap2:`+32 hex of our own cart hash in memo (CTL:108). x402Gate (CTL:181-189) has no mandate per micropayment → fine as `budget` + `agent_recurrence ON_DEMAND`. | on-chain memo == `transaction_id`; validate PaymentInstrument |
| Escrow hold / preauth capture | no (AP2 silent) | Not modelled; keep as our extension (`execution_date` is the only timing field). | — |
| Risk signals | partly | Put our FirewallResult flags (CT:41-45) into `risk_data` (free-form). | schema of our risk_data (own JSON Schema) |
| Prompt-injection filter | partly | AP2 assumes injection unstoppable and bounds damage by constraints (SEC:5-8, 88-98); our regex (CTL:40) is extra, not compliance. Re-pricing vs catalog (CTL:61) ≈ merchant-signed checkout integrity. | red-team test set |
| Dispute evidence | yes | Store compact SD-JWTs + receipts keyed by transaction_id (IMPL:108-113); our hash-chained audit (CTL:15-30) is complementary but not AP2 evidence. | dispute script implementing SPEC:346-361 |
| Refund | no (AP2 silent) | Keep our refund flows (CTL:146-164); note AP2 has no refund mandate. | — |
| A2A binding | no | Agent and control plane are one app, no A2A. If exposed: AgentCard ext uri `https://github.com/google-agentic-commerce/ap2/v1`. | — |
| MCP binding | partly | We expose MCP tools; AP2 has only sample tools (merchant/CP/MPP) — mirror names if wanted. | — |
| Legacy IntentMandate/CartMandate | no (superseded) | Stop calling ours "IntentMandate/CartMandate" (CT:28-39, CTL:31, 73) — v0.2 terms are open/closed Checkout/Payment Mandate. | — |
| Privacy / SD | partly | Selective disclosure of categories/merchants to the merchant MUST be used for open constraints (SEC:120-122). Single-merchant demo leaks little. | SD-JWT disclosures count test |

### Where we diverge from real AP2 (summary)
1. No SD-JWT, no signatures, no `cnf`, no agent key; mandate is a mutable in-memory object (CTL:32-39), hash = hex sha256 of JSON.stringify (non-canonical, CTL:5,35) vs b64url sha256 over compact JWT.
2. Merchant checkout not signed; we re-price from catalog instead (CTL:61).
3. No receipts; no error codes (`invalid_mandate` etc.); block reasons are free text.
4. Amounts in GEL floats in control plane (CTL:47, 71) vs int minor units (TY/amount.py:15). CT says minor units (CT:2), CTL uses `/100`.
5. Terms are v0.1 (IntentMandate/CartMandate) while v0.2 has none of them.
6. Rail ids differ internally: CT `ge.flitt.handler|org.solana.transfer_handler` (CT:47) vs CTL `'flitt'|'solana'` (CTL:34, 51).
7. `setMandate` replaces id but keeps old signature-less state; spend counter not tied to a specific open mandate (AP2 budget is per open mandate, PM:204-208).
8. Monthly cap with calendar reset ≠ AP2 `budget` (lifetime of open mandate) + `agent_recurrence` (occurrence spacing).

## 4. Gaps: our needs AP2 has no answer for
- Category allow-list (only SKU-level `line_items` and merchants) — needs custom constraint.
- Auto-approve threshold / tiered HITL inside one mandate — only via `unresolved_constraint` fallback.
- Calendar-period spend cap (monthly reset) — budget is lifetime; recurrence limits frequency not spend per period.
- Preauth hold / capture / release, escrow, partial capture.
- Refunds/reversals and their authorization (who may refund, to which instrument).
- Kill switch / revocation of a delegated mandate (only "management" SHOULD, IMPL:129-139; CP sample has `revoke_payment_credential` for tokens, not mandates).
- FX / locked rate (CT:34) and conditional triggers ("price drops below") — no constraint.
- Solana/SPL specifics, memo binding, session wallet funding; x402 AP2 extension unpublished.
- Prompt-injection detection in merchant text (explicitly out: bounded by constraints).
- Audit log format / retention (out of scope SPEC:266-268).
- Merchant-side extras (stock hold, confirm-payment) — commerce protocol, not AP2.
- Georgian rails (Flitt, BOG/TBC open banking) — would need instrument types; PISP type fits PSD2-style open banking only.

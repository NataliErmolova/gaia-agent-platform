# GAIA National AI Hackathon 2026 — Agentic Payments & AI E-Commerce

Event: 5–6 Dec 2026, University of Georgia (GAIA + TBC). Task: `task.pdf`.
**Our focus (decided 2026-12-02): installments (განვადება) — a standardized, agent-ready installment flow.**

## Task essentials (from task.pdf)
- Tracks: 01 mandates & human control · 02 agent security/firewall · 03 agent-ready Georgian merchant (UCP/MCP)
  · 04 Georgian shopping agent · 05 post-purchase refunds & disputes.
- Must: LLM tool calling, agentic workflows, MCP, ≥1 commerce standard (AP2 / UCP / ACP imitation), sandbox payments only.
- Not allowed: ready-made agentic-commerce platforms, scripted chatbots, real money/cards/prod keys, pre-built projects.
- "A chatbot that picks a product and sends a payment link is not enough."
- Judging: (1) real business problem + Georgian context + innovation, (2) design & technical quality, (3) security & stability.
- Principles: agent / shop / payment / control are separate; control works independently of the agent; README has
  architecture + trade-offs + error scenarios + scaling; HITL at the right moment; injection blocked; audit log;
  declined payments, callbacks, refunds handled; real vs mock clearly marked.
- Submission: 2-min video + public GitHub repo (README: tech/models/protocols, design, setup & run, how AI solves it,
  real vs mock). Top 10 (+2) → final: 10 min incl. Q&A, live demo showing full flow, payment verification, ≥1 failure case.

## TBC Online Installment API (grounding index: `~/.claude/skills/grounding/sources/tbc`, mirrored 2026-11-18)
- Test base `https://test-api.tbcbank.ge`, prod `https://api.tbcbank.ge`. OAuth client_credentials, scope `online_installments`.
- `POST /v1/online-installments/applications` {merchantKey, campaignId, invoiceId, priceTotal, products[name,price,quantity]}
  → `sessionId` + `Location` redirect for the customer. `/applications/qr` → QR instead.
- `GET …/{sessionId}/status`; `GET …/merchant/applications/status-changes` + `POST …/status-changes-sync` (ack).
- `POST …/{sessionId}/confirm` (merchant: goods available, disburse) · `POST …/{sessionId}/cancel`.
- **No callback/webhook for installments — polling only.** **No term/monthly/down-payment in the request** — customer
  picks terms on TBC's page. **No refund after disbursement** in the docs — only cancel before.
- Statuses: 0 wait client auth · 1 in review · 2 approved by bank (client not yet accepted) · 3 expired (24h to reach 2/11;
  30 days after) · 4 cancelled by client · 5 client accepted, waiting merchant confirm · 6 declined · 7 cancelled by merchant
  · 8 disbursed · 9 pending disbursement · 10 merchant didn't confirm same day → client re-signs · 11 waiting income docs
  · 12 income docs under review · 13 income docs declined.

### Sandbox — verified working 2026-12-02
- TBC's public Postman collection (`tbc-sandbox/`, from https://myapps.tbcbank.ge/files/OnlineInstallments_SampleRequests.zip)
  ships test app-key/secret, merchantKey and campaignId 204.
- Real call: token OK; create application → `201`, sessionId `bc998226-970c-436d-b7d5-cacc5a53d73d`,
  Location `https://dev.tbcganvadeba.ge/auth?sessionId=…`.
- **The customer test page `dev.tbcganvadeba.ge` returns CloudFront 403** from nairos-devbox (Azure) and from the Mac
  (Georgian IP, real Chrome); prod `tbcganvadeba.ge` loads. Likely allowlisted — ask TBC mentors at the event or
  tbcganvadeba@tbcbank.com.ge. Until then the customer side must be mocked; API side is real.

## Real customer journey (Gaioz, Metromart, vacuum 949.95₾, 2026-12-02/03 — screenshots in `screens/`)
| Screen | What it is | Status |
|---|---|---|
| 02.png დეტალები — shop logo, product, price, delivery 0₾, trash / გაგრძელება | merchant cart mirrored by TBC | 0 |
| 01.png "გთხოვთ დაგველოდოთ" (3-step stepper: details/offer/activation) | auto scoring | 1 |
| stepper becomes 4 steps (+შემოსავალი) | scoring wants income | 1→11 |
| SMS: "შენ დაგიმტკიცდა განვადება 949.95 GEL … გამოაგზავნე შემოსავლის დამადასტურებელი" + link to /auth | conditional approval; re-auth via link (personal number failed first on phone) | 11 |
| 04.png შემოსავლის ტიპი — salary 700₾, add other income | declare income | 11 |
| 05.png stepper 5 steps (+დოკუმენტები): upload "ცნობა ხელფასის შესახებ" PNG/PDF/JPG | document upload | 11 |
| 06.png "დოკუმენტები ატვირთულია" ~60 min, SMS when done, "მაღაზიაში დაბრუნება" | manual bank review (docs say ~30 min) | 12 |
| 03/07/08.png tbcganvadeba.ge/my-space "ჩემი განაცხადები" — card, 5-dot stepper (last = ხელშეკრულება), "დარჩენილია 10 დღე" | customer dashboard, 10-day lifetime | 12 |
| TODO: შეთავაზება (offer: months/monthly) and ხელშეკრულება/გააქტიურება (sign) | not seen yet | 2 → 5 → (merchant confirm) 9 → 8 |

## Insights for the design
1. Installment = long-running, async, multi-device application (web, SMS, phone, human review, 10-day life), not a
   one-shot checkout. AP2/ACP assume synchronous checkout → an installment extension needs an application object with events.
2. Steps change at runtime (3 → 4 → 5) by risk profile; the agent must react to "needs income / needs document / offer ready".
3. Clean split: agent can pick shop/product, create application, poll/track, explain, compare offers, merchant-side confirm;
   only the human does identity/OTP, income declaration, document upload, contract signing → the HITL/mandate story.
4. The SMS says "approved" while it's conditional — an agent explaining the real state adds value.
5. Mandates like "max 150₾/month, ≤12 months" can't be enforced in TBC's request (no term fields) — only checked after.
   A standard **offer object** (amount, months, monthly, down payment, effective rate) across lenders enables comparison.

## Bank of Georgia installments (grounding source `bog`: `~/.claude/skills/grounding/sources/bog`, fetched 2026-12-02)
- Docs publish llms.txt + `.md` exports (`https://api.bog.ge/docs/en/llms.txt`). 60 pages mirrored, 30 core noted (331 verified facts).
- **Old Online Installment API (`installment.bog.ge/v1`) is marked ⚠️ Deprecated** ("Ipay integration is no longer available…
  use the Payment Manager"). Still useful rules (`installment/regulation.md`): 45–15,000 GEL, 3–48 months, Georgian
  citizen 18+, Credit Info + Revenue Service checks with customer consent, no loans 00:00–05:00; NBG income-factor rule
  can re-calculate term or ask for a down payment. Old calculator returned `{month, amount(monthly), discount_code ZERO|STANDARD}`.
- **Current: Payment Manager.** Calculator modal on the merchant page (`BOG.Calculator.open({amount, bnpl})`, SDK
  `webstatic.bog.ge/bog-sdk/bog-sdk.js?version=2&client_id=…`): customer picks `month`, monthly `amount`, `discount_code`
  before the order; conditions are per-merchant (incl. 0%). Order request: `payment_method: ["bog_loan"]` or `["bnpl"]`
  + `config.loan {type: discount_code, month}`. Push callback to `callback_url`; statuses created / processing /
  completed / rejected / refund_requested / refunded / refunded_partially; `reject_reason` (e.g. expiration). Refund endpoint.
- Sandbox exists (`oauth2-sandbox.bog.ge`) but needs your own sandbox credentials; docs don't say it supports `bog_loan`
  (test cards are card-only, and the mirrored test-card table is empty) — UNVERIFIED.
- Doc quirks recorded in notes: auth Basic vs Bearer mixed on refund/details pages; `expires_in` example looks like a timestamp.

### TBC vs BoG — the case for a standard
| | TBC | BoG (current) |
|---|---|---|
| Who picks months | customer on TBC's page, after approval | customer on merchant page, before the order (calculator) |
| Terms in API request | none | `config.loan.month` + `type` |
| Status updates | polling only, statuses 0–13 | push callback + details |
| Merchant confirm step | yes (status 5 → confirm) | not in this flow |
| Refund | cancel before disbursement only | refund endpoint |
| Sandbox | public test creds work; customer page 403 | own sandbox creds needed; loan support unverified |

Terms-first (BoG) lets an agent enforce a mandate before ordering; terms-last (TBC) only allows checking after.
A common **installment offer + application object** over both is the missing standard.

## Terabank (checked 2026-12-03)
- **No public merchant installment API found.** Searched: terabank.ge (no llms.txt/sitemap), a web search, and the
  developer portal. The retail page `terabank.ge/ka/retail/loans` lists "ონლაინ განვადება — განვადება სასურველ ნივთზე
  სახლიდან გაუსვლელად ტერაბანკის პარტნიორ მაღაზიებში" (partner shops only); the product page body is JS-rendered.
  Integration docs are likely given privately to partner merchants — ask Terabank's business/partner team.
- **Developer portal `portal-ob.terabank.ge` = PSD2 open banking** (built by Alta Software), Berlin Group NextGenPSD2
  v1.3.x, OpenAPI at `https://portal-ob.terabank.ge/swagger/swagger.yaml` (v0.8, sandbox `psd2-sandbox1.altasoft.ge`).
  Tags: Accounts, CardAccounts, Consents, SinglePayments, PeriodicPayments, BulkPayments. Specific implementation:
  Redirect OAuth2 SCA only; consent max 4/day, SCA validity 90 days, consent timeout 3 days; **QWAC eIDAS certificate
  required even for the sandbox** (portal offers "Generate PSD2 Test Certificates"). Not an installment API, but
  relevant as "agent pays from the customer's account" (PIS) and income evidence (AIS) — UNVERIFIED for usability.
- **Customer journey (Gaioz, 2026-12-03), screenshots `screens/terabank-*.png`:**
  1. Terabank page "პირადი მონაცემები": personal number + phone → SMS confirmation code.
  2. "განვადების მოთხოვნა — აირჩიეთ მოთხოვნის მეთოდი": only **biometric** (lit room, ID card or passport) → QR to
     continue the liveness/ID check on the phone.
  - Differs from TBC (TBC ID login, income + salary document) and BoG (terms picked on merchant page first):
    Terabank starts with **remote biometric KYC**, so it works for non-customers.

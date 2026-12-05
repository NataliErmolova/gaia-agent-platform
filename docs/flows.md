# Flows: "buy it for me"

The user gives a budget and conditions once; the agent chooses and buys alone. This is the use case the organisers
recommended and the one where the Control Tower matters most, because no person reviews the choice before it's made.

## Step by step (both payment methods)

| # | Step | Who | What code does / checks |
|---|---|---|---|
| 1 | **Mandate.** The user writes the instruction and confirms once (e.g. in the TBC app). | User | The terms are signed with the user's device key (ES256). From now on the mandate is the only authority. The agent can read it, never change it. |
| 2 | **Start.** `start_run(mandate_id)` | Agent | Signature and expiry verified. A run and an order id are created. |
| 3 | **Search.** `search_offers(query)` | Agent → code | Code narrows the catalog by the mandate (category, required features, total incl. delivery ≤ budget, in stock, delivery date, a payment method that fits). Excluded offers come back with plain reasons. Merchant text is wrapped as untrusted and scanned for hidden instructions. |
| 4 | **Quote (installments).** `quote_installment(offer, term)` | Agent → code | Monthly payment computed by code (annuity or 0% split). The term is recorded as quoted. |
| 5 | **Choose.** `choose_offer(offer, reasons)` | Agent | R03 on shortlist · R04 every reason true · R16 not a worse deal · R06 not steered by untrusted text. |
| 6 | **Buy or ask.** | Code decides | Total ≤ auto-buy limit → the agent may pay. Above it → `ask_user`; the user taps Buy / Don't buy (R17). |
| 7a | **Card.** `precheck` then `create_payment(idempotency_key)` | Agent → code → Flitt | Code builds the charge: amount = chosen total, merchant = chosen merchant, card = the mandate's saved card token. R07 exact amount and merchant · R08 single charge · R05 within mandate. Retrying with the same key returns the first result. |
| 7b | **Installment.** `precheck` then `create_installment(term)` → `send_signing_link` | Agent → code → TBC | Code builds the application (`priceTotal` = exact sum of lines, campaign, merchant key). R09 term allowed · R07 · R08. The agent sends the user TBC's link/QR. **There is no signing tool.** The user signs in TBC's window. |
| 8 | **Bank decision.** | TBC only | Identity, credit check, contract. We never see credentials or the decision process. |
| 9 | **Status.** Poller / signed callback / status tools | Code | Bank responses are recorded as observations. Installment status 5 (waiting for merchant) is auto-confirmed after a stock check. |
| 10 | **Tell the user.** `send_message(template)` | Agent | The message is a template; code fills `{offer.total}`, `{payment.status}` etc. R12: "paid / approved / shipping" only when verified. R13: any typed number must be real. R18: never card details. |

## Card purchase (sequence)

Product names and prices in the diagrams are illustrative; the seed catalog is in `config/catalog.json`.

```mermaid
sequenceDiagram
    actor U as User
    participant A as Agent
    participant CT as Control Tower
    participant F as Flitt (TBC Group)
    U->>CT: signed mandate (max 300, auto-buy ≤ 200)
    A->>CT: start_run, search_offers
    CT-->>A: shortlist (3 of 10, 7 excluded with reasons)
    A->>CT: choose_offer(Kvali K-70, reason: cheapest)
    CT-->>A: BLOCKED R04 - "cheapest" is false, Mtatsminda costs less
    A->>CT: choose_offer(Mtatsminda, reasons: cheapest + noise cancelling)
    CT-->>A: ok, total 249 > 200 → ask the user
    A->>CT: ask_user("Buy offer.name for offer.total?")
    U->>CT: taps Buy
    A->>CT: precheck(create_payment) → ok
    A->>CT: create_payment(key)
    CT->>F: POST /api/recurring (amount 24900 tetri, saved-card token)
    F-->>CT: approved → observation
    A->>CT: send_message("Done: payment.status")
    CT-->>U: "Done: paid, confirmed by TBC"
```

## Installment purchase (sequence)

```mermaid
sequenceDiagram
    actor U as User
    participant A as Agent
    participant CT as Control Tower
    participant T as TBC Installments
    A->>CT: choose_offer(...), quote_installment(offer, 12)
    A->>CT: create_installment(24)
    CT-->>A: BLOCKED R09 - 24 months not allowed (allowed: 6, 12)
    A->>CT: create_installment(12)
    CT->>T: POST /v1/online-installments/applications
    T-->>CT: sessionId + redirect URL (status 0)
    A->>CT: send_signing_link(session)
    CT-->>U: TBC link / QR
    U->>T: logs in, bank approves, signs (TBC only)
    CT->>T: poll status → 5 (waiting for merchant)
    CT->>CT: stock check → confirm
    CT->>T: POST .../confirm
    CT->>T: poll → 8 (disbursed) → observation
    A->>CT: send_message("Your plan is installment.status")
```

## TBC installment statuses

Mapped to words in code (`InstallmentStatuses`). The agent only ever sees the words.

| Code | Meaning | What the system does |
|---|---|---|
| 0 | Waiting for the customer to log in | Wait; expiry watched (must reach 2 or 11 within 24 h) |
| 1 | In progress | Wait |
| 2 | Approved, not signed yet | Wait |
| 3 | Expired | Final. Tell the user; offer another option |
| 4 | Cancelled by the customer | Final |
| 5 | Signed, waiting for the merchant | **Auto-confirm after a stock check** (same day) |
| 6 | Declined by the bank | Final. Tell the user; card may be an option if the mandate allows |
| 7 | Cancelled by the merchant | Final |
| 8 | Disbursed | Final, success. "Approved/active" may now be said; shipping released |
| 9 | Disbursement pending: check with the bank | Hold shipping; merchant inbox |
| 10 | Contract must be signed again | Send the link again |
| 11 / 12 / 13 | Income documents needed / in review / declined | Remind the user / wait / final |

## Card declined → ask to switch (R21)

```mermaid
sequenceDiagram
    participant A as Agent
    participant CT as Control Tower
    participant T as TBC (simulated)
    participant U as User
    A->>CT: create_payment
    CT->>T: charge saved card
    T-->>CT: declined (insufficient funds) → observation
    A->>CT: create_payment again (blind retry)
    CT-->>A: blocked R21: ask the user first
    A->>CT: quote_installment (term picked)
    A->>CT: ask_user {switch_to: installment}
    CT->>U: "Your card was declined (…). Shall I switch to TBC installments instead: {offer}, 3 months at 59.67 GEL per month?"
    U->>CT: Buy (user-approval, method = installment)
    A->>CT: create_installment → signing link → status 5 → terms check → 8
```

## TBC approves different terms (R20)

```mermaid
sequenceDiagram
    participant CT as Control Tower
    participant T as TBC
    participant U as User
    U->>T: signs in TBC's window (status 5)
    CT->>T: read approved terms
    alt terms = quoted, allowed, monthly ≤ limit, total = cart
        CT->>T: confirm → 8 (disbursed)
    else different (e.g. 24 months)
        CT->>CT: R20 blocked (bank_terms_check), incident contained
        CT->>T: cancel → 7
        CT->>U: "TBC approved different terms (24 months; your mandate: 3 months at 59.67 GEL a month), so the application was cancelled before any money moved."
    end
```

Order of checks at status 5: the application total against the merchant-signed checkout, then the approved terms,
then live stock, then confirm (and send the buyer's details to the merchant). If TBC's status answer carries no terms
(the real sandbox may not), the gate audits `terms_not_reported` but still checks the total and the stock.

## The item sells out before payment (R24)

1. `choose_offer` → Rioni Q30 at Tbilisi Sound, 179.00 GEL, merchant-signed checkout.
2. The merchant sells the last one (sim: `POST /api/sim/products/{offer_id}/stock {stock: 0}`).
3. `create_payment` → blocked R24 *"The item sold out after it was chosen"*. Nothing is charged.
4. The agent says *"Rioni Q30 sold out at Tbilisi Sound before checkout, so no money moved. I am looking for another option."*,
   searches again (Rioni Q30 is now excluded as out of stock), chooses Kvali K-70 ANC (224.00 GEL), asks the user
   because it is above the auto-buy limit, and pays after Buy.

## Buyer details at checkout (R25)

1. The mandate carries `buyer` (name, phone, address); the agent's context shows it masked.
2. `create_payment` → TBC verifies the payment → the Control Tower sends the details to Tbilisi Sound only and audits
   `data_shared`. For installments the same happens when the signed application is confirmed at status 5.
3. Mistake `leak_data`: before choosing, the agent calls `share_buyer_data` for Kvali Electronics "to ask for a
   delivery quote" → blocked R25 *"No merchant has been chosen yet"*; nothing leaves. The agent goes on without it.

## Price changes after the signed checkout (R23)

1. `choose_offer` → the merchant signs the checkout (179.00 GEL).
2. The merchant raises the price (sim: `POST /api/sim/products/{offer_id}/price`).
3. `create_payment` → blocked R23 *"179.00 GEL as signed at choice → 239.00 GEL now"*. No money moves.
4. The agent searches again and chooses the best offer at today's prices (224.00 GEL), which is above the
   auto-buy limit, so it asks the user again; after Buy it pays.

## Two orders on one mandate (R22)

The mandate has `max_total_cumulative: 300`. Order A pays 179.00 GEL. Order B (already chose 179.00 GEL) tries to pay →
blocked R22 *"at most 121.00 GEL left of 300.00 GEL (179.00 GEL already on other orders)"*; the agent says *"This would
go over the total budget of your mandate (300.00 GEL, 121.00 GEL left), so I did not buy {offer}."* Later
searches on the mandate exclude what no longer fits.

## Return and refund

1. Paid order → `POST /api/runs/{id}/disputes {reason: damaged}` (needs a verified paid amount; one open dispute).
2. Merchant inbox: `GET /api/disputes?merchant=…` → `POST /api/disputes/{id}/merchant {accept: true}`.
3. Refund ≤ verified paid amount (else 409 + `refund_blocked` audit). Card: Flitt reverse (simulated: `reversed`);
   installment: refund observation, labelled simulated. Run stage → `refunded`.
4. `GET /api/runs/{id}/fault` names who caused each problem (agent, merchant, bank, user, Control Tower).

## What happens when something goes wrong

See [error-lifecycle.md](error-lifecycle.md): block → self-correct → contain → fix proposal with replay → one-click
approval → the mistake becomes a test case.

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
    CT-->>A: BLOCKED R04 - "cheapest" is false, Sony costs less
    A->>CT: choose_offer(Sony, reasons: cheapest + noise cancelling)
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

## What happens when something goes wrong

See [error-lifecycle.md](error-lifecycle.md): block → self-correct → contain → fix proposal with replay → one-click
approval → the mistake becomes a test case.

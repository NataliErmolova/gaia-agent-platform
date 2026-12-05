# TBC integration

What we use from TBC, what works in a sandbox today, what is simulated, and what credentials each part needs.
Researched and partly verified on 5 December 2026.

## Summary

| TBC product | Used for | Sandbox | Status in this repo |
|---|---|---|---|
| **TBC Online Installments** | Installment applications | **Real test host**, verified (token 200, create 201) | Live client + simulator |
| **Flitt** (TBC Group payment gateway) | Card payments, saved-card charges, refunds | **Real test mode** (test merchant) | Live client + simulator |
| **TBC BIS** (business banking API) | Reconciliation, payouts | Bank-mocked test scenarios | Roadmap |
| **TBC E-Commerce (TPay)** card checkout | — | No sandbox (real money, 100 GEL limit) | Not used |
| **TBC Open Banking** | — | Needs a bank-issued certificate, company ID, fixed IP | Roadmap |

Each connector has a simulated twin with the same interface (`IPaymentGateway`, `IInstallmentGateway`). Mode is set
per gateway by configuration; the default is simulated so the system runs without any credentials.

## TBC Online Installments

Base: `https://test-api.tbcbank.ge` (test). Paths under `/v1/online-installments`.

| Call | Request | Notes |
|---|---|---|
| Token | `POST /oauth/token`, Basic `apikey:secret`, `grant_type=client_credentials`, `scope=online_installments` | Valid ~30 days; cached by the client |
| Create application | `POST /applications` `{merchantKey, priceTotal, products[{name, price, quantity}], campaignId, invoiceId}` | 201 + `sessionId` + `Location` header (customer redirect). **`priceTotal` must equal the sum of price × quantity exactly**, otherwise 400. The Control Tower builds it from the chosen offer. |
| QR variant | `POST /applications/qr` | Returns `sessionId` + `qrCode` |
| Status | `GET /applications/{sessionId}/status` **with a JSON body** `{merchantKey}` | Unusual: a GET with a body. Browser `fetch` refuses it; .NET `HttpRequestMessage` allows it. |
| Confirm / cancel | `POST /applications/{sessionId}/confirm` or `/cancel` `{merchantKey}` | Confirm is needed at status 5, the same day |
| Status changes feed | `GET /merchant/applications/status-changes` `{merchantKey, take}` then `POST .../status-changes-sync` `{merchantKey, synchronizationRequestId}` | **No callbacks exist: poll.** The poller uses this feed in live mode. Its response field names aren't in TBC's public docs, so the client reads it defensively; unverified against the live sandbox. |

Statuses 0–13 and what the system does with each: see [flows.md](flows.md#tbc-installment-statuses).

**Terms last (R20).** Before confirming at status 5 the Control Tower reads the terms TBC approved from the status
answer (`term`, `termMonths`, `duration`, `monthlyPayment`, `priceTotal`, read defensively because the public docs
don't name them) and compares them with the quote and the mandate. A mismatch is cancelled (`/cancel`) instead of
confirmed, so no money moves. If the answer has no terms, the gate audits `terms_not_reported` and confirms as before.
The term the agent quoted is sent to the simulator only (TBC's create call has no term field; the customer picks it in
TBC's window), which is exactly why the check is needed.

**Refunds.** Card refunds go through Flitt `reverse` (simulated in the demo, status `reversed`). Installment refunds are
recorded as a simulated refund observation; in production they would be a return package for TBC.
Expiry: an application must reach status 2 or 11 within 24 hours and a final status within 30 days.

**Credentials:** your own app at `myapps.tbcbank.ge` → New App → Online Installments (key + secret), a merchant key and
a campaign id. TBC's public Postman environment contains shared sample values that worked on 5 Dec 2026; they can be
revoked at any time, so they are not committed here. Put them in `.env` (see `.env.example`).

**Blocker:** there is no public test customer login, so the sandbox can't move an application past status 0 by
itself. Either TBC (tbcganvadeba@tbcbank.com.ge or the hackathon mentors) provides a test customer, or the demo
simulates statuses 2 → 5 → 8 and labels them as simulated. The simulator exposes
`POST /api/sim/installments/{session}/advance`.

## Flitt (card payments)

Host: `https://pay.flitt.com`. Test merchant: `merchant_id 1549901`, secret `test` (public test values from Flitt's docs).
Full docs: `https://docs.flitt.com/llms-full.txt`.

| Call | Endpoint | Notes |
|---|---|---|
| Saved-card charge (no customer present) | `POST /api/recurring` | Host-to-host, no 3-D Secure. Needs a `rectoken` from an earlier purchase made with `required_rectoken=Y`. Works out of the box for the test merchant; production needs Flitt to enable it. |
| Hosted checkout | `POST /api/checkout/url` | For a customer-present first purchase |
| Order status | `POST /api/status/order_id` | |
| Refund | `POST /api/reverse/order_id` | Full or partial; `reverse_id` makes partial refunds idempotent. Reportedly refused for installment orders (unverified) |
| Callbacks | `server_callback_url` | JSON POST; must answer 200; retries at 2 s, 60 s, 5 min, 10 min, 1 h, 24 h; from 54.154.216.60 and 3.75.125.89 |

Amounts are in **tetri** (249.00 GEL → `24900`); conversion happens only inside the connector.

**Signature:** `sha1` (lowercase hex) of `secret|v1|v2|...` where the values are all non-empty request parameters
sorted alphabetically by key, excluding `signature` and `response_signature_string`. Flitt's docs give this example
string (the hash printed next to it in the docs is a placeholder repeated on many pages, so the unit test uses the real
SHA-1 of the string):

```
test|1000|GEL|1549901|Test payment|TestOrder2|http://myshop/callback/
→ cd0edb710cbbdb6c2a4d965cdb91fdfabc343215
```

Incoming callbacks are verified the same way, and their `amount` and `currency` must match the charge the Control Tower made for that order, before they become observations. A tunnel (cloudflared or ngrok) is
needed for Flitt to reach a local machine.

## TBC BIS (roadmap)

`myapps.tbcbank.ge` → app → enable "BIS - Accounts - Test" and "BIS - Transfers - Test"; scopes `bab_accounts`,
`bab_transfers`; token valid 1 hour. Only TBC's published test scenarios respond (e.g. accounts
`GE29TB7777777777777777`, `GE29TB9999999999999999`). Planned use: match TBC payouts to orders; prepare supplier
payouts that stop for a person to sign in TBC's business internet bank, a human-approval step TBC itself enforces.

## Standards

| Standard | Version | How we use it |
|---|---|---|
| UCP | 2026-08-25 | Catalog shape; `/.well-known/ucp` profile; custom payment handler names like `ge.<team>.tbc_installment` must be published on **a domain we own** (no redirects, not github.io) |
| AP2 | v0.2 | Mandate model (intent mandate → cart mandate). The hackathon build signs mandates with ES256; full SD-JWT mandates are on the roadmap |
| MCP | 2026-07-28 | Agent ↔ Control Tower tools (official C# SDK on the server, official Python SDK in the agent) |

## Credentials checklist

| Need | From | For | Required for the demo? |
|---|---|---|---|
| TBC installments app key + secret, merchant key, campaign id | myapps.tbcbank.ge / TBC | Live installment applications | No (simulator), but recommended |
| A test customer for installments | TBC mentors | Moving past status 0 for real | No (simulated, labelled) |
| Flitt test merchant | Public in Flitt's docs | Live card charges in test mode | No (simulator) |
| Public URL / tunnel | cloudflared / ngrok | Flitt callbacks | Only with live Flitt |
| A domain we own | Any registrar | UCP payment handler schemas | For the UCP part |
| LLM API key | Decided later | The agent with a real model | No (scripted provider) |
| TBC BIS app | myapps.tbcbank.ge | Reconciliation | Roadmap |

## Open questions for the organisers

- Does Flitt count as a TBC sandbox for judging?
- Can TBC provide a test customer for the installment sandbox?
- May we use github.com/TBCBank/ai skills?

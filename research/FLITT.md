# Flitt (TBC Group) card payments: grounded facts for the GAIA hackathon agent

Fetched 2026-12-05. Sources: official docs at https://docs.flitt.com (Markdown copies at `<page>/index.md`, list in https://docs.flitt.com/llms.txt) and official GitHub org https://github.com/flittpayments. Nothing was registered and no request was sent to any payment API. Anything not quoted from those sources is marked **INFERRED** or **UNVERIFIED**.

## 1. Test merchant, test cards

**A shared public test merchant exists, so you do not need to register to start.** (https://docs.flitt.com/api/testing/)
> "merchant_id (for purchases and payouts) | 1549901" / "test secret key for purchases | test"

> "You can use the Flitt API in test mode without any functionality restrictions. Depending on merchant test or live status you use, all requests are executed in corresponding test or live mode." (https://docs.flitt.com/api/introduction/)

**Self-registration: UNVERIFIED.** The docs only mention the Merchant Portal (https://portal.flitt.com) as the place for the secret key: "check that you used the correct payment secret key from the Technical Settings menu in the Merchant Portal" (https://docs.flitt.com/api/building-signature/). No page describes signup steps. A merchant you register yourself is needed only for your own portal, design, or callback IP settings. For a hackathon demo, 1549901 / `test` should be enough. **INFERRED** risk: the shared merchant is used by everyone, so `order_id` values must be globally unique (error 1013 "Duplicate order").

**Test cards** (https://docs.flitt.com/api/testing/, "Expiry date any, CVV2 any"):

| Card | 3DS | Result |
|---|---|---|
| `4444555511116666` Visa | no | approve |
| `4444111155556666` Visa | no | decline |
| `4444555566661111` Visa | yes | approve |
| `4444111166665555` Visa | yes | decline |
| `4444555566669999` Visa | yes, frictionless | approve |
| `4444666655559999` Visa | yes, challenge | approve |
| `4444999966665555` Visa | yes, frictionless | decline |
| `4444666699995555` Visa | yes, challenge | decline |
| `5555666644441111` MC | yes | approve |
| `2222555566663333` MC | yes | decline |

Use the cards without 3DS (`…6666` approve, `…5556666` decline) for a quick demo.

## 2. API basics

- **Base URL:** `https://pay.flitt.com/api/...`. Endpoints listed in the docs: `POST /api/checkout/url`, `/api/checkout/token`, `/api/checkout/redirect`, `/api/recurring`, `/api/status/order_id`, `/api/reverse/order_id`, `/api/capture/order_id`, `/api/3dsecure_step1|2` (Direct/PCI only). The path really is the literal `order_id` (example: `curl -L 'https://pay.flitt.com/api/status/order_id'`). The real order id goes in the body.
- **Format:** "API is organized around FORM-encoded request <-> response or JSON-encoded request <-> response bodies" (introduction). JSON is wrapped: "Any request to API must contain root element `request`" / "Every response will contain root element `response`" (https://docs.flitt.com/api/request/).
- **`response_status` is not the payment result:** "Parameter `response_status` contains status only for HTTP request, but not for payment… Order status will be returned in `order_status` parameter." (same page). Statuses seen in the docs: `approved`, `declined`, `reversed`, `expired` (callbacks page, `server_callback_aliases` table). `created` and `processing` are **INFERRED**: the status list on the parameters page did not survive Markdown export.
- **Signature** (https://docs.flitt.com/api/building-signature/):
  > "`sha1` is applied to the string, which contains merchant payment secret key and all request or response parameters, concatenated in alphabetic order and separated by `|` symbol."

  > "If parameter is absent or is empty then there is no need to add `|` symbol."

  Example string: `test|1000|GEL|1549901|Test payment|TestOrder2|http://myshop/callback/`. These are the values ordered by **key name** (amount, currency, merchant_id, order_desc, order_id, server_callback_url), with the secret first. The hash must be lowercase hex, and `signature` and `response_signature_string` are excluded. In test mode, responses include `response_signature_string` as a debugging hint.
- **Currency:** GEL, USD and EUR for Georgia (https://docs.flitt.com/api/currencies/).
- **Amount units:** "Order amount without separator. 1020 (GEL) means 10 lari and 20 tetri" (https://docs.flitt.com/api/order-parameters-recurring/). Tetri is correct.
- **Error codes** (https://docs.flitt.com/api/response-codes/): 1013 Duplicate order, 1014 Invalid signature, 1016 Merchant not found, 1018 Order not found, 1004 Do not honor, and others. An error response looks like `{"response":{"error_code":1014,"error_message":"Invalid signature","response_status":"failure"}}`.

## 3. Flows

- **Hosted checkout (redirect link):** `POST /api/checkout/url` returns `checkout_url` (`https://pay.flitt.com/merchants/<hash>/default/index.html?token=…`) and `payment_id` (https://docs.flitt.com/getting-started/get-started/). Order lifetime defaults to 36000 s ("Default value: 36000", order-parameters).
- **Embedded:** `POST /api/checkout/token` returns `token`, which you pass to `checkout.js` (`https://pay.flitt.com/latest/checkout-vue/checkout.js`) or to `@flittpayments/js-sdk` (getting-started/embedded).
- **Host-to-host with raw card data (Direct):** "Direct integration will require from merchant the PCIDSS SAQ D compliance" (https://docs.flitt.com/getting-started/direct/). Do not use this.
- **Tokenization / saved card** (https://docs.flitt.com/getting-started/recurring/):
  > "To obtain `rectoken`, the parameter `required_rectoken=Y` must be sent during create order request."

  The token comes either from a verification with "a small amount value (for example amount = 100)… held on the card, and will be reversed" or from the first real purchase. The `rectoken` "will be returned in response to `response_url` and in server callback response to `server_callback_url`".
- **Charge a saved card with no customer present** (https://docs.flitt.com/api/create-order-recurring/): `POST /api/recurring`.
  > "For a test merchant, this feature works out of the box." "Request is always executed as host-to-host and response is returned in the context of the same request." "Redirect and 3DSecure flows are not available for this endpoint."

  Required fields: order_id, merchant_id, order_desc, amount, currency, rectoken, signature. Optional: server_callback_url, preauth, merchant_data. On production the docs say: "please contact Flitt support or your account manager."
- **Saved card with the customer present (Option B):** create the order with `rectoken` through `/api/checkout/url` or `/token`, then "If 3DSecure is required, the customer confirms the payment in the bank's window."
- **Preauth/capture:** set `preauth=Y`, then `POST /api/capture/order_id`. "Multiple captures are not allowed." (https://docs.flitt.com/api/create-capture/)
- **Refund = reverse:** `POST /api/reverse/order_id`, full or partial. "Multiple partial reverses are allowed while sum of all partial reverses is less or equal to order `actual_amount`". The idempotency key is `reverse_id` (https://docs.flitt.com/api/create-reversal/). Flitt has no separate "refund" endpoint.
- **Status:** `POST /api/status/order_id` with order_id, merchant_id and signature (https://docs.flitt.com/api/order-status/).
- **Callbacks** (https://docs.flitt.com/api/callbacks/): sent as a POST with a JSON body of flat fields (no `response` wrapper in the example), signed with the same SHA1 scheme.
  > "The callback is considered to be processed successfully by the merchant if HTTP 200 OK status returned. Otherwise, Flitt will repeat callback attempts with such time intervals: 2, 60, 300, 600, 3600, 86400 seconds." "Callback will not follow redirects." Source IPs: `54.154.216.60, 3.75.125.89`. Timeout is 30 s.

  `server_callback_aliases` sends the callback to up to 10 URLs.
- **Apple/Google Pay:** "If your merchant is in test mode, Flitt will automaticaly convert any real wallet tokenized card into test token." Not needed for the demo.
- **Installments/BNPL** (https://docs.flitt.com/api/installments_intro/): "The minimum transaction amount for this payment method is 50 GEL." "BNPL and installments are only supported for TBC bank customers." It runs as a hosted checkout with `payment_systems: "installments"`, so it always needs a human to finish it. It overlaps with the separate TBC Installments track.

## 4. Public URL or not

- **No tunnel needed (INFERRED from the endpoint semantics quoted above):** creating checkout URLs and tokens, `/api/recurring` (the result comes back in the same HTTP response), status polling, reverse, and capture. The hosted page also works on localhost because `response_url` is a browser redirect. **INFERRED:** a localhost `response_url` works because the user's browser follows it.
- **Tunnel needed:** receiving `server_callback_url`, because Flitt servers POST to it. Use an HTTPS tunnel that does not redirect. Polling `/api/status` can replace callbacks for the demo.

## 5. Official SDKs

| SDK | Package | Version (registry, 2026-12-05) | Repo |
|---|---|---|---|
| Node (backend) | `@flittpayments/flitt-node-js-sdk` | 2.0.0 (npm, modified 2026-08-29) | https://github.com/flittpayments/node-js-sdk |
| Python | `flittpayments` | 3.0.0 (PyPI) | https://github.com/flittpayments/python |
| Browser card form | `@flittpayments/js-sdk` | 2.0.15 | https://github.com/flittpayments/js-sdk |
| Embedded checkout | checkout.js on CDN | latest | https://github.com/flittpayments/checkout-vue |

The Node SDK source (`lib/index.js`) has `Checkout`, `CheckoutToken`, `Verification`, `Recurring`, `Status`, `Reverse`/`ReverseFull`, `Capture`/`CaptureFull`, `Installments`, `Subscription`, and `isValidResponse` (signature check). It is plain JS with no TS types (**INFERRED**: no .d.ts was seen in the tree listing). There is also an official AI skill repo: https://github.com/flittpayments/flitt-integration-skill. The signature is about 10 lines of code, so writing it yourself in TS is fine.

## 6. Recommended minimal design (all INFERRED)

1. **Enrolment, human in the loop:** the human signs the mandate (cap, merchant, expiry). The payment provider calls `/api/checkout/url` with `required_rectoken=Y`, `verification=Y`, `amount=100` (1 GEL hold that is reversed), and the human opens `checkout_url` and enters `4444555511116666`. Store the `rectoken` from the callback, or from `/api/status` if you have no tunnel. Whether status returns `rectoken` is **UNVERIFIED**; the docs only promise it in the response_url and the callback. Alternative: make the first real purchase the enrolment (Option 2).
2. **Agent purchase within the mandate:** check the mandate (amount ≤ cap, merchant, expiry), then `POST /api/recurring` with the rectoken, amount in tetri, a unique order_id, and the mandate id in `merchant_data`. Read `order_status` synchronously, verify the response signature, confirm the order, and also accept the callback idempotently.
3. **Failure case:** enrol with `4444111155556666` (decline without 3DS), and the enrolment returns `declined`, so the agent has no token and must ask the human. Note that you cannot make a token that later declines on `/api/recurring` with the documented cards (**UNVERIFIED** whether any test token declines). A mandate rejection before any call (amount over cap) is a cleaner "agent stopped" demo, then the agent escalates to a hosted link.
4. **Refund:** `/api/reverse/order_id` with `reverse_id`.

**Best human-in-the-loop story:** a hybrid. Do one hosted enrolment by the human (3DS-capable, consent visible), then let the agent run `/api/recurring` inside the mandate. For anything over the cap, the agent sends a hosted `checkout_url` (or Option B with the rectoken) that the human approves. Pure hosted links for every purchase give the agent no autonomy. Pure recurring has no 3DS step for the human.

## 7. Risks, unknowns, corrections to the Control Tower assumptions

- Confirmed: test mode, rectoken, `POST /api/recurring`, amount in tetri, status, refund (called **reverse**), SHA1 signature, signed callbacks, and the need for a public URL for callbacks.
- Correction: "status" and "refund" are `POST /api/status/order_id` and `POST /api/reverse/order_id`, not REST GET/refund. Every call is signed POST JSON wrapped in `{"request":{…}}`. There is no API key header. Auth is the `merchant_id` plus the SHA1 signature.
- Correction: a tunnel is **not** required for the core flow. `/api/recurring` is synchronous, and status can be polled. The tunnel is only for real callbacks.
- Correction: the signature is SHA1 over **non-empty** values sorted by key name, secret first. It is not HMAC. Nested JSON values (e.g. `additional_info`) are signed as raw strings.
- `/api/recurring` has no 3DS. Production use needs Flitt's approval, though test mode works out of the box.
- The shared test merchant is common to every team, so use a prefix on order_ids. Self-registration steps are **UNVERIFIED** (portal.flitt.com loads, but the docs have no signup page).
- Installments need ≥ 50 GEL and a TBC customer, and they are hosted only. Whether test mode can simulate them is **UNVERIFIED**.
- The full list of `order_status` values is not captured (see §2).

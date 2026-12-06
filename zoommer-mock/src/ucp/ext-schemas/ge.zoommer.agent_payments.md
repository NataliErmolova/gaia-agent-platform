# ge.zoommer.agent_payments (extension, version 2026-12-05)

**Not part of UCP.** A gap Zoommer would have to add so that a payment the agent's control plane already holds
(Flitt preauth hold, Solana tGEL escrow) can pay a Zoommer order. Zoommer's own `/v1/Payments/start` needs the shopper
on Flitt's page and cannot take a server-to-server agent payment. Schema: `{{BASE}}/ucp/schemas/ge.zoommer.agent_payments.json`.

Every call: `X-CP-Signature: <detached JWS ES256>` over RFC 8785 JCS(body); key = platform profile `keys[]` by `kid`.
Missing / bad / unknown kid → `401 {code: signature_missing | signature_invalid | key_not_found}`.

## POST {{BASE}}/ext/agent-payments/settlement
`{checkout_id, rail: "flitt"|"solana", psp_reference, amount: {amount, currency: "GEL"}, transaction_id}`

1. Checkout must be `complete_in_progress` (after `complete_checkout`); amount must equal the order total.
2. Zoommer verifies the money itself: Flitt `status/order_id` (signed, `approved`, exact amount, GEL; a preauth hold is
   accepted, capture is the control plane's job) or Solana devnet `getTransaction` (confirmed, no error, escrow or
   merchant token account of the tGEL mint +amount). A reference pays one order only.
3. Stock is checked and taken atomically: short → `409 {code: "OUT_OF_STOCK", productId, available}`, order stays unpaid.
4. `200 {order_id, status: "PAID", permalink_url}`; the UCP checkout becomes `completed` with `order`. Idempotent per checkout.

## POST {{BASE}}/ext/agent-payments/refund
`{order_id, rail, psp_reference, amount, kind: "refund"|"dispute_opened"|"dispute_resolved", reason}`
refund (verified at Flitt: reversed / at Solana: outflow from escrow or merchant) → order `REFUNDED` + UCP adjustment
`refund` `completed`; `dispute_opened` → adjustment `dispute` `pending`; `dispute_resolved` → new adjustment `dispute`
`completed` (append-only). Response: full UCP Order. Idempotent per (order_id, kind, psp_reference).

## Order webhooks (Z → platform)
On PAID / SHIPPED / DELIVERED / REFUNDED / CANCELLED and dispute adjustments: `POST <platform order config.webhook_url>`
with the full UCP Order, headers `Webhook-Id`, `Webhook-Timestamp`, `X-Merchant-Signature` (detached JWS, Zoommer key
`zoommer-2026-12`, over JCS(body)). Best effort, 3 attempts.

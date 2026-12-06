# ge.zoommer.payment.flitt_card (EXTENSION — ours, demo)

Handler id `flitt_card`, instrument type `card`. Schema: {{BASE}}/ucp/schemas/ge.zoommer.payment.flitt_card.json

1. Platform completes the UCP checkout with one instrument `{id, handler_id:"flitt_card", type:"card", credential:{type:"ap2_payment_mandate", token:<AP2 payment mandate>}}` and `ap2.checkout_mandate`. Zoommer answers `complete_in_progress` and creates its order (PENDING_PAYMENT).
2. The control plane places a Flitt preauth hold for exactly the order total (GEL, tetri) on the shop's Flitt merchant.
3. The control plane calls `POST {{BASE}}/ext/agent-payments/settlement` (signed, see ge.zoommer.agent_payments). Zoommer re-reads the Flitt order status itself; only an approved hold for the exact amount pays the order.

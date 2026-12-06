# ge.zoommer.x402_verified_stock (extension, version 2026-12-05)

**Not part of UCP** (UCP has no micropayment touchpoint). Schema: `{{BASE}}/ucp/schemas/ge.zoommer.x402_verified_stock.json`.

`GET {{BASE}}/ext/x402/verified-stock/{productId}`

1. No `PAYMENT-SIGNATURE` → `402`, header `PAYMENT-REQUIRED: base64(JSON {x402Version: 2, accepts: [{scheme: "exact",
   network: "solana-devnet", asset: <tGEL mint>, amount: "1", payTo: <Zoommer wallet>, resource, maxTimeoutSeconds: 120}]})`.
2. Pay 1 raw unit of the mint to `payTo` on devnet, retry with `PAYMENT-SIGNATURE: base64(JSON {x402Version: 2,
   scheme: "exact", network: "solana-devnet", payload: {signature}})`.
3. Zoommer calls devnet `getTransaction` itself: confirmed, no error, `payTo`'s token balance of the mint went up by
   at least 1; the signature was never used before. Then `200`, header `PAYMENT-RESPONSE: base64(JSON {success: true,
   transaction, network, payer})`, body `{productId, verified_in_stock, quantity, price: {amount, currency: "GEL"}, checked_at}`.
   Otherwise `402` again with `error`.

# ge.zoommer.payment.solana_tgel (EXTENSION — ours, demo)

Handler id `solana_tgel`, instrument type `spl_token_transfer`. Schema: {{BASE}}/ucp/schemas/ge.zoommer.payment.solana_tgel.json

1. Same complete_checkout shape as flitt_card (credential.token = AP2 payment mandate).
2. The control plane transfers the order total in tGEL (mint in config, 2 decimals) to the escrow or merchant account on Solana devnet.
3. Signed settlement with `rail:"solana"`, `psp_reference:<tx signature>`. Zoommer calls devnet `getTransaction` itself: confirmed, no error, receiver token balance +amount, signature never used before.

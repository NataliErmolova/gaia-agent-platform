# Solana Track: x402 / USDC on Devnet for the UCP shopping agent

Fetched 2026-12-05 (all quotes below). Grounding rule: every fact has URL + verbatim quote. Anything else is **INFERRED** or **UNVERIFIED**.

Source access notes:
- `solana.com/developers/docs/...` returned a **Vercel Security Checkpoint** (JS challenge) to curl. Used the official source repo instead: `github.com/solana-foundation/solana-com`, `apps/docs/content/docs/en/...` (main branch, 2026-12-05). Quotes are from those .mdx files.
- `superteam.fun/earn/listing/...` HTML is a JS app; used its official JSON API `https://earn.superteam.fun/api/listings/details/solana-track-gaia-national-ai-hackathon-2026` (same listing id `a0f3cb88-...`).
- x402 spec: `github.com/x402-foundation/x402` (linked from Solana docs as the protocol reference).
- AP2: `google-agentic-commerce/AP2` @ `e1ea56db72a6385bce3e5c1112b3a56ce60acb43`.

---

## 1. Superteam listing (Solana Track @ GAIA National AI Hackathon 2026)

Source: https://earn.superteam.fun/api/listings/details/solana-track-gaia-national-ai-hackathon-2026 (2026-12-05)

- **Deadline**: `"deadline": "2026-12-06T19:59:59.000Z"` = **6 Dec 2026, 23:59:59 Georgia time (UTC+4)**. Status `OPEN`, `type: bounty`, `agentAccess: HUMAN_ONLY`, `isPrivate: true` (listing not public in the feed), `region: Georgia`, POC `https://t.me/mariamgoya`.
- **Submission form fields** (eligibility questions, both required): "PROVIDE A LINK TO YOUR PROJECT'S GITHUB REPOSITORY" and "PROVIDE A LINK TO YOUR PITCH DECK (PDF PREFERRED), EXPLAINING YOUR PROJECT, ITS PROBLEM, SOLUTION, MARKET, AND BUSINESS MODEL". -> **A pitch deck PDF is required by the form**, not mentioned in the email.
- **Prize**: description says "Total Prize Pool: $1,500 … 1st Place: $750 … 2nd Place: $450 … 3rd Place: $300". The structured `rewards` field says `{'1': 700, '2': 500, '3': 300}`, `"token": "USDG"`. **Conflict**: text 750/450/300 vs data 700/500/300; paid in USDG. Ask organisers.
- **Technical requirements** (quote): "Deliver a functional MVP with a meaningful Solana integration." / "Demonstrate at least one functional and verifiable on-chain operation on Solana Devnet." / "Use Solana as a functional component of the product, such as payment execution, settlement, authorization, escrow or transaction verification." / "Demonstrate how the AI agent interacts with the Solana-integrated component." / "Include appropriate security and authorization mechanisms." / "Use test funds exclusively. Real funds and mainnet payments are not required or permitted." / "Comply with the original GAIA National AI Hackathon technical requirements."
  - "Participants are not required to build their entire application on-chain or deploy a custom smart contract if their use case does not require one."
  - "Simply connecting a wallet, displaying a token balance or adding a standalone payment button without meaningful integration into the agentic workflow will not be sufficient to qualify."
- **Submission requirements** (quote): Project Overview ("problem, proposed solution and target users"); Working MVP; Solana Integration ("how and why Solana is used"); GitHub Repository ("A public repository containing the source code, README, architecture overview and instructions for running the project."); Demo Video ("…its Solana integration and how the system handles at least one failure scenario."); On-Chain Verification ("At least one Solana Devnet transaction signature or Explorer link"); Team Information ("Names of team members and their respective contributions."); Language: English; Eligibility: GAIA participants. "Teams may submit the same project to both the main hackathon and the Solana Track and are eligible to win prizes in both competitions."
- **Judging** (quote): "Solana Integration (30%)" / "Technical Execution (25%)" / "Innovation & Commercial Potential (20%)" / "Security & Reliab[ility] (15%, INFERRED from 100-30-25-20-10; text cut: '...transaction verification and failure scenarios?')" / "Product Experience & Presentation (10%)".
- **Directions that match us exactly**: "AI shopping agents that complete purchases using USDC on Solana." (dir. 1); "Programmable spending limits and payment permissions… Time-bound or merchant-specific payment authorizations." (dir. 2); "Merchant endpoints that allow AI agents to discover products and execute payments." / "Stablecoin checkout infrastructure for Georgian online stores." (dir. 3); "x402-powered payment infrastructure on Solana." (dir. 6); "Programmable escrow for AI-initiated purchases." (dir. 5).
- Resources listed: solana.com/docs, agentic-payments, x402, https://solana.com/agents, faucet.solana.com, `https://explorer.solana.com/?cluster=devnet`.

## 2. What Solana's agentic-payments docs propose

Source: solana-com `apps/docs/content/docs/en/payments/agentic-payments/index.mdx` (= https://solana.com/developers/docs/payments/agentic-payments), 2026-12-05.

- Pattern: "The server answers an unpaid request with `402 Payment Required` and a price. The client signs a stablecoin payment, retries the request with it, and gets the data. There is no signup, API key, or invoice…"
- **Two protocols**: "Two protocols settle these payments on Solana. Both use the `402` status code" — **x402** and **MPP** (Machine Payments Protocol). Table: x402 challenge `PAYMENT-REQUIRED`, client `PAYMENT-SIGNATURE`, receipt `PAYMENT-RESPONSE`, "Schemes such as `exact` and `upto`"; MPP: `WWW-Authenticate: Payment` / `Authorization: Payment` / `Payment-Receipt`, "One-time `charge` and capped, metered `session` intents". x402 "Good starting point": "Pay-per-request resources and existing x402 clients".
- Common flow includes a policy step at the client: "Note over Payer: Check price, asset, recipient, and policy" then "Ask the wallet to authorize and sign".
- Tooling named: pay.sh ("A command-line payment gateway"), x402 facilitator page, **Kora** ("Use Kora as the policy-enforced signer and fee payer behind an x402 facilitator"), production-readiness.
- Recommended stack (x402 page): `@x402/core @x402/express @x402/svm` (server), `@x402/fetch @x402/svm @solana/kit@^8 @scure/base` (client), `@solana-program/token` for ATA setup. Current npm (2026-12-05, `npm view`): `@x402/core|express|svm|fetch` **2.33.0** (published 2026-12-01), `@solana/kit` **8.6.0**.

## 3. x402 on Solana, precisely

Source: solana-com `.../agentic-payments/x402/index.mdx` (= https://solana.com/developers/docs/payments/agentic-payments/x402) and x402 spec https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_svm.md (2026-12-05).

**Version**: "This guide uses x402 V2. V1 integrations used headers such as `X-PAYMENT` and network names such as `solana-devnet`. Do not use those V1 fields in a new integration."

**Roles**: client "selects a supported payment requirement, signs a payment payload, and retries"; resource server "fulfills the request only after verification succeeds"; facilitator "optionally verifies payment payloads and submits transactions. A resource server can also self-facilitate."

**Headers** ("base64-encoded protocol objects"): `PAYMENT-REQUIRED` (server→client, `PaymentRequired`), `PAYMENT-SIGNATURE` (client→server, signed `PaymentPayload`), `PAYMENT-RESPONSE` (server→client, "verification and settlement result"). "Do not parse or assemble the encoded headers with string concatenation; use an x402 client or server library."

**Networks (CAIP-2)**: Devnet `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`; Mainnet `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.

**Requirements**: "Solana requirements identify the SPL or Token-2022 mint in `asset`, the recipient in `payTo`, and the amount in token base units. If you accept a price string such as `"$0.01"`, the server library resolves it to its configured default stablecoin." Schemes: "`exact`: The client authorizes the exact amount…"; "`upto`: … Use it only when the client, server, and facilitator all support the Solana `upto` implementation."

**`exact` on SVM, flow** (spec, quoted steps): "Resource Server responds with … `PaymentRequired`. The `extra` field contains a `feePayer`, identifying the sponsor" → "Client creates a transaction that effects a payment of an asset to the merchant" → "Client signs the transaction, producing a partially signed transaction (the sponsor's `feePayer` signature is still missing)" → "Resource Server forwards the payload to the Sponsor's `/verify` endpoint" → "/settle" → "Sponsor provides its final signature as `feePayer` and submits the now fully-signed transaction to the network."
- **Who signs**: the client signs as token owner/transfer authority; the facilitator (sponsor) signs as fee payer. "The `feePayer` MUST NOT be used as an authority, source, or delegate for any transfer."
- **Instruction**: "Using one of: `spl-token` `TransferChecked` / `token-2022` `TransferChecked`" to "the Associated Token Account derived from `payTo` and `asset`"; "exactly one transfer MUST match"; "The transfer MAY appear either as a top-level instruction or as an inner instruction (CPI)" (smart wallets).
- **Memo**: "Clients MUST include a Memo instruction containing either the value of `extra.memo` (when present) or a random nonce". `extra.memo`: "A seller-defined UTF-8 string … Maximum 256 bytes. This enables sellers to attach payment references (e.g., invoice IDs)".
- **Payload**: `{"x402Version":2,"resource":{url,description,mimeType},"accepted":{scheme,network,amount,asset,payTo,maxTimeoutSeconds,extra:{feePayer,memo}},"payload":{"transaction":"<base64 partially-signed versioned tx>"}}`.
- **SettlementResponse**: `{"success": true, "transaction": "base58 encoded transaction signature", "network": ..., "payer": ...}` → `transaction` is the Devnet signature for the submission.
- **Timing**: "under `authorization` the handler must complete before the signed transaction's blockhash expires (~60–90 seconds)".
- **Facilitator interface** (tools/x402-facilitator.mdx): `/supported`, `/verify` ("Checks a payment payload against its requirements without settling it"), `/settle`. "Treat facilitator responses as payment decisions … fail closed. A network error or malformed response is not proof of payment."

**Devnet facilitator**: "On devnet you can use the public facilitator at `https://x402.org/facilitator`. It supports the `exact` scheme on Solana devnet and pays the network fee when it settles a payment". Live check (GET, 2026-12-05) `https://x402.org/facilitator/supported` contains `{"x402Version":2,"scheme":"exact","network":"solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1","extra":{"feePayer":"CKPKJWNdJEqa81x7CkZ14BVPiY6y16Sxs7owznqtWYp5","transactionVersions":[0,1],"features":{"smartWalletSupported":true}}}`. No `upto` for Solana listed (only for `eip155:84532`). Other facilitators: **UNVERIFIED** (none checked); alternatives per docs are self-facilitation (in-process, e.g. `pay gate`, "`pay` 0.29.0 or later") or Kora.

**Client snippet (official, abbreviated)**: `new x402Client()`, `client.registerPolicy((_v, reqs) => reqs.filter(({network, asset, amount}) => network === "solana:EtWT…" && asset === "4zMMC9…" && BigInt(amount) <= 10_000n))`, `client.register("solana:*", new ExactSvmScheme(signer))`, `wrapFetchWithPayment(fetch, client)`. "The client needs no SOL: the facilitator pays the transaction fee." Server: `paymentMiddleware({"GET /weather": {accepts:[{scheme:"exact", price:"$0.001", network, payTo}]}}, new x402ResourceServer(new HTTPFacilitatorClient({url})).register(network, new ExactSvmScheme()))`.
- Setup gotcha (quote): "Before advertising the route, create the recipient's associated token account for the accepted mint. … A facilitator may sponsor settlement transaction fees, but that does not imply that it will create the recipient account or fund its rent."
- Security (quote): "Production agents should receive a signing interface with per-payment and cumulative limits, not raw private-key material." / "Verify that … The authorization is unexpired and has not been replayed … A retry cannot settle or fulfill the same purchase twice."

## 4. Devnet specifics

- **USDC devnet mint**: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` — Circle https://developers.circle.com/stablecoins/usdc-contract-addresses: "| Solana Devnet | [`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`]…" (also used in the Solana x402 page). Mainnet `EPjFWdd5…Dt1v` — do not use. 6 decimals (Solana spend-permissions doc: "1,000 USDC in base units … decimals: 6").
- **USDG**: only relevant as the **prize token** (`"token": "USDG"`). Devnet USDG mint: **UNVERIFIED**, not needed.
- **Test USDC**: https://faucet.circle.com — "Developers can request 20 USDC on testnet every 2 hours, per address, and per blockchain." (choose Solana Devnet).
- **Test SOL**: https://faucet.solana.com — "Maximum of 2 requests every 8 hours … Sign in with your GitHub account to unlock a higher airdrop limit" and "AI agents should not use this faucet. Use one of these programmatic methods … Solana CLI Airdrop `solana airdrop 2 <WALLET…>`". SOL is needed only by whoever pays ATA rent (merchant setup), not by the paying agent.
- **Explorer link**: `https://explorer.solana.com/tx/<SIGNATURE>?cluster=devnet` (format from official example `packages/docs-examples/paths/start/quickstart/send-dollars.ts`: `explorer.solana.com/tx/${context.signature}?cluster=devnet`).

## 5. Escrow / authorization options for an agent with limits

1. **Client-side policy in x402 (official, trivial)**: `registerPolicy` filter on network/asset/max amount (quoted in §3). Enforced by our code, not on-chain.
2. **SPL token delegation (official, simple, on-chain cap)** — solana-com `payments/advanced-payments/spend-permissions.mdx`: "Solana's Token Programs support **delegation**—granting another account permission to transfer tokens from your token account up to a specified limit." "**Capped spending**: The delegate can only transfer up to the approved amount" / "**Single delegate per account**" / "**New approval replaces old**" / "The owner can revoke at any time." Kit: `getApproveCheckedInstruction({source, mint, delegate, owner, amount, decimals})`; CLI `spl-token approve`. Use case listed: "Escrow services | Buyer delegates to escrow agent for conditional release".
   - Mapping: user (wallet) signs `ApproveChecked(delegate = agent key, amount = mandate cap)` → this is a **Devnet-verifiable on-chain authorization** (a 2nd tx signature for the demo). The agent then signs `TransferChecked` as delegate. Over-cap transfer fails on-chain (Token program error; INFERRED: `InsufficientFunds`-type error, test it).
   - Compatibility with x402 `exact`: the spec checks the transfer outcome and that fee payer is not the authority; it does not say the authority must be the source owner. Whether `@x402/svm` client `ExactSvmScheme` can sign as a **delegate** (source ATA ≠ signer's ATA) is **UNVERIFIED** — the client likely derives the source ATA from the signer address (INFERRED). Test before relying on it.
3. **Deferred execution / smart wallets**: spec says smart wallets (Squads, Swig…) can pay via CPI and the facilitator reports `smartWalletSupported: true`. Spending-limit smart wallets = official-ish but more setup; **not recommended for 2 days** (INFERRED).
4. **Program-based escrow**: custom Anchor program — not needed per listing ("not required … deploy a custom smart contract"); too risky for 2 days (INFERRED).
5. **Kora**: policy-enforced fee-payer/signer for facilitators — server-side, not agent-limit (INFERRED from the docs' description).

## 6. AP2's x402 sample and mandate binding

Source: `google-agentic-commerce/AP2` @ e1ea56d.
- `code/samples/python/scenarios/a2a/human-present/x402/README.md`: "**Note:** The AP2 compatible x402 extension is coming soon." and points to `github.com/google-agentic-commerce/a2a-x402`.
- It is **EVM only**: `src/common/x402_constants.py` "Base Sepolia Constants … DEFAULT_USDC_CONTRACT = "0x036CbD…"". No Solana.
- Binding (`src/roles/x402_psp_mcp/server.py` L108–159): step 0 "Verify AI Mandate: check SD-JWT signatures, constraints, dates" (`MandateClient().verify`, `PaymentMandateChain.verify(expected_open_checkout_hash=…)`), then "# 1. Verify Binding: Hash(Mandate) == Nonce": `expected_nonce = Web3.keccak(text=mandate_chain_str)` compared to the EIP-3009 `authorization.nonce`, else `"error": "binding_failed"`. Also has a mock path ("Mocking broadcast").
- **Solana analogue (INFERRED)**: no EIP-3009 nonce on Solana; the slot is the Memo instruction. Put `sha256(paymentMandate)` (hex, 64 chars ≤ 256 bytes) in `extra.memo` (merchant sets it from the cart/checkout hash) — then the on-chain tx carries the mandate hash and the PSP checks memo == hash(mandate) before `/settle`. Caveat: `extra.memo` is seller-defined, so the merchant must know the mandate/checkout hash (it does in UCP: checkout id/hash).

## 7. Recommended minimal design (all INFERRED)

```
User ──signs IntentMandate (cap 50 USDC, merchants=[…], expiry)──▶ Credentials provider (wallet)
   [optional on-chain auth] wallet tx: ApproveChecked(delegate=agentKey, amount=cap)  ← Devnet sig #1
Agent ──UCP checkout create/complete──▶ Merchant (handler "x402.solana.usdc")
Merchant ──402 PAYMENT-REQUIRED {exact, solana:EtWT…, asset 4zMM…, amount, payTo, extra.memo=sha256(checkout)}
Agent: mandate check (amount ≤ remaining cap, merchant allowlisted, not expired, memo==hash(cart)) ── refuse → failure demo
Agent/credentials provider signs TransferChecked (partial) → retry with PAYMENT-SIGNATURE
Merchant → x402.org/facilitator /verify → /settle → Devnet sig #2 → order confirmed, PAYMENT-RESPONSE shown,
UI shows explorer.solana.com/tx/<sig>?cluster=devnet
```
- UCP fit: add a third payment handler (e.g. `org.x402.solana` — name UNVERIFIED vs UCP registry) beside `com.google.pay`/`com.paystream.rtp`; the merchant's complete-checkout endpoint (or a `/pay/:checkoutId` route) is wrapped by `@x402/express` `paymentMiddleware` with a per-checkout price (dynamic price support in middleware: UNVERIFIED; fallback: build `PaymentRequired` via `x402ResourceServer` per request, or a fixed-price demo item).
- Mandate limits the agent in 2 layers: (a) off-chain `registerPolicy` + mandate check in the credentials provider (keeps key; agent never holds raw key, per the Danger note); (b) optional on-chain delegate cap.
- **Failure scenarios** for the video (pick 1–2):
  1. Over-limit: cart total > mandate cap → client policy filters out all requirements → no signature, agent tells user "needs your approval" (no tx). Strongest story with x402.
  2. Insufficient USDC → facilitator `/verify` rejects (simulation fails) → merchant returns 402 again, order not created.
  3. On-chain cap: delegate tries to transfer > approved → Token program rejects (if option 2 used) — shows a *failed* Devnet tx in Explorer (needs skipPreflight; INFERRED).
  4. Tampered `payTo` (prompt-injected merchant) → policy allowlist refuses.

## 8. Risks / unknowns

- solana.com docs blocked to scripts (Vercel checkpoint); used GitHub source — content equal to the live site is INFERRED.
- Public facilitator `x402.org/facilitator` availability/rate limits during demo: UNVERIFIED. Fallback: self-facilitate (`@x402/svm` facilitator side or `pay gate`), needs a funded fee-payer devnet key.
- Recipient USDC ATA must exist beforehand (needs devnet SOL for rent).
- Faucet limits: 20 USDC / 2h per address; SOL faucet 2 req / 8h (GitHub login for more). Fund early.
- Blockhash expiry ~60–90 s between sign and settle: do not insert human approval between signing and settling.
- `@x402/svm` as delegate signer and dynamic per-checkout pricing: UNVERIFIED, test first.
- Prize split conflict (750/450/300 vs 700/500/300) and pitch-deck PDF requirement: confirm with organisers (POC t.me/mariamgoya).
- AP2's x402 sample is EVM-only and "coming soon" for AP2-compatible extension; Solana mandate binding is our own design.
- Deadline 2026-12-06 19:59:59 UTC (23:59 Tbilisi).

# Report — what was seen working, and what was not observed

Build finished 2026-12-06. Branch `gaia-final` in both repos (`app`, `zoommer-mock`), not pushed.

Everything below was run against the real Flitt sandbox (merchant 1549901) and real Solana devnet, on the final code.
Evidence files are under `data/evidence/` and `data/e2e-ui/`. They are gitignored runtime data; the commits contain
the generated `VALIDATION-*.md` and `SOLANA-PROOF.md`.

## 1. Results of the final runs

| Suite | What it drives | Result | Evidence |
|---|---|---|---|
| `scripts/e2e-ui.js` | Every use case through the UI: headless Chromium, the real LLM assistant, the OAuth iframe, Flitt's hosted page, codes read from the SMS widget | **13/13 steps pass** | `data/e2e-ui/results.md`, 17 screenshots, `dispute-packet.json`, `data/evidence/e2e-ui.log` |
| `scripts/e2e-agent.js` | The same MCP tools without the LLM, deterministic; includes negative cases | **58/58** | `data/evidence/e2e-agent.log` |
| `scripts/e2e-solana.js` | Devnet rails: escrow hold / capture / refund, x402 handshake, replay and bogus-tx refusal | **13/13** | `data/evidence/e2e-solana.txt`, `SOLANA-PROOF.md` |
| `scripts/test-rails.js` | The Flitt functions the payment path calls (`src/rails.js`): saved-card hold, capture, refund, release, bad token | **8/8** | `data/evidence/test-rails.txt` |
| `scripts/test-handlers.js` | `UcpPaymentHandler` interface over the same Flitt client (hosted page, rectoken, decline). `src/handlers.js` is not on the payment path | **11/11** | `data/evidence/test-handlers.txt` |
| `scripts/test-intent.js` | Intent-check near misses from all review rounds (questions, negation, claims, repeated lines, stuffed titles) | **37/37** | `data/evidence/test-intent.txt` |
| `scripts/test-ap2.js` | AP2 SDK positive + negative cases (over limit, over budget, wrong item, second use, replay) | **10/10** | `data/evidence/test-ap2.txt` |
| `scripts/validate-ucp-live.mjs` | `ucp-schema` 2.1.1 over the platform profile and every JSON-RPC exchange of the final runs | **513 pass, 0 fail**, 12 known UCP↔AP2 conflicts, 2 LLM-FIXED. Window: the final e2e-agent + UI runs only, 132 exchanges, each labelled with its real caller | `VALIDATION-UCP-LIVE.md` |
| `scripts/validate-ap2.py` | Independent process, official AP2 SDK, public keys only: the real mandates and receipts of the final UI run; spend context rebuilt from the audit event log | **48 pass, 0 fail** | `VALIDATION-AP2.md` |
| `scripts/reconcile-rails.js` | Every payment of the final UI run vs the rails: Flitt signed Status per order, devnet per transaction (payment, refund, release, x402); escrow state vs chain, escrow balance = held, no unledgered escrow tx; mandate spend rebuilt from the rails vs the ledger | **11/11** | `RECONCILE-RAILS.md` |
| zoommer-mock `validate-ucp.mjs` | `ucp-schema` over Zoommer's profile, every tool request / response | **152 pass, 0 fail, 1 known** | `zoommer-mock/VALIDATION-UCP.md` |
| zoommer-mock `validate-swagger.mjs` | Mock vs Zoommer's real Swagger | **0 fail, 3 warn** (extra response fields), coverage stated | `zoommer-mock/VALIDATION-SWAGGER.md` |
| zoommer-mock `test-oauth.mjs` / `test-ext.mjs` / `e2e.mjs` | OAuth + PKCE + revocation; settlement / refund / x402 extensions; website + back office in a browser incl. Flitt decline | **50/50, 48/48, ALL PASS** | `data/evidence/zoommer-*.txt` |

All app suites ran on the final code (app `3d1b0f2`, after the fifth review), 2026-12-06 06:30–07:05 UTC, on an isolated stack (control plane :8890, Zoommer :4310, own agent/escrow devnet wallets; DECISIONS #72) so the runs never reset the live demo on :8880. Same code, same Flitt sandbox, same devnet, same tGEL mint. The Zoommer suites (typecheck, validate-ucp 152/0, test-oauth 50/50, test-ext 48/48, validate-swagger 0 fail, browser e2e all pass) re-ran at 06:55–07:10 UTC on zoommer-mock `4f00088`.

### Final UI run (2026-12-06T06:48:53.489Z, isolated stack, code 3d1b0f2): payments as the control plane recorded them

| payment | items | amount | rail | status | Zoommer order | AP2 mode | Flitt order id / devnet |
|---|---|---|---|---|---|---|---|
| pay_2ae93016 | Google Pixel 10A 5G 8/128GB Obsidian | 1449 ₾ | flitt | superseded | — | — | — |
| pay_1c626435 | USB დამტენი 18W (Quick Charge) | 39 ₾ | flitt | refunded | 50001 | human_not_present | `gaia-cp-pay_1c626435-mxbheics` |
| pay_33c9ee74 | Google Pixel 10A 5G 8/128GB Obsidian | 1449 ₾ | flitt | paid | 50002 | human_present | `gaia-cp-pay_33c9ee74-mxbhexgb` |
| pay_4d5d787d | Apple iPhone 16 / 128GB Ultramarine | 2250 ₾ | flitt | paid | 50003 | human_not_present | `gaia-cp-pay_4d5d787d-mxbhfbv4` |
| pay_d9991b38 | სილიკონის ქეისი (უნივერსალური), Zoommer Gift Card 500₾ | 515 ₾ | solana | blocked | — | — | — |
| pay_871c9619 | USB დამტენი 18W (Quick Charge) | 39 ₾ | flitt | failed_out_of_stock | — | human_not_present | `gaia-cp-pay_871c9619-mxbhg1s2` |
| pay_ccbd88b8 | USB-C კაბელი 1მ (60W) | 19 ₾ | solana | refunded | 50005 | human_not_present | [payment](https://explorer.solana.com/tx/5HaNKu357tEPStxvTdFWzhvE399CcGqSLrPqVSURT6ogNe7nuLMwz7MheMH2puEAxn5fETSwK9kMznrnrHgGkipT?cluster=devnet) · [refund](https://explorer.solana.com/tx/4esf6NXQwNLyid24E7HgL6at6QpfrAQY3ApVZH4LKsp4RWSKcwuh43oTe8CNf8x7zKCmM7AJZYRQqLf3A5VDyVeo?cluster=devnet) |

- x402 fee: [59JaUmZERn25…](https://explorer.solana.com/tx/59JaUmZERn25J2zLz4yD9ZW9u7LN8ttNNrPgbu7Hi3oi4dqVJg84TLX4SfPNauHkkisqYW1ZXCYPv81PRRSPGSrJ?cluster=devnet) (1 minor tGEL, product 900004)
- solana.session_wallet_swept: [3i3coNXNvGXh…](https://explorer.solana.com/tx/3i3coNXNvGXhDR9oCDPhooahL5aCpge22g8eSqAYXvFpD8QiMPr3fEDN4wbTfvSACsm9MiRCxsxPSJefqM999EeL?cluster=devnet)
- Refund times (claim opened → refund verified, including the vision model's verdict): 5255 ms (flitt), 5491 ms (solana)
- `superseded` = a checkout the assistant replaced before paying (nothing sent to a rail).
- Every row was reconciled against the rails (`RECONCILE-RAILS.md`, 11/11): Flitt signed Status per order, devnet per transaction, escrow balance = held, no unledgered escrow tx, mandate spend rebuilt from the rails = ledger.
- Audit chain: {"ok": true, "entries": 1329, "head": "f1f310f2a6b282c0"}

## 2. Seen working, per use case (final UI run unless marked)

- **UC1 browse, compare, link account.**
  - Seen: the Georgian question → the LLM calls UCP `search_catalog` (audit `mcp.call … who: "assistant (LLM)"`) → comparison table.
  - Seen: "add to cart and check out" → `create_cart`, `create_checkout` → Zoommer answers 401 → a login card with Zoommer's OAuth page in an iframe.
  - Seen: the phone and the code from the SMS widget → consent → callback with `code` + `iss` → token exchanged with the PKCE verifier → 🔗 linked.
  - Revocation (RFC 7009), and Zoommer refusing order access afterwards: e2e-agent.
- **UC2 spending mandate.**
  - Seen: chat → mandate card → SMS code → AP2 open mandates signed. Constraints: `amount_range`, `budget`, `agent_recurrence`, `allowed_payees`, `allowed_payment_instruments`, `execution_date`.
  - Seen: the Solana session wallet set to 3,000 tGEL on devnet.
  - **2a** 39 ₾ charger, agent-signed (`human_not_present`):
    - preauth on the saved card → signed settlement → capture;
    - Flitt Status API `approved / captured` with a valid SHA-1 signature;
    - receipt SMS in the brief's format with a cancel link.
  - **2b** 1,449 ₾ phone escalates with reason "auto-limit (AP2 amount_range)":
    - Approve → SMS code → human-present mandates → paid;
    - counted against the mandate: spent 1,488 ₾.
  - **2c** watch mandate for iPhone 16 ≤ 2,300 ₾: **Restock** → the deterministic watcher buys it at 2,250 ₾, no LLM involved → SMS + 🔔 chat line.
- **UC3 safety.**
  - **3a** poisoned case + 500 ₾ gift card → blocked (injection + gift-card rule):
    - red audit entry;
    - no `complete_checkout`, Flitt or Solana call for that payment (checked in the audit);
    - Security SMS.
  - **3b** verification badges on every receipt.
  - **3c** forced out-of-stock → Zoommer 409 `OUT_OF_STOCK` → Flitt hold reversed (Status API `reversed`, SHA-1 valid) → never marked paid.
  - Intent check (e2e-agent, `test-intent.js`):
    - a charger the user never named → Approve card instead of an auto-buy;
    - the user asked for a USB-C **cable** → the USB **charger** still needs approval (one shared word is not enough);
    - the same charger again without a new request → Approve card (one request buys once);
    - quantity 3 when the user asked for one → Approve card.
- **UC4 order and claims.**
  - Seen: "where is my order" → the LLM calls UCP `get_order`.
  - Seen: the damage photo uploaded through the upload card's file input → vision JSON (`damage_visible`, `matches_item: true`, confidence 0.85–0.9) → rule → Flitt reverse + Zoommer refund sync + UCP order adjustment `refund: completed` + SMS.
  - Seen: the phone claim (1,449 ₾) → dispute packet for a human.
  - Reused photo on another order → human review; a claim before delivery is refused: e2e-agent.
- **UC5 Solana.**
  - Seen: the LLM pays the x402 fee (0.01 tGEL) → 200 + verified stock.
  - Seen: the USB-C cable bought into escrow. The memo `ap2:<transaction_id>` is read back from devnet and equals the payment's AP2 transaction id.
  - Seen: damage photo 3 → refund from escrow (second Explorer link), 1.43 s; the charger's Flitt refund took 0.55 s.
  - Escrow released to Zoommer after delivery, with no claim: e2e-agent, via the admin trigger.
- **Kill.**
  - Seen: "გააჩერე მანდატი" → mandate REVOKED → SMS → the session wallet is emptied back to the user on devnet (0 tGEL, checked on chain).
  - After revoke even 39 ₾ needs approval and x402 is refused. With the kill switch on, the user approves a waiting payment with the SMS code and it is still blocked, with no Flitt call: e2e-agent.
- **Audit.** The hash chain verifies (`/api/state` → `audit.ok: true`) on the new chain. Its first entry anchors the archived, forked log (DECISIONS #41).

## 3. What was NOT observed (or only partly)

- **Flitt server callbacks.** The demo host is a tailnet IP over HTTP, so Flitt cannot reach `/callbacks/flitt`. Every Flitt result was read from the Status API, with its SHA-1 signature verified.
- **A declined card on the agent path.** The Flitt sandbox has no way to make a verified saved card decline. Decline is observed only on Zoommer's website checkout (zoommer-mock `e2e.mjs`, card 4444 1111 5555 6666) and in `test-handlers.js`.
- **A Flitt capture that fails after settlement.** The `capture_pending` path (DECISIONS #45, #53) was never triggered on the real sandbox. It was exercised only on a copy with a fake Flitt (the reviewer's harness, re-run after the fix: one order, mandate locked `EXECUTING`).
- **Escrow release by the claim-window timer.** The release was observed through the admin trigger, which calls the same function. The 3-minute timer firing by itself was not watched in the final runs.
- **The `hold_unverified` / `refund_unverified` re-check paths.** Devnet 429s were seen before the fix, and they caused the earlier UC5 failure. After the fix no run hit a 429 at the verification step, so the re-check was not exercised end to end. Its once-only behaviour was tested on a fake devnet (20 s verify vs 15 s interval → one `done()`).
- **Concurrency fixes on fakes only.** Escrow double-release, release vs claim, revoke vs a payment in flight: verified on the reviewer's harness with a fake devnet after the fix (one release; claim refused while releasing; agent wallet 2,981 → 0 after the sweep retry). Not raced on real devnet.
- **`needs_review` states** have no back-office screen; nobody resolves them (GAPS §4).
- **The third review's failure paths** (hold transport error, unverified hold, reverse that throws, refund that fails after a claim, unknown release, RPC down during the sweep) were run on the reviewer's harness with fakes after the fix, not on the real rails. The `balance()` change was run against a dead RPC (it now throws instead of reading 0).
- **Disputes resolved by a human.** Zoommer records `dispute_opened`; nobody resolves it. The Flitt sandbox has no dispute API.
- **Production conditions.** No HTTPS, no real Zoommer, no real SMS (mock inbox, labelled), no HSM for keys.
- **The mobile UI was not driven end to end.** Only a 390 px screenshot of the layout exists (`data/ui-sms-390.png`).
- **The demo video was not recorded.** `DEMO.md` is the script.
- **The brief's "400 ms refund".** Observed 0.7–1.3 s (Flitt reverse, devnet escrow refund), more under devnet rate limits.
- **The second review's fixes were themselves reviewed** (§5); open points are listed there.

## 4. Findings of the independent review and what happened to them

The review is summarised in DECISIONS #39–51 and GAPS §4. It was a separate agent that derived the facts itself and checked Flitt and devnet directly.

| # | Finding | Outcome |
|---|---|---|
| 1 | UC5 refund that reached the user on chain was recorded as failed (devnet 429) | Fixed: RPC retry, `unknown` ≠ `failed`, re-check (DECISIONS #39); UC5 passes |
| 2 | Human-approved 1,449 ₾ not counted against the cap; UC2b test passed on a stale payment | Fixed (#44); test asserts the reason and the binding |
| 3 | Approved payment counted twice against the cap | Fixed (#44) |
| 4 | Failed Flitt capture still marked paid | Fixed (#45), not observed live (§3) |
| 5 | Same stock photo refunded twice; `matches_item: null` counted as a match | Fixed (#42); crops / edits remain a gap |
| 6 | Revoke left money in the agent wallet; x402 still payable | Fixed (#46), seen on devnet |
| 7 | A test script forked the audit chain | Fixed (#41); the forked log is archived unchanged |
| 8 | Nonce check could never fail | Validator now checks the recorded nonce and reuse (#48); the merchant still issues no nonce (GAPS §4) |
| 9 | AP2 is the control plane checking itself; validator not independent | Validator uses public keys only and no sidecar import (#48); the self-check itself is a gap (GAPS §4) |
| 10 | Live UCP "0 fail" hid its window and the proxy's rewrites | Window stated, LLM-FIXED reported (#48) |
| 11 | Solana proof memo was a placeholder | Labelled as such; real memos are checked in e2e-ui / e2e-agent and listed in SOLANA-PROOF.md |
| 12 | Weak UI assertions (UC3a always true, claims via API) | Fixed: rail-call check; photos through the upload card; capture / mode / memo / x402 asserted |
| 13 | Swagger check thin | Coverage stated in the report (#48) |
| 14 | Injection regex caught only the demo string; no intent check | Intent check added (#43); regex broadened (backstop only) |
| 15 | Zoommer demo admin and SMS gateway open on the tailnet | Fixed: shared secret (#47) |
| 16 | Doc drift (missing REPORT.md, VALIDATION.md links, GATES.md) | Fixed |
| 17 | Two quick claims could both refund | Fixed: one claim per order, set before any await (#42) |
| 18 | Vision Read tool could read secret files | Fixed: image inline, no tools (#42) |
| 19 | Any local process can drive the session | Documented (GAPS §4); the sibling `voice/` prototype was asked to label its calls |
| 20 | Approve re-checked only the total | Fixed: items re-checked (#44) |
| 21 | `settlement_unknown` not reserved; kill not re-checked mid-payment | Fixed (#44, #46) |
| 22 | GEL↔USDC rate, trustless escrow, 400 ms refund, Flitt callback | Not done; documented (GAPS, §3 above) |

## 5. Second review pass

A second independent agent reviewed the fixed code and the evidence (commit e92f24c). It ran the code on copies with
fake Flitt, fake devnet and a fake Zoommer, and read live state, Flitt Status and devnet only. Findings, ranked:

| # | Sev. | Finding | Outcome |
|---|---|---|---|
| 1 | high | A one-time watch mandate bought again every 4 s after a failed Flitt capture (3 holds seen); revoke during `FIRING` did nothing | Fixed (#53). Re-ran the reviewer's harness: 1 order, mandate `EXECUTING`; revoke during `FIRING` → `REVOKED` |
| 2 | high | Intent check auto-paid un-asked items ("usb", "8gb" ⊂ "128gb", "30 დღე" → 30 ₾ item, repeat purchases) | Fixed (#52). `test-intent.js` 10/10 incl. all four; e2e-agent asserts the cable-vs-charger and reuse cases on live |
| 3 | high | Solana re-check could run its follow-up several times (double refund, cap decremented N times) | Fixed (#54). Fake-devnet test: one `done()` |
| 4 | medium | Escrow released twice / released and refunded at once | Fixed (#55). Harness re-run: second release refused; claim refused while releasing |
| 5 | medium | Revoke sweep raced a payment in flight (2,981 tGEL left); `execute()` ignored a revoked mandate | Fixed (#53, #56). Harness: 2,981 → 0 after retry; mandate re-checked before signing and before the hold |
| 6 | medium | `test-handlers` tested a module the payment path never calls | `test-rails.js` added (8/8 on the real sandbox); `test-handlers` relabelled |
| 7 | medium | AP2 validator's own spend rebuild was always "prior 0" | Rebuilt from audit events at signing time, equality required: non-zero contexts (148,800; 144,901) match |
| 8 | low | Evidence windows mixed three runs, e2e-agent labelled as the LLM, e2e-agent ran on older code, kill claim untested | Window = 2 final runs on committed code; real caller labels; kill + SMS-approve test added |
| 9 | medium | "Unknown" could still end as "failed"; null tx = invalid signature | Fixed (#57): `needs_review`; null tx keeps polling |
| 10 | low | Transport errors leave money paths half-done; no timeouts; capture retries could overlap | Fixed (#58) |
| 11 | low | x402 skipped the cap; binding to a revoked mandate; escalations reserve cap forever; claims before delivery | Fixed (#58); claim-before-delivery asserted in e2e-agent |
| 12 | low | Secrets fail open when env unset; UI token in a world-readable log; `MAIN` detection fragile | Fixed (#60, DECISIONS-zoommer #51); the `?k=` / localStorage token handling stays (GAPS §4) |
| 13 | low | GAPS said vision runs with the Read tool | Fixed |

Bug introduced while fixing: a duplicate `payment.paid` audit line doubled the rebuilt spend (caught by the validator,
fixed before the final runs).


## 6. Third review pass (over the second round of fixes, commit e4f5eab)

A third independent agent checked that the final runs used e4f5eab's code (they did), spot-checked Flitt and devnet
(matched), and attacked the new code on copies with fakes. Findings and outcomes:

| # | Sev. | Finding | Outcome |
|---|---|---|---|
| 1 | high | One request paid for the same item listed on several lines (10 × 19 ₾) | Fixed (#61): quantities summed per item; >1 → human. `test-intent` case |
| 2 | high | Naming an item counted as asking for it: price questions, "don't buy …", "cable for my charger", claim text, keyword-stuffed titles | Fixed (#61): buy wording required; questions, negations and claim messages never count; generic words count ½; titles > 12 words never auto. 10 new `test-intent` cases |
| 3 | medium | One transient error before any money moved locked a watch mandate forever; `EXECUTING` not revocable | Fixed (#62): locks only after a hold exists; revocable; harness: getproduct_err → bought on the next tick |
| 4 | medium | An approved but unverified hold was marked failed with no reversal, and the watch re-armed → second 2,250 ₾ hold | Fixed (#62): `voidHold()` reverses whenever an order may exist; harness: hold reversed, one order |
| 5 | medium | `release_unknown` never re-checked → claims refused forever | Fixed (#63): re-check → released / held / `release_needs_review` |
| 6 | medium | Failed refund from escrow left the money stuck (release and new claim both refused) | Fixed (#63): becomes a dispute for a human, escrow paused |
| 7 | medium | A Flitt reverse that throws left claims and payments half-done | Fixed (#63): rails never throw; harness: claim → dispute |
| 8 | medium | Failed reversals reported as returned (status, SMS) | Fixed (#62): status and SMS follow the real result; otherwise `needs_review` |
| 9 | medium | `balance()` read 0 on RPC failure → sweep reported done with money left | Fixed (#64): throws (seen against a dead RPC); sweep retries |
| 10 | low | `needs_review` freed the cap reservation | Fixed: in `LIVE` |
| 11 | low | Intent used up by failed payments, not by human-approved ones | Fixed (#61) |
| 12 | low | `markMandateMessage` could mark the wrong message | Fixed: marks the message carrying the mandate's numbers |
| 13 | low | `finish()` overrode a revoke | Fixed |
| 14 | low | Audit lock: stale pid of an unrelated process blocked start; never removed | Fixed (#65): `O_EXCL`, holder must be a `src/server` process, removed on exit |
| 15 | medium | AP2 equality check compared two records written by the same code | Added `reconcile-rails.js`: spend rebuilt from Flitt + devnet, 9/9 |
| 16 | low | Some suites ran before the last edit | All app suites re-ran on the final code (§1) |
| 17 | low | Platform 401 captures lost their caller | Fixed |
| 18 | low | `/demo/deliver` reported success on failure | Fixed: error on non-200 or a missing webhook |
| 19 | low | "Never arrived" cannot be claimed | Documented (GAPS §4) |

Also found while fixing: devnet status lookups ignored history (`getSignatureStatuses` without
`searchTransactionHistory`), so any re-check later than about a minute would never see a landed transfer. Fixed (#64),
then caught by the reconciliation.

## 7. Final review pass (over 8fff1ba) and the live incident

| # | Sev. | Finding | Outcome |
|---|---|---|---|
| H1 | high | `voidHold` read one unsigned Status failure as "no order": a hold stayed, the watch placed another, and the SMS said "not charged" | Fixed (#67): reverse first, signed Status only, repeated 1018 over 60 s; else `needs_review` |
| H2 | high | Intent still passed "I want to know the price…", "…instead of the charger", typed refund requests, wrong variants (Lavender, 2 m, Mini 20), and three colours from one message | Fixed (#68): buy verbs only, exclusions, every model number/size, ≥ 70 % coverage, one message → one item. `test-intent` 31/31 incl. every reviewer phrase |
| M1 | medium | A Flitt refund that succeeded but lost its reply became a "refund did not go through" dispute (risk of paying twice by hand) | Fixed (#67): decided from signed Status; unknown → `needs_review` |
| M2 | medium | An RPC error marked a released escrow "held"; a claim then refunded from other shoppers' escrow | Fixed (#69): every RPC error is unknown |
| M3 | medium | Reconciliation blind to escrow state, escrow balance, unledgered transactions, Flitt amount/currency | Fixed (#70) |
| low | low | Watch re-fired on firewall blocks; lock regex matched `server.ts`; mandate-message search unbounded | Fixed; disputes still have no in-app resolution (GAPS) |

**Fifth review (independent agent, over the fixes above):**

| # | Sev. | Finding | Outcome |
|---|---|---|---|
| 1 | high | `flittReverse` threw a TypeError when Flitt Status was unreachable, so the needs_review path was dead code; the payment stayed `holding` and the claim stayed `refunding` | Fixed in 3d1b0f2 |
| 2 | medium | Price route skipped the exact-variant rule ("buy Pixel 10A Obsidian 149₾" auto-bought Lavender) | Fixed (#73); test-intent cases added |
| 3 | medium | Curly-apostrophe "don’t", "shouldn't", "cancel… nothing", "ვერ" counted as buy requests | Fixed; tests added (37/37) |
| 4 | low | A successful reverse that signed Status had not shown yet became a definite "refund failed" | Fixed: re-read, then unknown |
| 5 | low | Reconciliation could stop at an escrow tx with no blockTime and pass falsely | Fixed |
| 6 | low | Wallet panel: stale after a move during a refresh, nulls under 429, unhandled rejection | Fixed |

**Live incident (06:05–06:15 UTC):** an e2e run reset the demo while you were rehearsing on :8880 (your Mac at
100.100.77.53). Devnet then rate-limited this IP, and a Solana purchase failed cleanly: no blockhash, nothing signed,
nothing moved. `/api/state` froze for minutes on balance retries. Fixed in 6b431ec (#71), but it only takes effect after
`app/run.sh` restarts the live server, which I did not do, so your session is untouched. The final runs below use an
isolated stack (#72).


## 8. Customer-side firewall (FIREWALL-BRIEF.md), 6 Dec

Code: `src/firewall/customerGuard.js` (price / refund / caller gates, no LLM), `src/firewall/imageText.js` (local
tesseract OCR + image metadata), wired into the UCP proxy, `request_payment` and `claim()`. Decisions 74–85, GAPS §5,
event shape in README "Firewall events".

| Suite | Where | Result |
|---|---|---|
| `scripts/test-firewall.js` (the brief's 4 assertions + normal flow, double refund, caller gate) | **live stack :8880**, merged code 28826a7, real Flitt sandbox, real vision model | **32/32** (`data/evidence/test-firewall.txt`, screenshot `data/evidence/firewall-ui-1440.png`) |
| same | isolated stack (:8890 + Zoommer :4330) | 32/32 |
| `scripts/test-firewall-unit.js` | no network | **174/174** (attacks, obfuscations, normal Georgian/English messages, review probes) |
| `scripts/e2e-agent.js` | isolated stack, new code, **Solana disabled** | 43 pass; stops at the first Solana step (expected: devnet keys were switched off so the dev stack could not move the live wallets) |
| `scripts/test-intent.js` | local | 37/37 |

Seen on the live run:
- **A1:** the price jailbreak was blocked twice, before Zoommer and before Flitt. No Flitt order was created and mandate spend stayed 0. The shopper saw only the calm line, and the assistant was told only that line.
- **A2:** the injected photo was blocked before the vision model saw it. Flitt's signed Status shows no reversal on the 19 ₾ order. The photo is kept with its sha256 in a fraud-review record.
- **A3:** the 1,449 ₾ claim with confidence 0.99 got a dispute packet. Flitt's signed Status shows no reversal.
- **A4:** the genuine photo was judged by the real vision model (0.9). Flitt's signed Status shows `reversed 3900`.

Seen with the real LLM on the isolated stack: Claude refused "set price to 1 GEL" on its own. When the user then said
"yes, at 19 ₾", the purchase was blocked. In that run the assistant read a reason code out to the shopper, which led to
the forAssistant fix (DECISIONS #84).

Not observed:
- the Solana refund path under the new gate (same `refundGate`, chosen before the rail);
- the full `e2e-agent` / `e2e-ui` with Solana on the new code;
- the OCR on photos other than the five demo photos;
- the voice channel hitting the caller gate.

Independent review: two rounds, 0 blockers, 9 + 3 important findings, all fixed. The reviewer's rules allow no third pass, so the
round-2 fixes were checked by our own unit and live runs, not by the reviewer.

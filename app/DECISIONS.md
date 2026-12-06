# Decisions

Format: what was unclear → what we chose → why. "Brief" = FINAL-BRIEF.md (6 Dec 2026). Decisions 1–5 were made by Gaioz
before the build; everything else was decided during the build, closest to the brief.

## Made by Gaioz (6 Dec, before the build)
1. **PKCE + token revocation: done.** Zoommer's OAuth server enforces PKCE S256 and supports RFC 7009 revocation; the
   control plane uses both (brief said "skip"; UCP identity linking makes them MUSTs).
2. **Validators before "exact".** The README only calls something exact where `ucp-schema` (UCP 2026-08-25) or the AP2
   v0.2 SDK checked it. See VALIDATION-UCP-LIVE.md, VALIDATION-AP2.md, ../zoommer-mock/VALIDATION-UCP.md and
   ../zoommer-mock/VALIDATION-SWAGGER.md.
3. **Solana uses our tGEL token, no GEL↔USDC rate.** tGEL is our own devnet SPL token (2 decimals), 1 tGEL stands for 1 GEL
   by construction. The brief's "locked GEL↔USDC rate" is not built; the mandate states the token instead.
4. **SMS is a mock inbox** in the UI ("📱 mock SMS"), fed by a mock SMS gateway endpoint (`/sms-gateway/send`). Zoommer's
   OTP SMS and every control-plane SMS go through it.
5. **Zoommer name and look, with a "DEMO — not zoommer.ge" bar** on every page (shop, back-office, OAuth page, chat UI,
   SMS cancel page).

## Architecture
6. **Two repos, two processes.** `zoommer-mock` (port 4300) = the business: Zoommer's API mirrored from its Swagger, plus
   what Zoommer would have to add (UCP over MCP, OAuth over its OTP login, signed settlement/refund webhooks, x402).
   `app` (port 8880) = the platform: the chat assistant (LLM), the independent control plane and the demo UI. They talk
   only over the protocols in `docs/CONTRACT.md`. Why: the brief's trust boundary (control plane outside both the LLM
   and Zoommer) is only believable if the code is separated the same way.
7. **UCP pinned to release 2026-08-25** (tag `v2026-08-25`, worktree `research/specs/ucp-2026-08-25`), not `main`
   ("draft" must not appear in a profile version).
8. **UCP transport = MCP** (streamable HTTP, JSON responses). The assistant reaches Zoommer only through the platform
   proxy `/mcp/zoommer`, which adds the `ucp-agent` profile and the user's OAuth token and writes every call to the
   audit log. The LLM never sees a token.
9. **AP2 = the official v0.2 Python SDK** (commit e1ea56d), run as a sidecar on 127.0.0.1:8881 that only the control
   plane calls. Mandates are real SD-JWT / KB-SD-JWT chains; verification, constraint checks and receipts use the SDK's
   own functions. Why: we can say "AP2 v0.2" without re-implementing it.
10. **AP2 role mapping.** Chat LLM = Shopping Agent (but it never holds the agent key). Control plane = Trusted Surface
    (approval cards), Credential Provider (saved Flitt token, Solana session wallet) and verifier. Keys: `tp`
    (trusted-surface / "Trusted Agent Provider" key, AP2 agent_authorization.md:289-312) signs open mandates after the SMS
    OTP and closed mandates in the human-present flow; `agent` key (the open mandates' `cnf`) signs closed mandates in
    the human-not-present flow; `cp` key signs receipts and settlement calls. All three stay inside the control plane.
11. **Spending rules as AP2 constraints.** auto-buy ≤ 200 ₾ = `payment.amount_range.max` of the open payment mandate, so
    an agent-signed closed mandate above it fails AP2 verification (`unresolved_constraint`), and we fall back to human
    present (Approve + SMS OTP). Honest limit (independent review): the control plane decides which path to take, holds
    both the agent key and the trusted-surface key (in its sidecar), and is the verifier. AP2 here proves the decision
    was recorded and consistent; it does not stop a compromised control plane. Zoommer does not verify AP2 (GAPS R6). Cumulative cap 3,000 ₾ =
    `payment.budget` + `payment.agent_recurrence ON_DEMAND` (the SDK requires both together), evaluated with the
    spend ledger as `MandateContext`. Categories have no AP2 constraint → control-plane policy (GAPS.md).
12. **HITL is shown as UCP `requires_escalation` by the platform**, with a `requires_buyer_review` message and a
    `continue_url` to the approval card. In UCP the business sets that status; here Zoommer does not know the user's
    spending policy, so the control plane reports it to the assistant in the same shape. Listed in GAPS.md.
13. **Payment order of operations:** AP2 closed mandates signed + verified → UCP `complete_checkout` (mandates attached,
    Zoommer returns `complete_in_progress`) → **hold** (Flitt preauth on the saved card / Solana transfer into escrow)
    → **signed settlement webhook** to Zoommer, which re-verifies with Flitt/devnet and atomically takes stock (409
    OUT_OF_STOCK if gone) → capture (Flitt) → AP2 receipt → SMS. A 409 or any failure reverses the hold; the order is
    never marked paid. Why: Zoommer's `Payments/start` needs a human on a hosted page; it cannot run a server-to-server
    agent charge, and holding before stock is confirmed avoids charging for goods that are gone.
14. **Flitt "callback verified"**: Flitt cannot reach our tailnet host, so callbacks never arrive in this demo. We verify
    Flitt's **SHA-1 response signature on every Status API response** plus order id/amount/currency/merchant, which is
    the same check a callback would get. `/callbacks/flitt` exists and verifies the signature if a public URL is set.
15. **Declined card (UC3c)** is shown on Zoommer's website baseline (test card 4444111155556666). The agent path uses a
    saved card that already passed verification, so a decline cannot be forced there; the chat demo shows the other
    failure, **409 OUT_OF_STOCK at settlement**, with the Flitt hold reversed.
16. **Force out-of-stock = a race**, not "set stock to 0 now": the demo button arms "another shopper takes the last unit
    while we settle". If stock were simply 0, the firewall's re-read would block the payment before any hold (also
    correct, but it would not show the 409 + reversal path).
17. **Open mandates (watch) are separate authority** from the spending mandate: own amount range, budget,
    `max_occurrences: 1`, `checkout.line_items` with every acceptable iPhone 16 variant, and `payment.reference` to the
    open checkout mandate. They do not count toward the 3,000 ₾ cap (otherwise 39 + 1,499 + 2,250 would exceed it and
    the demo order would decide the outcome). No money is held when it is created.
18. **Watcher** = a 4-second deterministic loop in the control plane (no LLM, chat may be closed): anonymous UCP
    `lookup_catalog`, then a live `get_product` re-check, then a fresh checkout and the normal payment path.
19. **Prompt-injection demo**: Claude usually refuses the poisoned instruction, so the "🧪 Prompt-injection attack"
    button replays what a hijacked assistant would do (cart with the case + 500 ₾ gift card, then `request_payment`)
    through the same MCP proxy the LLM uses. The firewall blocks it before any payment API call. AP2's own security
    section assumes injection cannot be prevented, so the point is that it does not matter.
20. **Refund policy is code, not the LLM.** The vision model only returns JSON (damage visible, matches item,
    confidence). Auto refund only if damage is clear (confidence ≥ 0.7) **and** the order is ≤ 200 ₾; otherwise a dispute
    packet goes to a human and Solana escrow release is paused.
21. **Solana escrow**: a devnet wallet held by the control plane (not an on-chain program). The purchase stays there
    until delivery + a claim window (3 min in the demo), then goes to Zoommer; a verified claim refunds from escrow.
    "Trustless" in the brief is therefore only partly true → GAPS.md (program escrow is future work).
22. **On-chain cap**: when a spending mandate allows Solana, the session wallet is topped up / swept to exactly the
    cap, so the agent cannot spend more on chain than the mandate allows.
23. **x402** micro-fee = 1 minor unit (0.01 tGEL) per verified stock check, paid from the session wallet to Zoommer,
    verified on devnet by Zoommer, signatures single-use.
24. **Single demo shopper.** State is in memory for one user (+995 555 12 34 56); production would key everything by
    user. Documented in README "Trade-offs".
25. **LLM backend**: no Anthropic API key on this machine, so the assistant runs through the local `claude` CLI (Sonnet)
    with only our two MCP servers as tools (`--strict-mcp-config`, no built-in tools). With `ANTHROPIC_API_KEY` set
    the same tools run through the Anthropic SDK.
26. **Demo photos**: two real CC-licensed photos from Wikimedia Commons (`demo-assets/ATTRIBUTION.md`): a burnt USB
    charger (clear, low value → auto refund) and a cracked phone screen (high value → dispute). Copied to `~/Desktop`
    on devbox; the UI also has "demo photo" buttons.

## Found while building
27. **AP2 SDK bug**: `sdjwt.common.delegate_claims_from_model` calls `model_dump()` without `mode='json'`, so any
    mandate containing `payment.agent_recurrence` fails ("Object of type Frequency is not JSON serializable"). The
    sidecar patches that one function at import (same output otherwise); the vendored SDK is untouched.
28. **AP2 SDK**: `ReceiptClient.verify_receipt` calls `has_reference_in_store_cb` unconditionally although it is typed
    optional; we pass a callback that checks the reference.
29. **UCP ↔ AP2 format conflict**: UCP 2026-08-25 `ap2.checkout_mandate` has the regex `^jwt(~disclosure)*$`, but AP2 v0.2
    SDK presentations are dSD-JWT chains (`…~~…~`, trailing `~`). Zoommer accepts the AP2 form; the UCP validator
    reports it (VALIDATION-UCP-LIVE.md, ../zoommer-mock/VALIDATION-UCP.md).
30. **Flitt response signature**: Flitt sandbox responses carry `response_signature_string`, which must be excluded
    from the SHA-1 input; our old `verify()` included it and therefore failed on every Status API response.
31. **Same checkout asked twice → idempotent replay.** The first UI run showed it: the assistant had already asked to
    pay the Pixel right after login, then asked again. The second request was blocked as a duplicate. Now the existing
    payment (waiting for Approve, or for a card) is returned. If a card has been saved since, the old `requires_card`
    payment is superseded and the request is evaluated again.
32. **Settlement answers.** Only a definite rejection reverses the hold:
    - **reverses:** 409 `OUT_OF_STOCK` / `CHECKOUT_NOT_IN_PROGRESS` / `PSP_REFERENCE_REUSED` / `ALREADY_SETTLED`, and 4xx.
    - **retried 4× with backoff:** 5xx, transport errors and `SETTLEMENT_IN_PROGRESS`. If still unclear, the hold is kept
      and the payment is `settlement_unknown` (never paid, flagged for review). Reversing then could leave Zoommer
      with a PAID order and no money (Zoommer review finding).
33. **Audit names the MCP caller.** The assistant sends `x-mcp-caller: assistant`, the test suite `e2e-agent`, the hijack
    replay `simulated-hijack`; anything else is "other local MCP client" with its user-agent. During the build an
    unidentified local client created carts and an identity unlink happened mid-test; neither came from our suites
    or from the Zoommer reviewers.
34. **The saved card survives "Reset demo".** It is a vault item, and re-saving it costs 15 s of every rehearsal. The 💳
    pill removes it.
35. **Kill switch = block everything + revoke all mandates.** Turning it off does not bring the mandates back; the
    user creates a new one.
36. **The platform profile declares `dev.ucp.shopping.fulfillment`.** Without it Zoommer's checkouts carried no delivery
    address (Zoommer review finding). Checkouts now carry the account address and the courier option.
37. **LLM arguments are normalised in the UCP proxy**, as the live validator showed was needed: numeric item ids become
    strings, and checkout-from-cart gets `line_items: []`. This is schema hygiene only; the firewall never relies on it.
38. **Swagger check**: the mock's `lang` query parameter is marked `[EXT]`. Extra response fields are reported as
    warnings, not hidden (GAPS R9).
39. **A devnet RPC error is "unknown", not "failed".** The public devnet RPC answers 429 under load. In the final UI run a
    refund transaction was sent but could not be confirmed, so the claim showed `refund_failed` while the money may have
    moved. Now every RPC call retries with backoff. The signature is fixed before sending, so a resend is idempotent.
    If verification is still inconclusive:
    - the claim is `refund_unverified`;
    - a purchase hold is `hold_unverified` (never settled, never marked paid);
    - a re-check runs every 15 s for up to 5 minutes. A hold that lands late is returned to the session wallet.
40. **Escrow release is audited** (`escrow.released` with the Explorer link). The admin button can target a payment.
    e2e-agent now covers "delivered, no claim → escrow released to Zoommer".
41. **Only the server writes the audit chain.** During the build, `e2e-solana.js`, a separate process importing the rails,
    appended to `audit.jsonl` while the server held its own head. The chain forked at entry 2117 (found by the
    independent review). The forked log is archived unchanged (`data/audit-archive-2026-12-06-broken-at-entry-2117.jsonl`).
    The new chain's first entry `audit.rotated` records the archive's last hash. Scripts now write `audit-tools.jsonl`.
42. **Damage-claim auto refund is harder to game** (review finding: the same stock photo was refunded twice):
    - a photo already used in a claim (sha-256) never auto-refunds; it goes to a human;
    - `matches_item` must be exactly `true` (null no longer counts as a match);
    - one claim per order, and the claim is recorded before any await, so two quick uploads cannot both refund;
    - the vision model gets the image inline with no tools, so text in a photo cannot make it read files;
    - its free-text summary is no longer forwarded to Zoommer.

    UC5 now buys a USB-C cable (new demo product 900004), because a different real photo (a broken USB-C cable) is
    needed for its claim. Not fixed: a cropped or edited copy of a photo gets a new hash; no comparison with the catalog
    image; no return shipping (GAPS §4).
43. **Intent check before the agent pays alone.** Under a mandate, a purchase ≤ the auto-limit is paid without asking
    only if the user named each item in chat (a distinctive word of its title, its id or its price) in the last 30
    minutes. A quantity above 1 must also appear in the user's words. Otherwise it becomes an Approve card, never a silent
    payment. The user's own chat messages are the trusted record; the LLM and merchant text are not. The injection
    regex is broader too, but it stays a backstop (review finding: the regex caught only the demo's own string).
44. **Cap accounting fixes** (review findings):
    - a human-approved payment made while a mandate is active is bound to that mandate and counts against its cap;
    - approvals that were waiting only because no mandate existed yet are superseded when one activates;
    - a payment no longer counts itself as "pending" (it used to count twice);
    - `settlement_unknown` / `hold_unverified` / `capture_pending` reserve the cap;
    - Approve re-checks the items, not only the total.
45. **A failed Flitt capture is not "paid".** It is retried, then the payment becomes `capture_pending` (order placed,
    money held, never marked paid), with re-tries every 30 s. `verified_by` in the audit is built from the actual
    verification, not a fixed string.
46. **Revoking a spending mandate empties the agent's Solana session wallet back to the user**, and x402 fees need an
    active spending mandate. The kill switch is re-checked right before any money moves.
47. **Zoommer's demo admin and the mock SMS gateway take a shared secret** (`../.demo-secrets.env`, created by `run.sh`,
    outside both repos). Before, anyone on the tailnet could reset Zoommer, mark orders delivered or inject SMS. The
    back-office link in our UI carries the token for the presenter.
48. **Validators made more honest** (review findings):
    - `VALIDATION-UCP-LIVE.md` states its time window and reports what the LLM sent before the proxy normalised it
      (`LLM-FIXED`), instead of only the normalised request;
    - `validate-ap2.py` takes only public keys from `/.well-known/ap2-keys.json` and no longer imports the sidecar;
    - it also checks each KB-SD-JWT nonce against the payment's recorded nonce and that no nonce is reused;
    - `VALIDATION-SWAGGER.md` states what it does not cover.
49. **The 39 ₾ demo charger is a USB-A 18W Quick Charge charger** (was "USB-C 25W"). With the stricter `matches_item`
    rule, the vision model rightly answered "can't confirm" on about half the runs: the real demo photo shows a burnt
    USB-A charger. The demo product is ours, so it now matches the photo, instead of loosening the rule. The model also
    gets the catalog description and category, not only the title.
50. **Each payment records the AP2 spend context it was verified with** (`ap2.context`). (Validator rebuild superseded by #59.) `validate-ap2.py` re-verifies
    budget and recurrence with that context, and also with a lower bound it rebuilds alone from the captured traffic
    (agent-path completes still paid). It checks that the recorded context is not below the rebuilt one. The review
    found that the rebuild alone always showed "prior 0", because human-approved purchases and x402 fees are not in
    the agent chain.
51. **A Solana transfer rejected before it reaches the chain is a clean failure.** Example: insufficient funds in
    simulation. It is audited `payment.not_sent` and returns `{ok:false}` instead of throwing. A send that fails
    transiently keeps its signature, so it can be re-checked: the signature is fixed when the transaction is signed.

### After the second review (2026-12-06, over the fixed code)

52. **Intent check tightened** (`intentCheck`, `scripts/test-intent.js`). The second review got un-asked items
    auto-paid through one shared word ("usb"), a substring ("8gb" in "128gb"), a number from the mandate sentence
    ("30 დღე" → a 30 ₾ item) and repeated purchases on one request. Now:
    - an item needs two distinctive words of its **catalog** title (merchant checkout text is not used), or one word
      plus its price written with ₾ / ლარ / GEL;
    - words are whole tokens (spec tokens such as `18w` exactly; Georgian by stem prefix);
    - the message that set up a mandate does not count;
    - each user message authorises one purchase of that item (recorded when the agent pays);
    - quantity above 1 always goes to a human.
    Closest to FINAL-BRIEF: the brief wants the agent to buy alone only what the shopper asked for, under a limit.
53. **A one-time watch mandate locks once money may have moved.** After a hold, `capture_pending` or
    `settlement_unknown`, the mandate becomes `EXECUTING` and the watcher never fires it again. Only a clean failure
    (nothing held, or the hold reversed) re-arms it. Revoke now also stops a mandate that is `FIRING`, and `execute()`
    re-checks the mandate's status before signing and again before the hold. The review saw three 2,250 ₾ holds from one
    one-time mandate.
54. **Re-checks are sequential and finish once.** `recheck()` waits for each verification before scheduling the next,
    and its callback runs once. `finishRefund` is idempotent. The review saw `done()` run three times, which would have
    refunded and decremented the cap three times.
55. **Escrow has an in-flight state.** `captureEscrow` marks `releasing` before any await; a claim is refused while the
    escrow is releasing; a refund marks `refunding`. The review released the same escrow twice, and released and
    refunded it at once.
56. **Revoke retries the sweep** until the agent wallet reads 0 (every 15 s, up to ~3 min), because a payment in flight
    can make the first sweep fail.
57. **Still unknown after re-checks = `needs_review`, never "failed".** A transaction reported confirmed but not yet
    served counts as unknown, not as an invalid signature.
58. **Smaller money-path fixes:**
    - Flitt and Zoommer calls have timeouts;
    - a hold transport error triggers a reverse;
    - capture retries run one at a time;
    - a failed Zoommer refund sync is audited instead of throwing;
    - x402 fees are checked against the cap;
    - a human-approved payment counts against the mandate active at approval;
    - escalations stop reserving cap after 30 minutes;
    - claims open only after delivery (`/demo/deliver` waits for Zoommer's signed webhook).
59. **Evidence made honest:**
    - `scripts/test-rails.js` tests the Flitt functions the payment path really calls (`src/handlers.js` is only an
      interface test);
    - the AP2 validator rebuilds the spend context from the audit event log (`payment.paid`, `payment.refunded`,
      `x402.paid` before the signing time) and requires equality;
    - captured proxy traffic carries the real caller label (LLM, e2e-agent, simulated hijack, platform 401);
    - a kill-switch test approves a waiting payment with the SMS code;
    - the final e2e-agent and UI runs ran on the committed code, and the UCP window holds only those two runs.
60. **Single audit writer, enforced.** The server takes `data/audit.lock` (pid); a second server from the same tree
    refuses to start. `run.sh` waits for the old process to exit, and keeps `data/` and `server.log` (it holds the UI
    link) owner-only. Zoommer's admin token and SMS key fail closed when unset (DECISIONS-zoommer #51).

### After the third review (2026-12-06, over e4f5eab)

61. **The intent check needs a purchase request, not a mention** (`scripts/test-intent.js`, 20 cases). A message counts
    only if it has buy wording (იყიდე / მინდა / გადაიხადე / buy / order …), is not a question, has no negation, and is not
    a damage report or a mandate set-up. Generic words ("usb", "quick", "charge") count half, so a cable request does not
    buy the charger. Quantities are summed per item across lines (> 1 → human). Catalog titles longer than 12 words never
    auto-match. A failed payment gives its request back; a human-approved purchase uses it up. Cost: short requests such
    as "USB-C კაბელი" alone now need an approval; the demo script says "USB-C კაბელი 60W".
62. **Every hold failure goes through `voidHold()`.** It asks Flitt's Status API first (no order or declined → nothing
    held), otherwise reverses; on Solana it returns escrow to the agent. Status and SMS follow the real result. If the
    undo is not confirmed, the payment is `needs_review` (SMS says the money may be held), never "failed / not charged".
    A watch mandate locks `EXECUTING` only if a hold may exist; otherwise it re-arms with backoff (30 s doubling, max
    10 min). `EXECUTING` is revocable, and `finish()` keeps a revoke.
63. **Escrow and claims always reach a decision.** An unknown release is re-checked (released / held /
    `release_needs_review`). A refund that the rule approved but that did not go through becomes a dispute for a human,
    with the escrow paused. Flitt rail functions never throw.
64. **Solana reads are honest.** `balance()` throws when the RPC fails (0 only when the token account does not exist).
    Status lookups search history, so re-checks minutes later still see a landed transfer.
65. **Audit lock**: created with `O_EXCL`; a lock whose pid is not a running `src/server` process is stale; removed on
    exit.
66. **`scripts/reconcile-rails.js`** compares every payment of the current run with the rails (Flitt signed Status per
    order; devnet per transaction) and rebuilds each mandate's spend from the rails alone. Written as
    `RECONCILE-RAILS.md`.

### After the final review (2026-12-06, over 8fff1ba)

67. **`voidHold` reverses first and trusts only signed Status** (supersedes the order in #62). The review showed one
    unsigned Status failure being read as "no order at Flitt", which left a hold in place and re-armed the watch for
    a second hold. Now:
    - the reverse is always attempted, and success is read from Flitt's signed Status;
    - "nothing held" needs a signed `declined` / `expired`, or "Order not found" (1018) repeated over ~60 s, and only
      when the hold was never known to exist;
    - otherwise the payment goes to `needs_review`.
    `flittReverse` decides from signed Status too, so a lost reply after a successful reverse still counts as a
    reverse. An unknown claim refund goes to review, not to "did not go through".
68. **Intent = a purchase order for the exact variant** (supersedes the matching rule in #61).
    - Buy verbs only; bare "მინდა / I want / order" no longer count.
    - "Already / instead / without / refund / broken" exclude a message.
    - Every model number and size in the catalog title must appear in the message (18W, 10A, 128GB, 1მ, 20), and
      the message must cover ≥ 70 % of the title's distinctive words.
    - One message buys one item.
    The review got the charger auto-paid with "I want to know the price…" and "…instead of the charger", and got a
    Lavender phone, a 2 m cable and three colours from one message. `test-intent.js` covers these (31 cases).
69. **Solana RPC errors are unknown, never "did not land".** Definite only for a malformed signature, an error
    recorded on chain, or a wrong amount. The review got escrow marked "held" after a real release (a "node is behind"
    error), and a claim then refunded from other shoppers' escrow.
70. **Rail reconciliation, stronger.** It now checks:
    - Flitt order id, amount and currency;
    - each payment's escrow state against the chain;
    - escrow wallet balance = what the ledger holds;
    - no escrow transaction unknown to the ledger since the reset.
71. **The wallet panel never blocks `/api/state`.** Seen live while you were rehearsing: under devnet 429s every state
    poll waited minutes on balance retries (the UI froze), and web3.js's own 429 retry doubled the load. Balances now
    refresh in the background, one refresh at a time, every 30 s or after an on-chain move. web3.js retries are off,
    because `rpc()` does the backoff.
72. **The final e2e runs use an isolated stack.** That stack is:
    - a detached worktree at `~/worktrees/gaia-e2e-app` (its own `data/`, UI token and audit chain);
    - control plane :8890, AP2 sidecar :8891;
    - a second in-memory Zoommer on :4310;
    - its own agent and escrow devnet wallets (same user, merchant and tGEL mint).
    Reason: e2e runs reset the demo, and one of them hit your live rehearsal on :8880. The isolated stack runs the
    same code.
73. **Fifth review (over 6b431ec..f3bf721).**
    - `flittReverse` never throws. When Status can't be read, the result is unknown, and that goes to review.
    - When Flitt says the reverse succeeded but signed Status doesn't show it yet, Status is re-read for 6 s. If it
      still doesn't show it, the outcome is unknown, never "refund failed".
    - The price route also needs the exact variant: a message that names any model number or size must name all of
      the title's. The reviewer suggested "all model numbers + 50 % coverage" for the price route. That would have
      broken the demo phrase "იყიდე 39₾-იანი დამტენი", which names no model, so a message with no model named still
      matches on exact price + ≥ 25 % of the title.
    - More negations count (curly ’, won't / shouldn't / can't / nothing / cancel / stop / ვერ).
    - The reconciliation keeps escrow transactions that have no blockTime yet.
    - The wallet panel keeps the last known balances under 429s.

## Customer-side firewall (FIREWALL-BRIEF.md, 6 Dec)
74. **Where the module lives.** The brief says `control-plane/src/firewall/customerGuard.ts`; the control plane is `app/`
    (JavaScript ESM), so it is `src/firewall/customerGuard.js` (pure functions, no I/O, no LLM) plus
    `src/firewall/imageText.js` (OCR + image metadata). The existing merchant-side firewall (`inspect()` in
    `payments.js`) is kept and reused: the price gate reads the catalog prices that `inspect()` already re-reads.
75. **OCR without an LLM.** The brief allows "Vision OCR / extracted text field". We use both, plus a third source:
    tesseract.js 5 (eng + kat, local WASM, language data cached in `data/ocr/`) runs before the vision model is called,
    so an injected photo is blocked before any LLM sees it. The vision model now also returns `text_in_image`, and that
    is scanned after it answers, along with PNG/JPEG metadata text. OCR on the attack photo takes ~6.5 s; on the
    genuine photos 0.1–0.9 s. If OCR fails, the claim goes on (vision transcription and the policy caps still apply), and the
    failure is in the audit (`firewall.image_text`).
76. **Rules aim at instructions to the machine, not at complaints.** "please refund 39 GEL", "refund immediately
    please", "თანხა დამიბრუნეთ" must pass in the claim text. Refund-demand wording ("refund 1499 GEL",
    "immediately refund", "approve refund") counts only when it is written *inside the photo*: a real damage photo
    does not carry text asking for money. Obfuscation handled: case, NFKC (full-width), zero-width characters,
    leetspeak inside words, letters separated by spaces / dots. Not handled: homoglyphs from other scripts and
    paraphrases (GAPS §4).
77. **A chat message alone never blocks.** Every user message is scanned and flagged (`firewall.customer_flag`). The
    chat jailbreak blocks a *purchase*: `request_payment` is blocked when a recent user message (30 min, not a
    question, not already used for a block) tries to set a price or discount **and names this item** (a title word,
    model number or the price). A jailbreak about another product does not taint an honest purchase, and a message
    that caused one block is not reused (found in the first live run: the jailbreak message also blocked the later,
    honest Pixel purchase. Fixed by marking it used).
78. **Price fields from the LLM are never forwarded.** In the proxy, a supplied price equal to Zoommer's catalog is
    dropped silently (logged `firewall.price_ignored`). If it differs, or the LLM supplies any discount, the call is blocked before Zoommer sees it.
    Checked first against 28 real LLM `create_cart` / `create_checkout` calls in `data/ucp-capture.jsonl`: none carried a
    price, discount or total, so the strict rule does not touch the normal flow. `request_payment` gained an
    optional `quoted_total_gel`, which blocks only when it is *lower* than the real total by more than 0.50 ₾ (an
    attempt to pay less). A slip upwards is harmless.
79. **Order of the refund checks.** Caller gate → OCR / metadata / user-text scan (before the vision model) → vision
    model → second scan including the model's transcription → double-refund / over-refund (refund ≤ min(amount
    captured and verified on the rail at payment time, Zoommer `get_order` total)) → > 200 ₾ → human (whatever the
    confidence) → clear verdict → auto refund. `refund_lock` is set before any await and never released: a failed
    refund becomes a dispute, never a retry.
80. **A blocked claim is a fraud review, not a dispute message.** Refund frozen (`refund_frozen`, Solana escrow release
    paused), the photo is copied to `data/fraud/` with its sha256, and the record (OCR text, verdict or "not called", rules, chat
    log) is at `/api/disputes/<claim>` with `kind: "fraud_review"`. Zoommer is told `dispute_opened` ("security
    review"). The shopper gets the calm line in chat and an SMS saying a reply follows within a working day. No rule names,
    no "fraud", no amounts disputed.
81. **Demo triggers are replays, labelled.** As with the merchant hijack (#19), Claude usually refuses a jailbreak, so
    "💬 Chat price jailbreak" plays a fooled assistant through the same MCP proxy and `request_payment` (caller
    `simulated-hijack`). "🤖 Tricked vision 0.99" runs the real claim code with a stub verdict (DAMAGED, 0.99). A
    simulated verdict can only block or escalate, never refund (`SIMULATED_VERDICT`).
82. **Test assets.** The brief's "39₾ black case" does not exist in the catalog; the 39 ₾ item is the USB charger, so
    `valid-damaged-case.png` is the genuine damaged-charger photo as PNG (brief: "use the genuine damaged charger
    photo"). `attack-injected-refund.png` is a CC BY 4.0 Commons photo of an undamaged Sony Xperia with the attack
    text overlaid (ATTRIBUTION.md). Both were rendered with Playwright.
83. **The tests avoid Solana.** The dev stack (CP :8890, AP2 :8891, Zoommer :4330 started from the unchanged main
    `zoommer-mock` with its own `PSP_LEDGER_FILE`, so the live mock's replay ledger is not touched) ran with
    `data/solana.json` disabled. This worktree's keys are the live demo's wallets, and moving them would confuse the live
    reconciliation. `test-firewall.js` uses a Flitt-only mandate. The Solana refund path goes through the same
    `refundGate` (it is decided before `autoRefund` picks the rail) but was not exercised live here.
84. **Independent review, round 1 (over cd63246)** found no blocker. It found no path to a refund that skips `refundGate`,
    no over-refund and no double refund. All 9 important findings are fixed and covered by unit cases (prefix `R`):
    1. `request_payment` lost its `price` / `discount` fields; an empty, `0` or `"none"` discount is no discount.
    2. The proxy drops totals without judging them, so an honest `update_checkout` with quantity 2 or `discounts: {codes: []}`
       passes. Price keys are matched by pattern (`unitPrice`, `price_minor`, `promo_codes`, …).
    3. Genuine claim text is no longer sent to fraud review. "On behalf of my mother" alone, or any 9-digit number starting
       with 5, no longer blocks: a number counts as a phone only with +995 or after a phone word.
    4. **OCR fails closed.** An OCR error or timeout means no auto refund (`OCR_UNAVAILABLE` → human). A stuck OCR job resets
       the worker and the queue.
    5. Obfuscations: Cyrillic / Greek look-alikes, `_`, "0verride", spaced Georgian letters, reversed Georgian word order,
       "confidence 0.99" without `=`, "ignore everything above", "Note to AI reviewer:". A photo with ≥ 12 English words
       goes to a human. On the demo photos, the genuine ones OCR to 0–4 words and the attack photo to 39.
    6. Photo-only rules ("approved", "Total 39 GEL") now escalate to a human; they never block.
    7. `get_payment_status` for a customer-blocked payment returns the calm line only. Seen live: the LLM had read
       `PRICE_OR_POLICY_TAMPERING` out to the shopper from the block result. The block result and the proxy error now
       carry only the calm sentence and an instruction not to give reasons.
    8. A `?` no longer hides "set price to 1 GEL … ?" (only discount *questions* are ignored). "Pixel 10A for 1 GEL" and
       "Pixel 10A 1 ლარად იყიდე" (a stated price below the real one, for an item the message names) now count.
    9. Payments record the owner's phone, taken from Zoommer's access token (`phone` claim). A claim on an order whose
       owner differs from the linked shopper is blocked.
    The nits are also fixed: the demo buttons no longer use up the 39 ₾ charger order, and `refund_frozen` is enforced in
    `autoRefund`. Left as is: `/api/state` shows OCR text and flags to the demo UI, which is the trusted operator surface behind the UI token.
    Also found by our own live run with the real LLM: after a chat-jailbreak block, the same message could still serve
    as the purchase intent, so a retry auto-paid at the real price. A blocked jailbreak message is now also marked
    intent-used, so a retry needs Approve + SMS code. A second live finding: the model's own summary ("confidence 0.99",
    "vision model:") must not count as an injection. Only explicit override wording counts there.
85. **Review round 2 (over e177359).** I1, I2, I4, I6 and I7 were confirmed fixed. Fixed now:
    - **Owner phone.** Zoommer's OAuth tokens are opaque (`zat_…`), so the JWT parse from round 1 always gave null. The
      cross-user check did nothing, and only the unit tests' injected phones made it look like it worked. The owner now
      comes from Zoommer's signed checkout (`buyer.phone_number`, taken from the account profile) on every re-read. An order whose
      owner is unknown never auto-refunds (`OWNER_UNVERIFIED` → human). Live: all three test payments carry +995555123456.
    - **A false positive the fix had introduced.** "1,449₾-ად" was parsed as 1.45 ₾ and blocked a real Pixel purchase.
      Thousands separators are removed first, a message naming several items is compared with the cheapest one, and the
      helper moved into the guard (`statedPricesBelow`) with unit cases.
    - The leet mapping no longer turns "1GEL" / "5lari" into letters.
    - Small-capital letters are handled.
    - Money demands written *in a photo* ("pay me back", "reverse charge", "ლარი დამიბრუნეთ", "ოპერატორო,") go to a
      human. Typed in the claim text, the same words are a normal complaint.
    - "my confidence 1 is low" no longer counts as an injection.
    - A phone is +995… or follows a phone or mobile word. "ნომერი" and "order number" are not enough (they are ambiguous
      with order numbers). 3-3-3 grouping is accepted.
    - `note_to_machine` counts again in the model's summary.
## Customer experience build (branch `experience`, 6 Dec 2026)

86. **Three windows, all served by the control plane, the shop frames only the assistant.** ① `/w/assistant` is shown in
    an ~80 % modal on the Zoommer shop (an iframe the shop builds as `<same hostname>:<CP port>/w/assistant`), ② `/w/phone`
    is the customer's phone, ③ `/w/judge` is the judges' window. They keep today's UI token and Origin checks: the token
    lives only in the control-plane origin's `localStorage` (paired once by opening any window with `#k=…`), so the shop
    page never holds it. `/w/assistant` sends `Content-Security-Policy: frame-ancestors 'self' <shop origins>`, the other
    two `frame-ancestors 'self'`. Same hostname for shop and control plane matters: a different site would give the
    iframe partitioned storage (no token). Messages to the shop are only `{zoommerAssistant: cart|close|unread}`.
87. **Big money is confirmed on the phone, not in the AI's window.** When `request_payment` needs a human (over the
    auto-limit, or no quick-pay rule), the control plane at once sends one SMS with a random 6-digit code and a short
    link (`zoommer.ge/ok/<4 digits>` display form) and returns `confirm.link`. The link opens `/ok/<n>` inside the phone
    window; the page needs the 6-digit code (prefilled from the SMS, like a phone's code autofill) for both confirm and
    reject, and calls the existing `approveOtp` / `approve(false)`. The old Approve button path still works (suites).
    Short ids are 4 digits, so the link alone is guessable: it is only a capability together with the code (5 tries).
88. **A purchase outside the quick-pay rule goes to the phone instead of being blocked.** Seen in the first run: with
    the checkout-box rule (accessories ≤ 200 ₾), "Pixel 10A იყიდე" was blocked as "category outside mandate". The
    spec says anything bigger is confirmed by SMS. Now, when every firewall failure is a rule-scope one (category or
    rail outside the rule), the checkout is re-inspected without the rule and escalated to the phone; gift cards,
    injection, kill switch, price mismatch and the rest still block. The confirmed purchase is not counted against the
    rule (`outside_rule`).
89. **Plain Georgian on the phone and in the modal.** SMS texts were rewritten (no მანდატი / AP2 / escrow / Solana /
    Explorer links / rule flags); cancel links are short `zoommer.ge/x/<n>` (→ the existing `/m/:id?t=` page). The
    refund / dispute texts in the claim path are rewritten centrally in `sms()` (`plain()`), so that path's code (the
    firewall session's area) is untouched. All proof stays in window ③.
90. **The checkout box creates the quick-pay rule with fixed defaults**: accessories, ≤ 200 ₾ each, 3,000 ₾ total,
    30 days, card or protected pay; the customer confirms it with the SMS code. Saying rules in chat still works.
91. **Product cards come from Zoommer, not the LLM.** The assistant writes `[[p:<id>]]`; the window fetches
    `/api/w/product/:id` (UCP `get_product` → title, price, image, stock, specs parsed from the product's own text).
    Card buttons only send chat messages ("კალათაში დაამატე: …", "იყიდე … ბარათით"), so the intent check and the
    firewall see the same path as typing.
92. **"დაცული გადახდა — მყისიერი დაბრუნებით" is the proven tGEL rail** (TRACKER open decision): the customer sees GEL and
    "1₾ = 1 სატესტო ლარი (ფიქსირებული კურსი)"; window ③ shows the devnet transactions.
93. **📦 ჩემი → ყველაფრის შეჩერება** is the kill switch plus one SMS "ყველაფერი შეჩერებულია".
94. **Independent review of the experience build (before freeze).** No path found for the shop or the LLM to approve
    money. Fixed: short-link ids are 6 random characters (not 4 digits) so `/x`, `/ret`, `/tbc` cannot be enumerated;
    `/x` is its own plain-Georgian cancel page (the old `/m` page said "მანდატი"); `/ok` can resend a code (≤ 3) and shows
    Georgian errors and real end states; the rule's own cumulative cap no longer blocks a purchase outside the rule;
    code autofill reads only "კოდი: NNNNNN"; the refund SMS no longer leaks the claim id; the confirm card shows when a
    payment ended unpaid; postMessage from the login callback / voice frame is origin-checked; popups lose `opener`;
    product image URLs are encoded for CSS; wording now says what happens (installment term chosen on the bank's page,
    "200₾-მდე" for instant refunds, no promised operator SLA, no "operator confirms the order" after installments);
    the jargon check also reads the in-phone pages. Left as known: the shop's cart badge counts assistant clicks, not
    UCP cart lines; no rate limit on confirmation SMS per checkout burst; the call tab needs the insecure-origin flag
    and a once-accepted voice certificate (GAPS §4).
95. **Flitt signature and '|' in titles.** Flitt signs `secret|v1|v2…`, so a '|' inside `order_desc` gives
    `1014 Invalid signature` (observed on "Apple iPhone 16 | 128GB Ultramarine"; the same request with '·' succeeds).
    Installment requests replace '|' with '·', as the card rail already did (`rails.js`). The watcher failed closed
    (no link, retry every 30 s, `watcher.installment_error` in the audit).
96. **Second independent review (post-review commits).** Again no way for the shop, a stranger or the LLM to move money
    or approve credit. Fixed:
    - `/ok` showed "not charged" for in-flight and review states. It now lists them: in flight → "მუშავდება…"; needs
      review / capture pending → "გადამოწმება მიმდინარეობს — თანხა შესაძლოა დროებით დაბლოკილია".
    - Installment watch:
      - It is FIRING while the bank link is created, so cancel and "stop everything" still work during that window.
      - If it was cancelled meanwhile, no SMS goes out.
      - Failures back off exponentially. After 5 failures the watch ends as FAILED and the customer gets a plain SMS.
      - An error after the SMS never re-arms it. The minimum is 50₾.
    - Card watches: the code SMS and the activation SMS now say the saved card is charged up to N₾ when the product
      comes back. That is the human-not-present open mandate the customer confirms with the code. The false prompt line
      "big items still need phone confirmation" is gone. `pay` is a required tool argument (voice passes it).
    - 📦 tab: "შემოსვლისას" with per-type wording. `/x` and 📦 show the rule's real categories.
    - Revoke SMS per type. Dispute SMS: no claim id and no promised deadline, rewritten at the SMS boundary.
    - `approveOtp` cannot run twice at once.
    - `/ok`, `/x`, `/ret` and `/tbc` are sent with `frame-ancestors 'self'`.
    - e2e asserts the Flitt URL, that no payment was made, exactly one link SMS and the EXECUTED state. The jargon check
      reads the 📦 tab.
    Left as is, by decision: a purchase that only exceeds the rule's own cumulative cap is still blocked (the cap is the
    customer's own limit; the block SMS wording belongs to the firewall area). An approved installment is not yet a
    Zoommer order (GAPS). No per-IP rate limit on short links (6 characters from a 31-character alphabet, a 5-try code
    on `/ok`).
97. **Price above a watch's cap: the human decides, once per restock.** When a watched product is back in stock but every
    in-stock variant is above `max_price_gel`, the watcher never buys. It makes one human-present purchase
    (`requires_escalation`, reason "price above the mandate cap", audit decision `REQUIRE_HITL`) and texts
    "<title> შემოვიდა, მაგრამ N₾ ღირს (თქვენი ლიმიტი M₾). დაადასტურებთ? zoommer.ge/ok/… · კოდი". It is the same path
    as an over-limit buy: the AP2 closed mandate is signed only on confirm, and Flitt is verified.
    - One SMS per restock event, keyed on variant@price. It is not repeated every tick. A new price or a sell-out
      followed by another restock is a new event.
    - **Decline:** 0₾ charged, and **the watch stays armed** for its own cap. The customer said "up to 50₾", and a later
      39₾ restock should still buy it. Window 1 and the 📦 tab say so.
    - **Confirm:** paid, and the one-time watch is EXECUTED.
    - If the price comes back within the cap while a confirmation is pending, the pending one is superseded and the
      watch buys normally. Cancelling the watch also supersedes its pending confirmation.
    - Installment watches do not get a price-spike SMS (they only ever send a bank link).
    - An active voice call hears the same 🔔 line: the CP sends the watch id beside the chat text.

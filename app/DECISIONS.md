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
    on nairos-devbox; the UI also has "demo photo" buttons.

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

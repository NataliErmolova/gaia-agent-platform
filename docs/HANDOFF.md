# Handoff: state of the build (5 Dec 2026, late evening)

Read in this order: FINAL-BRIEF.md (the approved brief — paste from Gaioz), goal.html, this file.

## What exists and is proven (re-run to confirm)
- app/ — payment control plane + agent (Node). Restart: app/run.sh → http://100.80.255.1:8880/#k=<data/ui-token>
  - Tests: scripts/e2e.js (28/28, deterministic, MCP), e2e-money.js (10/10 real Flitt sandbox),
    test-handlers.js (11/11 Flitt contract), e2e-solana.js (12/12 real devnet). Run each on a freshly restarted server.
  - Flitt facts: app/GATES.md. Solana proof links: app/SOLANA-PROOF.md. Wallets/mint: app/data/solana.json (secret, gitignored).
  - Agent: Anthropic SDK if ANTHROPIC_API_KEY in app/.env, else local `claude` CLI with only our MCP servers (works, Georgian).
  - Shared types: app/src/contracts.ts; rails: app/src/handlers.js (UcpPaymentHandler for Flitt + Solana).
  - Currently shops are our own test shops (Alta + iStore data); must move to the Zoommer mock.
- zoommer-mock/ — branch zoommer-flitt (commits 5171fe3, 0545edf). Real zoommer.ge look, swagger routes, real Flitt via
  Payments/start → Payments/result; runs in Herdr tab t58 on :4300. Built by tab t59 (zoommer-flitt); its self-report says
  5 browser checks pass — NOT independently verified yet. Brief: zoommer-mock/BRIEF.md. Swagger: zoommer-mock/zoommer-swagger.json.
- research/specs/ — official UCP (clone of main; pin tag v2026-08-25) and AP2 (v0.2) + full inventories:
  UCP-INVENTORY.md, AP2-INVENTORY.md (file:line citations; not second-reviewed).

## Decisions already made by Gaioz
- Shops: Zoommer (main). No TBC ID. Identity = Zoommer's own OAuth wrapping its phone OTP (Zoommer gap).
- Gaps rule: 1 in swagger → mirror; 2 thin adapter state → ours, labelled; 3 needs shop/PSP/bank → marked extension + GAPS.md.
  Requirements are not changed silently: anything that changes the demo goes to Gaioz.
- "Exact" = validated against the official spec artifacts (ucp-schema validate; AP2 pydantic models/constraint checks).

## Points in FINAL-BRIEF.md to settle with Gaioz before building
1. It says skip PKCE/revocation — UCP identity linking makes PKCE S256 and revocation MUSTs. Either do them (small) or state
   "not UCP-conformant identity" in the README.
2. It says validation scripts last — fine for order of work, but "exact" claims in README need them run before submission.
3. "Locked GEL↔USDC rate": our Solana token is our own tGEL (2 decimals), not USDC. Either drop the rate or explain.
4. "SMS" = a mock SMS inbox in the UI (no real SMS provider) — label as mock.
5. Zoommer name/look in a public repo: Zoommer is a Widgera client — needs OK.

## Deadlines
Main track: 6 Dec 15:00 (video + public repo). Solana track: 6 Dec 23:59 Tbilisi (needs deck PDF + Explorer links).

## Parallel voice session (tab "voice", t5f)
voice/ is built by a separate session and only calls app/ and zoommer-mock/ over HTTP/MCP; it never edits them.
If it needs something from the control plane it writes ../VOICE-NEEDS.md — check that file and add what it asks for when it fits the brief.

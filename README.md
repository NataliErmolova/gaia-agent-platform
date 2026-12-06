# GAIA hackathon 2026 — Zoommer agentic payments (UCP + AP2, Flitt + Solana)

> **Branch `experience` (work in progress, 6 Dec ~12:05 Tbilisi):** the 3-window customer journey — Zoommer site with the
> assistant modal (chat / call / my orders), the customer's phone (plain SMS + confirm/cancel/upload pages), the judges' window.
> How to run: `app/DEMO.md`, section "3-window customer journey". It merges into `develop` once its final test run passes.

A shopping assistant that buys from Zoommer for the user. Every payment goes through an independent control plane:
- **identity:** OAuth with PKCE and an SMS one-time code;
- **AP2 mandates:** spending limits, watch-and-buy, human approval above the limit;
- **a payment firewall:** price re-read, signed merchant data, prompt-injection check, a check against what the user actually asked for in chat;
- **real rails:** Flitt sandbox (preauth → capture / reverse) and Solana devnet (tGEL into escrow, x402 stock check);
- **damage claims:** photo → vision → automatic refund or a dispute for a human;
- **a hash-chained audit log.**

| Folder | What it is |
|---|---|
| `app/` | Control plane + chat UI + AP2 sidecar. **Start with `app/README.md`**, then `app/REPORT.md` (what works, evidence, what was not observed), `app/DEMO.md` (demo script), `app/DECISIONS.md`, `app/GAPS.md` |
| `zoommer-mock/` | Zoommer as a UCP 2026-08-25 merchant (MCP + REST, OAuth AS, order webhooks, x402 stock endpoint, demo back office) |
| `voice/` | Phone-call prototype (Gemini Live) on the same control plane |
| `catalog/` | Real phone catalogs scraped from zoommer.ge (used by `zoommer-mock`), Alta, iStore, Apple City: `<shop>/phones.jsonl` (schema `catalog/SCHEMA.md`) + the scrapers. Raw page dumps are not included (re-run the scrapers) |
| `docs/` | `FINAL-BRIEF.md` (the spec we built to), `HANDOFF.md`, `COMMERCE-FLOW.md`, background and task PDF |
| `research/` | Notes on Flitt, Solana/x402, Georgian shops' assistants, UCP/AP2 inventories |

## Quick start
```sh
./fetch-specs.sh                                    # AP2 SDK + UCP schemas at the pinned versions
(cd zoommer-mock && npm i && HOST=127.0.0.1 CP_BASE_URL=http://127.0.0.1:8880 ./run.sh)   # Zoommer on :4300
cd app && npm i
(cd ap2-sidecar && uv venv --python 3.12 && uv pip install -e ../../AP2/code/sdk/python)
node scripts/setup-solana.js                        # your own devnet wallets + tGEL mint -> data/solana.json (gitignored)
HOST=127.0.0.1 ZOOMMER_URL=http://127.0.0.1:4300 ./run.sh   # control plane + UI on :8880, prints the link with #k=<token>
```
**Notes:**
- **Default host:** the defaults bind to our tailnet IP `100.80.255.1`. Set `HOST`, `ZOOMMER_URL` and `CP_BASE_URL` as above to run locally.
- **Flitt:** uses Flitt's public sandbox test merchant (`1549901` / `test`).
- **Assistant:** uses the local `claude` CLI, or `ANTHROPIC_API_KEY`.
- **Wallets:** `setup-solana.js` creates new devnet wallets. Set Zoommer's `SOLANA_ESCROW`, `SOLANA_MERCHANT` and `SOLANA_MINT` to the addresses in your `app/data/solana.json`.
- **Browser suites** (`e2e-ui.js`, `zoommer-mock/scripts/e2e.mjs`) need Playwright's Chromium. Set `CHROME=<path>`.
- **Secrets never go in git:** `data/`, `.env` and `.demo-secrets.env` are gitignored.

Built on branch `gaia-final` in two local repos; this `develop` branch is a fresh snapshot of both, plus the voice prototype and docs.

**Latest (6 Dec, 11:55 Tbilisi):** `app/` now includes the customer-side firewall (`app/src/firewall/`: price/cart integrity, photo and
text prompt-injection check with OCR, refund caps, caller check; `app/scripts/test-firewall.js` ran 32/32 live on the Flitt sandbox; see
`app/REPORT.md` §8 and `docs/FIREWALL-BRIEF.md`). The OCR downloads its language data on first use (needs internet once).
The 3-window customer UI (`docs/EXPERIENCE-BRIEF.md`, sketch `docs/experience.html`) is being finished and will land here next.

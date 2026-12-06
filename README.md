# Zoommer Agent Pay — a Georgian shopping assistant that cannot overspend

GAIA National AI Hackathon 2026 (Agentic Payments & AI E-commerce) + Superteam Solana track.

**The problem.** Georgians shop with a phone number and an SMS code, and pay by card in GEL. An AI assistant that buys
for them is useful: it can compare phones in Georgian, buy the charger, or reserve a sold-out case. But an LLM must not
hold money:
- merchant text can carry prompt injection;
- a model can overspend, or say "paid" when nothing was paid;
- Georgian card rails have no capped agent tokens (a saved Flitt card token can charge any amount).

**Our answer.** The assistant may only *ask*. An independent **control plane** does the rest:
- it holds the card token and the keys;
- it turns the customer's rules into **AP2 mandates** confirmed by SMS code;
- it re-reads every checkout from the shop over **UCP**;
- it blocks, or sends the decision to the customer's phone;
- it pays and verifies the money itself on **Flitt** (card) or **Solana devnet** (escrow);
- it writes every step to a hash-chained audit log.

> **DEMO.** "Zoommer" is a realistic mock of a Georgian retailer, not zoommer.ge. Its catalog is real zoommer.ge phone
> data, plus a few `(DEMO)` products. Payments are real sandbox / devnet calls: Flitt test merchant and Solana devnet.

## What you see: three windows

| ① Zoommer site + assistant | ② the customer's phone | ③ behind the scenes (judges) |
|---|---|---|
| The shop with a large assistant window: 💬 chat, 📞 call (voice), 📦 my orders. Product cards come from the shop, not from the LLM. Plain Georgian, no jargon. | Plain-Georgian SMS. Short links (`zoommer.ge/ok/…`, `/x/…`, `/ret/…`) open the confirm, cancel and photo-upload pages inside the phone. | Live audit stream (MCP / UCP / AP2 / Flitt / Solana events), red firewall blocks and amber "human confirms" cards, mandates, payment verification badges, Explorer links, voice call state, and the demo triggers. |

**The 2-minute story** (exact clicks: `app/DEMO.md`, section "3-window customer journey"):
1. "A phone up to 1,500₾ with a good camera" → real product cards.
2. Buy the Pixel 10A (1,449₾). It is above the quick-pay limit, so the AI cannot pay alone: an SMS link opens a confirm
   page on the phone, the customer taps, and Flitt preauth → capture is verified by the control plane.
3. "Do you have a black case for this phone?" → it is sold out → "reserve it, max 50₾" → SMS code → an AP2 **open
   mandate** (watch) is signed.
4. The case comes back at **65₾**, above the customer's cap. Nothing is bought. One SMS asks the customer, who declines
   → 0₾ is charged and the watch stays armed. ③ shows `REQUIRE_HITL · price above the mandate cap`.
5. It comes back at **39₾**, within the cap → bought automatically, with a receipt SMS. No LLM is involved in this step.
6. Failure cases on stage: a hidden prompt injection in a product → red block before any payment API call; out of stock
   during payment → Flitt reversal; a damage photo → vision → automatic refund (or a dispute for a human); 🔴 stop
   everything (kill switch).

## What the AI does
- **Understands Georgian requests** in chat (or by voice) and turns them into shop actions: searches and compares the
  catalog over UCP, builds the cart and the checkout, and asks the control plane to pay.
- **Turns customer wishes into rules:** "buy accessories up to 200₾ without asking" or "reserve this case when it is back
  in stock" become AP2 mandate proposals that the customer confirms by SMS code; a watcher then acts on them without the LLM.
- **Handles after-sales:** reads a damage photo (vision), explains the outcome to the customer and opens a refund or a
  dispute through the control plane.
- The LLM decides *what to ask for*; it never decides whether money moves. That is the control plane's job (next section).

## How the AI is kept safe (where the human decides)
- **Separation:** the agent (LLM), the shop (UCP merchant), the payment rails and the control plane are separate
  processes. The control plane works without the agent, and the agent never sees card data or codes.
- **Mandates, not trust:** a quick-pay rule (for example accessories ≤ 200₾, 3,000₾ budget, 30 days) and "watch and buy"
  reservations are AP2 open mandates, signed only after the customer's SMS code. Every purchase gets a closed mandate.
- **Human in the loop at the right moment:** above the limit, outside the rule, or a price above the reservation cap →
  SMS code + link → confirm on the phone. The AI never sees or enters the code. Installment credit is never approved by
  the AI.
- **Payment firewall (outside the LLM):** the shop's signed checkout is re-read, prices are re-checked against the
  catalog, merchant text is scanned for injection, totals and items are checked against what the customer asked for in
  chat, cumulative caps and idempotency are enforced, and the kill switch is checked. Customer-side checks cover price,
  refund caps, photo OCR and social engineering.
- **Money is verified, not believed:** Flitt Status API + SHA-1 signatures; Solana RPC confirmation; signed (ES256)
  webhooks from the shop; one hash-chained audit log.

## Tech, models, protocols
| | |
|---|---|
| Protocols | **UCP 2026-08-25** over **MCP** (checkout, cart, catalog, order, identity linking, AP2 mandate) · **AP2 v0.2** (official SDK, SD-JWT ES256 open + closed mandates, receipts) · **OAuth 2.0** PKCE S256 + SMS OTP, RFC 7009 revocation · **x402 v2** paid stock check · JWS ES256 / RFC 8785 for merchant checkout, settlement and webhooks |
| Payment rails | **Flitt** sandbox (TBC Group gateway, GEL): saved card, preauth → capture / reverse, Status API, installments page · **Solana devnet**: tGEL SPL token, escrow wallet, x402, memos, Explorer links |
| Models | Assistant: **Claude Sonnet** (`claude-sonnet-5-5`, via the Anthropic SDK or the local `claude` CLI) with MCP tool calling. Damage photos: the same model with the image inline and no tools. Voice: **Gemini Live** (`gemini-4-live`) on the same control plane |
| Stack | Node 24 / Express / MCP TypeScript SDK (control plane) · Fastify + TypeScript (Zoommer mock) · Python 3.12 (AP2 sidecar, voice server) · `@solana/web3.js` · Playwright (end-to-end tests) |

## Architecture
Agent, shop, payment rails and control are separate components. The control plane works without the agent.
```mermaid
flowchart LR
  U["① Shopper: Zoommer site + assistant<br/>② phone: SMS + confirm pages"] -- Georgian chat --> A["Assistant LLM<br/>Claude, MCP tool calling"]
  A -- "MCP: UCP tools" --> PX["UCP proxy<br/>adds profile, OAuth token, audit"]
  PX -- "UCP 2026-08-25 / MCP" --> Z[("Zoommer (mock merchant)<br/>catalog, checkout, OAuth, x402")]
  A -- "MCP: request_payment, mandates, claims" --> CP["Control plane<br/>firewall · mandates · ledger · kill switch · audit"]
  CP -- "AP2 v0.2 SDK" --> AP2[("open + closed mandates, receipts")]
  CP -- "preauth / capture / reverse + Status API" --> F["Flitt sandbox (card, GEL)"]
  CP -- "x402, escrow, refund, RPC verify" --> S["Solana devnet (tGEL)"]
  CP -- "signed settlement / refund" --> Z
  Z -- "signed order webhooks" --> CP
  U -- "SMS code / confirm link" --> CP
  CP -.->|every event| J["③ Judges' window<br/>hash-chained audit log"]
```
Details: `app/README.md` → Architecture, and `docs/CONTRACT.md`.

## Error scenarios handled (each one is shown in ③)
- **Attacks and policy breaks.** Prompt injection in merchant text, a gift card, or a wrong category is blocked before any
  payment API call. A price or total mismatch, or an invalid merchant signature, is also blocked.
- **Limits.** Above the limit, outside the rule, or above a reservation's cap, the customer confirms on the phone. Over
  the cumulative cap, it is blocked. The kill switch blocks everything.
- **Payment failures.** Out of stock during payment (409) → the Flitt hold is reversed. A declined card is never paid.
  An unclear settlement is retried, then kept for review and never paid. The same checkout asked twice is replayed
  idempotently.
- **Codes and access.** A wrong or expired SMS code is refused (5 tries, 5 min). A replayed x402 signature is refused.
  A revoked account is refused by the shop.
- **Damage claims.** A photo goes through vision: an automatic refund, or a dispute packet for a human (Solana escrow
  paused). Attacks hidden in photos are blocked by the customer-side firewall.

## Trade-offs and scaling
- One in-memory demo shopper. Production keys all state by user: a database with tenancy for mandates, payments and
  ledger; an append-only audit store; keys in KMS / HSM.
- The firewall is deterministic code, not an LLM, so it is testable and fast. It scales horizontally because the ledger
  reservation is one transaction per mandate.
- Reservations are polled today; with a UCP push trigger they would become event subscriptions.
- The escrow is a control-plane devnet wallet. Production needs an on-chain escrow program, and Georgian card rails need
  capped, mandate-bound agent tokens (`app/GAPS.md`).

## Solana integration (Solana track)
Solana is a working part of the agent's payment flow, not a separate button:
- **x402 paid stock check:** before buying, the agent pays a 0.01 tGEL micro-fee to Zoommer's x402 endpoint and gets a
  signed, verified stock answer.
- **Protected pay ("დაცული გადახდა"):** the price in tGEL (an SPL token, 1₾ = 1 test lari) goes into **escrow**. It is
  captured to the merchant after delivery, or refunded on chain after a damage photo.
- **Spending cap on chain:** the agent's session wallet is funded with exactly the mandate cap, so it physically cannot pay more; on revoke it is emptied back to the customer.
- **Verification:** every transfer carries an AP2 / x402 memo and is confirmed over Solana RPC by the control plane
  before it counts as paid.
- **Why Solana:** instant, cheap and programmable money movement lets us hold funds in escrow, refund in seconds, and
  charge per-request x402 fees. Georgian card rails can't do any of these today.

Pitch deck: [`docs/pitch/SOLANA-DECK.pdf`](docs/pitch/SOLANA-DECK.pdf).

Devnet proof (`app/SOLANA-PROOF.md`; tGEL mint `9WUQzaBF7nebQ71GVwcCZMJfPpt9dXuXhyv4WVZgUuGn`):
- [escrow hold](https://explorer.solana.com/tx/41XFpGTfnKSS4ZWnVSFn1u3asbWEzmM4BbWzCHGLJ1ZrEodqG7pTpDD54UG9xiWjLrCPSKcgZfNwrMp7d13j2UFF?cluster=devnet)
- [escrow capture](https://explorer.solana.com/tx/2Yv4xC44VFCZC1jKnWHHxJicFp971DFnbSjrPxWYzRi5yJxQ2gvE41y445xyBFibke3tQhRYTLFbte1mKxU4hLwG?cluster=devnet)
- [escrow refund](https://explorer.solana.com/tx/4eXvRu6GFBfCqn9skGpnUFc5cZ7Pd7x3tyeHFYLP7yS9vHa6kBLXpg8AHDw7bWh6TCx7HYTvKJDg7ef83XSqwswy?cluster=devnet)
- [x402 micro-fee](https://explorer.solana.com/tx/5sBBHxRKKxd4GXjSUcd8KxPYGkWdLMEWrf1krvkdqfg9bu3zxpQ7WTq3UhTPPft3CU9YFmTe35YHL7umKLgHKRyD?cluster=devnet)
- From the 3-window UI run: [protected pay into escrow](https://explorer.solana.com/tx/fmmKBw5vHidAcFkRbXmfNAAmgDqZMigGFxUQ58UuC98Ew2jeV4aaK1gRWHjbEfS5se1VMP2WAF5CGFMuRNzJbq5?cluster=devnet)

## Real vs mock
| Real | Mock / simulated (labelled in the UI) |
|---|---|
| Flitt sandbox calls and signatures; Solana devnet transactions; AP2 SDK mandates; UCP schemas; OAuth PKCE; Claude and Gemini calls | Zoommer shop (a UCP merchant mock with the real zoommer.ge phone catalog + `(DEMO)` items); the SMS gateway (window ②); the escrow is a control-plane devnet wallet, not a program; Flitt's "Demo Bank" for installments (no real TBC credit integration) |

## Run it
```sh
./fetch-specs.sh                                    # AP2 SDK + UCP schemas at the pinned versions
(cd zoommer-mock && npm i && HOST=127.0.0.1 CP_BASE_URL=http://127.0.0.1:8880 ./run.sh)   # Zoommer on :4300
cd app && npm i
(cd ap2-sidecar && uv venv --python 3.12 && uv pip install -e ../../AP2)   # AP2 v0.2 SDK from the clone made by fetch-specs.sh
node scripts/setup-solana.js                        # your own devnet wallets + tGEL mint -> data/solana.json (gitignored)
HOST=127.0.0.1 ZOOMMER_URL=http://127.0.0.1:4300 ./run.sh   # control plane on :8880, prints the link with #k=<token>
node scripts/save-card.js                           # save the Flitt sandbox test card (once per start)
```
Then open the three windows on **one hostname**: ③ `http://<host>:8880/w/judge.html#k=<token>` (once; it stores the
token), ② `http://<host>:8880/w/phone.html`, ① `http://<host>:4300/shop#assistant`.

- **Voice:** `voice/` (needs a Gemini key). The 📞 tab needs a secure context: https, or Chrome's "Insecure origins
  treated as secure" flag for the shop and control-plane origins.
- **Defaults:** everything binds to `127.0.0.1`. To open the demo from another machine, set `HOST`, `ZOOMMER_URL` and
  `CP_BASE_URL` to that address. `DEMO_HOSTNAME` adds one extra allowed hostname for the assistant frame.
- **Assistant:** uses the local `claude` CLI, or `ANTHROPIC_API_KEY`.
- **Secrets never go in git:** `data/`, `.env` and `.demo-secrets.env` are gitignored.

**Tests:**
- `app/scripts/e2e-experience.js`: all three windows, every use case, screenshots.
- `e2e-agent.js`: 58 checks.
- `test-firewall.js` (32 live) and `test-firewall-unit.js` (174).
- `test-intent.js`, `test-rails.js`, `test-handlers.js`.

## Where to read more
| Folder / file | What it is |
|---|---|
| `app/README.md` | Architecture, firewall, protocols, error scenarios, trade-offs and scaling |
| `app/DEMO.md` | Demo script (3-window journey, click by click) |
| `app/REPORT.md` | What works, the evidence, and what was not observed |
| `app/DECISIONS.md`, `app/GAPS.md` | Every judgement call; what Georgian shops and standards must add |
| `zoommer-mock/` | Zoommer as a UCP 2026-08-25 merchant (MCP + REST, OAuth AS, signed order webhooks, x402 stock endpoint, demo back office) |
| `voice/` | Phone-call assistant (Gemini Live) on the same control plane |
| `catalog/` | Real phone catalogs scraped from zoommer.ge, Alta, iStore and Apple City (schema `catalog/SCHEMA.md`) |
| `docs/` | Task statement (`task.pdf`), project background, commerce flow, pitch deck; `docs/build-notes/` keeps the internal build briefs and handoff notes |
| `research/` | Flitt / Solana / x402 / UCP / AP2 research and Georgian shop discovery |

## Team
| Name | Contribution |
|---|---|
| Gaioz Tabatadze | Product and demo; control plane, payment firewall, AP2 / UCP integration, Flitt and Solana rails, 3-window experience, voice |
| Natali Ermolova | Shop and assistant UX (reservation offer, card sheet, basket pop-up, phone notifications, judges' activity feed), card-first mandates and the Flitt card page, run scripts, the repository |

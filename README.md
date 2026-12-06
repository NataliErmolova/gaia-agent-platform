# Zoommer Agent Pay — a Georgian shopping assistant that cannot overspend

GAIA National AI Hackathon 2026 (Agentic Payments & AI E-commerce) + Superteam Solana track.

## Why we built this
Global agentic-commerce standards (UCP, AP2) are built around Shopify, Stripe and Visa. In Georgia, a separate B2C AI
shopping app doesn't work commercially. People won't download another app or pay for AI tokens, and Google's and
ChatGPT's agent payments are far from local rails.

Georgians still buy on shop websites, in shop chats and by phone. Shops like Zoommer and gateways like Flitt / TBC have
no infrastructure for agent payments, automatic reservations or safe refunds. That is the gap we closed.

## What we built
A bridge built on **UCP, AP2 and MCP**, placed directly in a Georgian shop's own assistant. The shop is a sandbox built
from Zoommer's official Swagger API. The guest customer needs no app and no crypto wallet: they talk to the assistant in
Georgian, by chat or by call, and confirm the important steps with ordinary SMS.

Main scenarios:
- **Reserve a sold-out product** up to a price the customer sets, using an AP2 open mandate. If the price comes back
  above the limit, nothing is bought and the customer is asked by SMS.
- **Safe payment** by Flitt sandbox card, or by Solana devnet escrow for instant refunds.
- **Damaged order**: a photo check, then an instant automatic refund, or a dispute packet for an operator.

The shop works in its own chat today, and the same endpoints are ready for outside agents later, without rebuilding its
infrastructure.

> **DEMO.** "Zoommer" here is a sandbox shop, not zoommer.ge. Its API follows Zoommer's Swagger, and its catalog is real
> zoommer.ge phone data plus a few `(DEMO)` products. Payments are real sandbox / devnet calls (Flitt test merchant,
> Solana devnet).

## Three separate layers
1. **Zoommer sandbox backend** (`zoommer-mock/`). It follows Zoommer's official Swagger paths and fields, and adds the
   agent layer: a UCP business profile at `/.well-known/ucp`, a UCP MCP endpoint, OAuth over the shop's SMS-OTP login,
   signed order webhooks, and an x402 stock endpoint.
2. **Control plane and UCP/MCP adapter** (`app/`). It runs fully apart from the LLM and handles:
   - MCP tools for the assistant;
   - SMS-OTP account linking;
   - signed AP2 mandates (closed and open);
   - the payment firewall, stock watching, refunds and disputes;
   - the hash-chained audit log.
3. **Payment layer**: two rails behind the control plane.
   - **Flitt sandbox**: saved card, preauth → capture / reverse, SHA-1 callback verification, Status API.
   - **Solana devnet**: x402 paid stock check, a capped escrow, the AP2 hash in the memo, and refunds confirmed in seconds.

On top sit the assistant and the voice call: modern LLMs with tool calling, vision for damage photos, and Gemini Live for
voice (`voice/`).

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

## Security and human control
- **The AI holds nothing.** The assistant has no access to card data, Flitt keys or the Solana wallet. Every payment goes
  through the deterministic control plane, separate from the AI. The LLM decides *what to ask for*, never whether money
  moves.
- **The customer sets the limits.** Quick-pay rules and automatic reservations are confirmed by SMS OTP. Above the
  limit, outside the rule, or when a reserved item comes back above its cap, the process stops and asks the human by an
  SMS link. The AI never sees the code.
- **Both sides can be attackers.** The firewall blocks prompt injection hidden in merchant text, chat jailbreaks, and
  visual prompt injection hidden in a return photo. It always re-checks prices on Zoommer's server, matches the item to
  what the customer asked for in chat, and enforces cumulative caps, idempotency and the kill switch.
- **Failures cancel or reverse.** A declined card, out of stock during payment, or a Solana RPC error means the payment
  is cancelled or the hold reversed, and 0₾ is charged. Every step is written to the audit log.

## What Georgian shops, rails and standards are missing
`app/GAPS.md` lists the exact gaps we hit:
- **Georgian shops:** OAuth for agents, and settlement / refund hooks.
- **Flitt:** a capped, mandate-bound agent token (a saved card token can charge any amount).
- **Standards:** UCP orders have no buyer refund / dispute operation, and AP2 open mandates have no stock or price
  watch trigger for automatic reservations.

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
Details: `app/README.md` → Architecture, and `app/docs/CONTRACT.md`.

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

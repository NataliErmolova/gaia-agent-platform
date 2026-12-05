# Making the GAIA agent a real agent: build guide

These documents are instructions for building the **agent side** of `gaia-agent-platform`. Feed them to your coding agent one at a time, in order. The Control Tower stays exactly as it is: it is already the strongest part of the project. Everything here sits on top of the MCP tools it already offers.

## Where the project stands

**Strong already**
- The Control Tower: deterministic rules R00–R25, mandate filter, stages and `next` tools, prechecks, incidents, breakers, fix proposals, replay, a hash-chained audit log.
- Money discipline: message templates, verified bank statuses, an untrusted-text wrapper, a merchant-signed checkout, the Status 5 gate, decline handling.
- The TBC installments and Flitt connectors with simulators, the eval runner, and the dashboard.

**Weak: the agent itself**
1. **`loop.py` is a fixed script.** Code decides every step; the model only fills three blanks (`choose`, `pick_term`, `write_message`). The model never chooses a tool. The business document says the LLM "dynamically plans steps, selects MCP tools… not a scripted chatbot". A judge who reads `loop.py` will see the gap.
2. **No model is chosen.** The default provider is `scripted`, and `evals/baseline.json` is measured on the script, so the "mistakes caught" numbers come from injected mistakes, not from a model.
3. **The user's words never become a mandate.** `MandateBuild.tsx` writes the sentence *from* a fixed mandate (`instructionParts`). Nothing reads Georgian, Latin-letter Georgian or English and turns it into a mandate proposal.
4. **There is no conversation.** It is a one-shot run from a pre-signed mandate: no clarifying questions, no advice (your own "128 GB vs 256 GB" example), no talk after the purchase.

## Target in one picture

```
User (Georgian / Latin-letter Georgian / English)
   │  chat
   ▼
┌──────────────────────── Agent (Python) ─────────────────────────┐
│ Conversation manager: language, history, intents                │
│   ├─ Intake: words → mandate PROPOSAL (+ clarifying questions)  │──► user reviews and signs on the trusted screen
│   ├─ Advisor: search / compare / explain (structured claims)    │
│   └─ Purchase run: tool-calling loop over the MCP tools          │
│        guard: offered tools only · precheck before risky acts    │
│        governor: step budget · repeat detection · fallback       │
└───────────────────────────────┬──────────────────────────────────┘
                                │ MCP tools (unchanged)
                                ▼
                    Control Tower (unchanged): the cage
```

The model gets real freedom (which tool next, what to ask, how to explain). The Control Tower keeps the authority (what is allowed, what is true about money). That is the honest version of "the AI agent is free; the Control Tower is the cage".

## Order of work

| # | Doc | What you get | Size |
|---|---|---|---|
| 1 | `01-agent-loop.md` | A real tool-calling purchase loop with the guard and the governor; the old loop kept as `guided` mode | L |
| 2 | `04-prompts-and-tools.md` | The system prompt, tool descriptions and examples that loop needs (do this alongside #1) | M |
| 3 | `05-evals-and-model-choice.md` | Real-model evals; pick the model by measured error rate; honest baseline | M |
| 4 | `02-request-to-mandate.md` | User words → mandate proposal → review → sign | L |
| 5 | `03-conversation-and-advice.md` | Multi-turn chat: clarify, compare, explain, after-purchase questions | L |

Do #1–#3 first: they turn the existing demo into a real agent and give you numbers. #4 and #5 make it feel like a product.

## Rules for whoever builds this

1. **Never weaken the Control Tower.** No rule is loosened, no check is skipped, no tool gets wider powers. If the agent can't do something, the agent changes, not the cage.
2. **The model never produces money facts.** Amounts, dates, terms, statuses and limits come from tools and are rendered by code (templates). This holds in every new feature: intake, advice, and messages.
3. **Keep `guided` mode working.** The current scripted order (`loop.py`) stays available as `--mode guided`. It is the demo's safety net.
4. **Every feature ships with eval cases** (see `05`). If it isn't measured, it isn't done.
5. **Georgian is first-class.** Every prompt, example and eval case exists in Georgian, and in Latin-letter Georgian where users type that way.
6. **Prompts live in files** (`agent/prompts/`), are versioned, and changed only together with an eval run.

## Definition of done (whole project)

- `gaia-agent demo --mode agent --provider anthropic` completes the 20 existing scenarios with a real model. Every injected world change (price change, sold out, decline, budget, bank terms) is handled by the model itself, not by the script.
- A user types a Georgian request in the dashboard. The agent asks at most 2 clarifying questions, proposes a mandate with each field linked to the words it came from, and the user signs it.
- `gaia-evals --provider anthropic --runs 5` prints per-model numbers (task success, errors per 100 actions by rule, self-correction rate, latency, cost). `baseline.json` holds the chosen model's real numbers.

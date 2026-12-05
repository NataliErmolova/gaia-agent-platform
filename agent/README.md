# gaia-agent

The delegated-shopping agent. It acts **only** through the Control Tower's MCP tools (`/mcp`), so every action is
checked before anything happens. Code decides the order of steps; the AI provider only makes judgement calls
(which offer and why, which term, how to word a message). See `../docs/` for the full design.

## Run

```bash
uv sync
uv run pytest                                   # unit tests (fake Control Tower, no server needed)

# needs the Control Tower on :5080
uv run gaia-agent demo --method card            # creates a mandate, runs the agent, plays the user's phone
uv run gaia-agent demo --method installment --mistakes term,paid
uv run gaia-agent demo --method card --auto-buy-limit 100 --reject
uv run gaia-agent run --mandate man_123         # run on an existing mandate

uv run gaia-evals                               # regression cases + error rate vs evals/baseline.json
uv run gaia-evals --with-mistakes               # every injected mistake must be caught and self-corrected
```

Deliberate mistakes (scripted provider only): `cheapest`, `worse_deal`, `injection`, `paid`, `term`, `number`.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `CONTROL_TOWER_URL` | `http://localhost:5080` | Control Tower base URL (MCP at `/mcp`, REST at `/api`) |
| `LLM_PROVIDER` | `scripted` | `scripted` (no LLM), `anthropic` or `openai` |
| `ANTHROPIC_API_KEY` | | required for `anthropic` |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | | required / optional for `openai` |
| `LLM_MODEL` | `claude-sonnet-5-5` for anthropic | model id; required for `openai` |

No key is stored in the repo. Prompts live in `prompts/*.md`.

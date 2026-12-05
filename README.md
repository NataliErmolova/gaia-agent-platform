# GAIA Agent Platform: AI agents you can trust with TBC payments

Built for the GAIA National AI Hackathon 2026 (TBC Bank track).

AI agents that shop and pay through TBC, with a **Control Tower** that checks every action and every word the agent
produces against real data (the user's signed mandate, the merchants' catalog, and bank statuses it verified itself),
blocks mistakes before they cost anyone anything, and fixes recurring mistakes with almost no human work.

> **Never trust what the agent says. Check it.** The checks are plain code, not AI: same input, same answer.

## The use case: "buy it for me"

> "Wireless headphones with noise cancelling, max 300 GEL including delivery, by Friday. Installments OK under
> 60 GEL a month. Buy by yourself up to 200 GEL; above that, ask me."

The user signs that once. The agent searches every merchant, and code removes what the mandate doesn't allow before
the agent chooses. Its reasons ("cheapest", "has noise cancelling") are checked. It buys alone under the limit, asks
above it, pays by saved card or prepares a TBC installment the user signs in TBC's own window, and may say "bought"
only after TBC confirms.

## Repository

| Folder | What | Language |
|---|---|---|
| [`control-tower/`](control-tower/) | The Control Tower: checks, MCP tools, TBC connectors, poller, audit log, REST API | C# / .NET 10 |
| [`agent/`](agent/) | The agent (provider-agnostic) and the eval runner | Python 3.12 |
| [`dashboard/`](dashboard/) | Operator dashboard: runs, incidents, approvals, kill switch, audit | Next.js |
| [`config/`](config/) | Seed catalog (fictional merchants), campaigns | JSON |
| [`docs/`](docs/) | Full documentation | Markdown |
| [`scripts/`](scripts/) | Helpers (the .NET SDK runs in Docker) | Bash |

## Quick start

See [docs/setup.md](docs/setup.md) for details.

```bash
# Control Tower (API + MCP on :5080), no .NET install needed
scripts/dotnet test
scripts/dotnet run --project src/ControlTower.Api

# Agent: scripted provider, no API key needed
cd agent && uv sync && uv run gaia-agent demo

# Dashboard on :3200
cd dashboard && npm install && npm run dev
```

## Documentation

| | |
|---|---|
| [Overview](docs/overview.md) | Problem, answer, who gets what, glossary |
| [Architecture](docs/architecture.md) | Parts, trust boundaries, check pipeline |
| [Flows](docs/flows.md) | Card and installment purchases step by step |
| [Control Tower](docs/control-tower.md) | Every rule and why it exists |
| [After a mistake](docs/error-lifecycle.md) | Block → self-correct → contain → fix → one-click approval |
| [Fewer mistakes](docs/error-prevention.md) | How the agent is kept from erring |
| [TBC integration](docs/tbc-integration.md) | Endpoints, sandboxes, credentials, blockers |
| [Data model](docs/data-model.md) · [API](docs/api.md) · [Setup](docs/setup.md) · [Demo scenarios](docs/demo-scenarios.md) · [Roadmap](docs/roadmap.md) · [Decisions](docs/decisions/) | |

## Status

Hackathon build. Card payments and installment statuses beyond the sandbox's reach run on simulators by default and
are labelled as simulated. The LLM provider is not chosen yet; the agent runs with a deterministic scripted provider.

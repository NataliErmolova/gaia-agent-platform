# Documentation

Start with the overview, then follow the order below.

| Page | What it covers |
|---|---|
| [overview.md](overview.md) | The problem, our answer, the "buy it for me" use case, who gets what, glossary |
| [architecture.md](architecture.md) | Parts, trust boundaries, the check pipeline, technology choices |
| [flows.md](flows.md) | Step-by-step purchase flows (card and installment), TBC status handling |
| [control-tower.md](control-tower.md) | The rules (R00–R23), stages, untrusted text, template rules, severity, audit log |
| [error-lifecycle.md](error-lifecycle.md) | What happens after a mistake is caught: block → self-correct → contain → fix → approve |
| [error-prevention.md](error-prevention.md) | How the agent is kept from making mistakes in the first place |
| [tbc-integration.md](tbc-integration.md) | TBC Installments, Flitt, BIS: endpoints, sandboxes, credentials, blockers |
| [data-model.md](data-model.md) | Entities, fields, storage layout |
| [api.md](api.md) | MCP tools, REST API, callbacks |
| [setup.md](setup.md) | Running it locally, configuration, tests |
| [roadmap.md](roadmap.md) | What's built, team to-do before the demo, what comes next |
| [decisions/](decisions/) | Architecture decision records (ADRs) |

## Decisions

| ADR | Decision |
|---|---|
| [001](decisions/001-csharp-control-tower-python-agent.md) | C# for the Control Tower and tools, Python for the agent |
| [002](decisions/002-deterministic-checks.md) | Checks are plain code, not an AI judge |
| [003](decisions/003-stricter-only-automation.md) | Automation may only make the system stricter |
| [004](decisions/004-tbc-only.md) | Build for TBC only |
| [005](decisions/005-never-touch-credit-or-credentials.md) | We never touch the credit decision, the contract or credentials |
| [006](decisions/006-messages-are-templates.md) | Messages to users are templates filled by code |
| [007](decisions/007-world-rules-signed-checkout.md) | Bank, merchant and shared-budget changes are "world rules": checked, recorded, never blamed on the agent |

# Architecture

## Parts

```mermaid
flowchart LR
    U[User's phone<br/>mandate, Buy tap, TBC sign] -->|signed mandate| API
    A[Agent<br/>Python] -->|MCP tools| CT
    subgraph CT[Control Tower - C# / .NET 10]
        API[REST API] --- SVC
        MCP[MCP server /mcp] --> SVC[Check pipeline<br/>rules, stages, mandate filter]
        SVC --> GOV[Incidents, breakers,<br/>fix proposals, replay]
        SVC --> AUD[(Audit log<br/>hash-chained)]
        SVC --> CON[TBC connectors]
        POLL[Status poller] --> CON
        CB[/callbacks/flitt/] --> SVC
    end
    CON -->|installments| TBC[TBC Online Installments API]
    CON -->|cards| FL[Flitt - TBC Group]
    CON -.->|roadmap| BIS[TBC BIS business banking]
    CAT[(Shared catalog<br/>UCP-shaped)] --> SVC
    D[Dashboard<br/>Next.js] -->|REST| API
    FL -->|signed callback| CB
```

| Part | Language | What it does | Code |
|---|---|---|---|
| **Control Tower** | C# / .NET 10 | Every agent action passes through it. Runs the checks, holds the tools, talks to TBC, records everything. | `control-tower/` |
| **Tools (MCP server)** | C# (inside the Control Tower) | The only way the agent can act. Because the tools live inside the Control Tower, the agent's own process never holds TBC access. | `control-tower/src/ControlTower.Api` |
| **TBC connectors** | C# | The only code that calls TBC / Flitt. Each has a simulated twin for steps the sandbox can't reach. | `control-tower/src/ControlTower.Tbc` |
| **Agent** | Python | Calls the AI model, reads results, decides the next tool. Provider-agnostic (decided later). | `agent/` |
| **Eval runner** | Python | Re-runs saved mistakes and scripted scenarios; fails CI if the agent got worse. | `agent/evals` |
| **Run starter** | Python | Starts agent purchases for the website at a readable pace; waits for the person to tap Buy or sign. Port 5090. | `agent/` (`gaia-agent serve`) |
| **Demo website** | Next.js | Live (chat, agent steps, Control Tower side by side), overview charts, approvals, purchases, rules, audit. Built on Tailwind, Radix/shadcn-style components, framer-motion and recharts. | `dashboard/` |
| **Config** | JSON | Catalog seed, campaigns, optional rule settings. Fixes are data, not code. | `config/` |

## Trust boundaries

The design rests on three boundaries.

1. **Agent ↔ Control Tower.** The agent is a separate program in a separate language that can only reach the world
   through MCP tools. It has no TBC credentials, no database access and no network path to the bank. This is
   what makes the Control Tower "a control component that works independently of the agent".
2. **Control Tower ↔ TBC.** Only the connectors call TBC. Every request they send was built by code from verified
   data (catalog, mandate) and has passed the checks. Bank responses become **observations**, the only facts the
   system accepts about money.
3. **Untrusted text.** Anything written by merchants (descriptions) is wrapped as data with a warning and scanned
   for hidden instructions before the agent sees it.

## The check pipeline (one agent action)

```mermaid
sequenceDiagram
    participant A as Agent
    participant CT as Control Tower
    participant R as Rules
    participant T as TBC / Flitt
    A->>CT: tool call (e.g. create_payment)
    CT->>CT: load run, mandate, verified state
    CT->>CT: build the real request in code (amount, merchant, card token)
    CT->>R: evaluate built-in + active template rules
    alt any rule fails
        R-->>CT: violations
        CT->>CT: incident, audit, breaker count, maybe fix proposal
        CT-->>A: blocked + the real facts to correct with
    else all pass
        CT->>T: send the request
        T-->>CT: response → observation
        CT->>CT: move stage, mark earlier incidents self-corrected, audit
        CT-->>A: result + next allowed tools
    end
```

Steps in code (`ControlTowerService.Invoke`):

1. **Load** the run, its mandate (signature re-verified), payments, applications and observations.
2. **Prepare** code-built values: render message templates (`_text`), build bank requests (`_request`).
3. **Evaluate** all rules that apply. Default deny: unknown tools and tools outside the current stage fail R01.
4. **Record** an `ActionRecord` with a snapshot of the state the checks saw (used by replay).
5. **Blocked:** open incidents, audit, count toward the breaker, return the facts.
6. **Allowed:** run the effect through the connector, record the observation, advance the stage, audit.

## Technology choices

| Choice | Why | Decision record |
|---|---|---|
| C# / .NET 10 for the Control Tower | TBC's stack is C#; their engineers can review and run it. ASP.NET Core is fast; background jobs are built in. Strict typing suits code that decides whether money moves. | [ADR 001](decisions/001-csharp-control-tower-python-agent.md) |
| Python for the agent | Agent frameworks and AI tooling are Python first; a separate process in a separate language makes the independence of the checks visible. | [ADR 001](decisions/001-csharp-control-tower-python-agent.md) |
| Plain-code checks, no AI judge | Same input, same answer; explainable; testable; can be replayed. | [ADR 002](decisions/002-deterministic-checks.md) |
| MCP for tools (official C# SDK) | Standard protocol; any agent framework or model can connect. | — |
| Postgres (JSON documents + append-only audit table) | Simple, inspectable, enough for the hackathon; the store is behind an interface. | — |
| Next.js dashboard | It's what judges see; fastest way to a polished UI. Talks to the API only over REST. | — |
| Docker for the .NET SDK | Nothing installed on the host. `scripts/dotnet` wraps it. | — |

## Where things run (local)

| Service | Port |
|---|---|
| Control Tower API + MCP | 5080 |
| Run starter | 5090 |
| Demo website | 3200 |
| Postgres (optional; in-memory store is the default) | 5432 |

See [setup.md](setup.md).

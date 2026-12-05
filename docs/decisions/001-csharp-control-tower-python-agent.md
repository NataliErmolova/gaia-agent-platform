# ADR 001: C# for the Control Tower and tools, Python for the agent

- **Status:** accepted (5 Dec 2026)
- **Deciders:** team

## Context
We need a language that scales and fits TBC, whose systems are C#. Agents are usually written in Python. The tools
an agent uses are what actually touch TBC.

## Decision
- Control Tower, MCP tools, TBC connectors, poller, audit log: **C# / .NET 10** (ASP.NET Core, official MCP C# SDK).
- Agent and eval runner: **Python** (official MCP Python SDK).
- Rules, mandates, prompts, catalog: **data** (JSON, database rows, Markdown prompts).
- Dashboard: **Next.js**.

## Why
- TBC engineers can read, review and run the Control Tower; it fits their .NET estate if TBC operates it later.
- The tools must sit behind the checks, so they live in the Control Tower, not next to the agent. If tools were in
  Python beside the agent, the agent's process would hold TBC access.
- The agent connects over MCP, so its language doesn't matter to the rest. Python is where agent frameworks and the
  team's AI skills are.
- A separate process in a separate language that *can't* get around the checks makes "a control component that works
  independently of the agent" visible in the architecture.

## Consequences
- Two toolchains. The .NET SDK runs in Docker (`scripts/dotnet`), so nothing is installed on the host.
- The MCP and REST contracts ([api.md](../api.md)) are the coupling points and must stay stable.

# ADR 002: Checks are plain code, not an AI judge

- **Status:** accepted (5 Dec 2026)

## Context
The team's top priority is to monitor and control the agent's errors and hallucinations, however small. An AI that
judges another AI makes mistakes of its own and can't be replayed or proven.

## Decision
Every check is deterministic code that compares the agent's action or words with a source of truth: the signed
mandate, the catalog, and bank statuses the Control Tower verified itself. No language model takes part in a
blocking decision.

## Why
- Same input, same answer: explainable to TBC, a regulator and the judges.
- Testable with unit tests; every caught mistake becomes a regression test.
- Replayable: a proposed rule can be run over past actions to measure its effect before it goes live.
- In payments almost every claim *can* be checked against data, so we rarely need judgement.

## Consequences
- Claims must be structured to be checkable: reasons are typed, messages are templates, numbers come from placeholders.
- Free-text understanding is limited to backstop scanners (`ClaimExtractor`, `InjectionScanner`). Subtle tone or
  omission problems need explicit rules (e.g. required disclosures) rather than an AI opinion. A non-blocking AI
  reviewer could be added later as a signal only.

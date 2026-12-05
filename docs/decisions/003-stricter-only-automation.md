# ADR 003: Automation may only make the system stricter

- **Status:** accepted (5 Dec 2026)

## Context
We want errors fixed with minimal human work, but a system that changes its own rules could also weaken them.

## Decision
- Automation may: block, pause a capability (breaker), propose a template rule, save eval cases.
- Only a person may: approve a rule into production, resume a capability, disable a rule, raise a limit, change a
  mandate, move money back above a set amount. These are audited as human actions.
- Fix templates are designed so the rule they produce can only add a blocking condition.

## Why
The worst automatic outcome becomes "too careful", never "lets bad payments through". A person's job is a click on a
card that already contains the evidence and the replay result, not an investigation.

## Consequences
- A wrong automatic pause costs availability for one capability at one merchant until someone approves or resumes.
  Scoping breakers to merchant × capability keeps that cost small.

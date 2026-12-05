# ADR 004: Build for TBC only

- **Status:** accepted (5 Dec 2026)

## Context
Early research compared TBC, Bank of Georgia and Credo and explored a unified multi-bank layer. The hackathon is
TBC-focused; other banks' sandboxes need merchant registration.

## Decision
Build for TBC only: TBC Online Installments, Flitt (TBC Group) and later TBC BIS. TBC runs the Control Tower once for
all merchants. The connector interfaces stay bank-neutral so other banks could be added later.

## Consequences
- The multi-bank comparison and unified flow are out of the pitch.
- BOG's details remain in the research notes only.

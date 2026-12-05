# ADR 005: We never touch the credit decision, the contract or customer credentials

- **Status:** accepted (5 Dec 2026)

## Decision
The agent prepares an installment application, but identity, credit check and contract signing happen only in
TBC's own window. There is no signing tool. Card details only ever go into TBC's or Flitt's secure page; the agent
may not ask for or repeat them (R18). We never hold money.

## Why
- Keeps TBC's integrity intact; TBC doesn't have to trust us with anything sensitive.
- Keeps the platform out of payment-institution and lending licensing questions.
- The user's signature in TBC's window is exactly the human-in-the-loop moment the brief asks for.

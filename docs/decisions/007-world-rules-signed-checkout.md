# ADR 007: Bank, merchant and shared-budget changes are "world rules"

**Status:** accepted, 2026-12-05

## Context

The business problem (docs/"Business Problem Realism…") lists failures that are not the agent's fault: the bank
approves other installment terms than quoted, a merchant changes the price after the agent chose, two parallel
orders on one mandate together go over budget, an item arrives damaged. Our rules block bad actions and the error
lifecycle (breaker → fix template → approval) assumes the agent made the mistake. Applied blindly, a merchant raising
a price twice would pause the agent and propose "precheck required" for it, which blames the wrong party and teaches
nothing.

## Decision

1. Add four checks as plain code: R20 (bank-approved terms at status 5, cancel before payout), R21 (no blind retry
   after a decline), R22 (cumulative mandate budget), R23 (payment matches the merchant-signed checkout).
2. R20, R22 and R23 are **world rules** (`BuiltInRules.World`). They block and record incidents like any rule, but
   never count toward a breaker and never propose a fix. A precheck failing only on them counts as "checked first".
   R21 stays an agent rule: retrying a declined card without asking is the agent's choice.
3. The merchant signs the checkout at choice (hash over offer, price, fee, total, currency, delivery date; HMAC; 15
   minutes). In the demo the signer is simulated and labelled; in production it is the merchant's UCP checkout.
4. `GET /api/runs/{id}/fault` attributes every incident, decline, cancellation and refund to a party (agent,
   merchant, bank, user, Control Tower) from recorded evidence only.

## Consequences

- The fault report and metrics stay honest: merchant and bank problems don't inflate the agent's error rate
  (`gaia-evals` excludes world rules from errors per 100 actions and reports them as `world_blocks`).
- Still stricter only: world rules block; nothing loosens without a person.
- R20 depends on TBC reporting approved terms. When it doesn't, we confirm and audit `terms_not_reported`; this is
  stated in tbc-integration.md.

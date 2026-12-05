# What happens after a mistake is caught

Goal: **nobody debugs.** Fixes are data and rules, not code. The checks, limits, status mappings and agent
instructions are settings the system can change, test and roll back by itself. Developers only get involved when
something truly new shows up.

## The seven steps

```mermaid
flowchart TD
    B[1. Block<br/>instant, automatic] --> S[2. Self-correct<br/>seconds, automatic]
    S -->|retry passes| OK[Done: incident marked self-corrected]
    S -->|same mistake again| C[3. Contain<br/>breaker pauses one capability for one merchant]
    C --> F[4. Propose a fix<br/>rule from a template]
    F --> R[5. Replay<br/>would block X bad, Y good]
    R --> H[6. One-click approval<br/>a person decides, doesn't investigate]
    H -->|approve| G[7. Rule goes live, mistake saved as a test,<br/>breaker lifted]
    H -->|reject| P[Capability stays paused]
```

### 1. Block (instant, automatic)
The wrong action never reaches TBC or the user. Nothing to undo. An **incident** is saved with the agent's claim
next to the real data.

### 2. Self-correct (seconds, automatic)
The blocked tool result carries the real facts ("TBC: card declined, insufficient funds"; "a cheaper eligible offer
exists: 224 GEL"). The agent retries; the retry goes through the same checks. When a later action in the same
capability passes, the run's open incidents become **self-corrected**. The user just sees a correct answer a moment
later. Most mistakes end here.

### 3. Contain (automatic, only if it repeats)
If the same rule fires twice for the same merchant and capability within an hour, the **circuit breaker** pauses only
that capability for only that merchant (e.g. "Messages to the user paused for Gadget Corner"; card payments keep
working). Mistakes made before a merchant is chosen (a false "cheapest") are the agent's own, so they pause that
capability for all merchants (`*`). Incidents become **contained**; the run that hit the pause stops cleanly.

### 4. Propose a fix (automatic)
The system picks a template for the rule that fired (see [control-tower.md](control-tower.md#template-rules-fixes-as-data))
and creates a **proposed rule** (R14, R15, R19, ...). One mistake that breaks two rules needing the same fix
produces one card, not two. For data problems (stale price or stock), the fix is a re-sync
from the merchant's feed; if sources still disagree, the merchant gets a one-question inbox item.

### 5. Replay (automatic)
Because checks are plain code and every action is stored with a snapshot of what the checks saw, the proposed rule
is re-run over past actions for that merchant and capability:

- **would block bad:** past blocked actions it would also block (it covers the mistake)
- **would block good:** past allowed actions it would now block (false positives)

### 6. One-click approval (a person)
The approval card shows: what happened, the clearly false occurrence first, the agent's claim next to the real data,
the proposed rule and its template, the replay result, and a "stricter only" badge. The person clicks **Approve** or
**Reject**. They decide; they don't investigate.

### 7. Roll out (automatic)
On approval: the rule becomes active, every incident in the proposal becomes an **eval case** (a regression test that
must stay blocked), and the breaker is switched back on by the approving operator. On rejection the capability stays
paused until someone resumes it by hand.

Planned next: roll out to a share of traffic first and roll back automatically if the error rate rises.

## The safety rule: automation may only make things stricter

| Automation may (no person needed) | Only a person may (audited as "loosening") |
|---|---|
| Block an action | Disable a rule |
| Pause a capability (breaker) | Resume a paused capability |
| Propose a new template rule | Approve a proposed rule into production |
| Save a mistake as a test case | Raise a limit, change a mandate |
| | Move money back (refunds above a set amount) |

So the worst automatic outcome is "too careful", never "lets bad payments through". See
[ADR 003](decisions/003-stricter-only-automation.md).

## Who does what

| Role | Involvement |
|---|---|
| TBC operator | A few approval clicks a day; the kill switch if needed |
| Merchant | Fix their own data from an inbox, often one button |
| Developer | Only for a new kind of mistake no template covers, or a TBC API change: a planned change, not a fire drill |

## Numbers to watch

- **% self-corrected**: mistakes resolved with no person involved
- **median time from catch to fix live**
- **errors per 100 actions**, by rule and by merchant, over time

All three are on the dashboard (`GET /api/metrics`).

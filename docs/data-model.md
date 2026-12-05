# Data model

All records are C# records in `control-tower/src/ControlTower.Core`. In storage, every kind except the audit log is a
JSON document keyed by kind and id (snake_case fields, enums as snake_case strings). The audit log is a separate
append-only table.

## Entities

```mermaid
erDiagram
    MANDATE ||--o{ RUN : "authorises"
    RUN ||--o{ ACTION_RECORD : "timeline"
    RUN ||--o{ PAYMENT : ""
    RUN ||--o{ INSTALLMENT_APPLICATION : ""
    PAYMENT ||--o| OBSERVATION : "verified status"
    INSTALLMENT_APPLICATION ||--o| OBSERVATION : "verified status"
    ACTION_RECORD ||--o{ INCIDENT : "blocked by rules"
    INCIDENT }o--o| FIX_PROPOSAL : "grouped into"
    FIX_PROPOSAL ||--|| RULE_DEFINITION : "proposes"
    INCIDENT ||--o| EVAL_CASE : "saved as test"
    BREAKER }o--o| FIX_PROPOSAL : "lifted by"
```

| Entity | Key fields | Written by | Notes |
|---|---|---|---|
| **Mandate** | `id`, `terms` (user, category, required features, max total, currency, deliver by, payment methods, max monthly, allowed terms, auto-buy limit, expires at, saved card token, instruction), `signature`, `public_key_pem` | User (signed) | Immutable. Signature re-verified on every action. |
| **Run** | `id`, `mandate_id`, `order_id`, `stage`, `shortlist`, `excluded`, `chosen_offer_id`, `reasons`, `user_approval`, `quoted_terms`, `passed_prechecks`, `pay_id`, `session_id` | Code only | One purchase attempt. |
| **Payment** | `pay_id`, `run_id`, `order_id`, `merchant_id`, `amount`, `currency`, `idempotency_key`, `status` (created, processing, approved, declined, expired, reversed) | Card connector | One live payment per order (R08). |
| **InstallmentApplication** | `session_id`, `run_id`, `order_id`, `merchant_id`, `price_total`, `term_months`, `campaign_id`, `status` (0–13), `redirect_url` | Installment connector | |
| **Observation** | `object_id`, `status`, `source` (poll, signed_callback, tool_call), `observed_at` | Control Tower | The only facts about money. Never written from what the agent says. |
| **ActionRecord** | `id`, `run_id`, `tool`, `args`, `allowed`, `precheck`, `violations[]`, `result`, `merchant_id`, `capability`, `snapshot`, `at` | Control Tower | `snapshot` = the state the checks saw; replay rebuilds context from it. |
| **Incident** | `id`, `run_id`, `action_id`, `merchant_id`, `capability`, `rule_id`, `severity`, `message`, `expected`, `actual`, `status` (open, self_corrected, contained, awaiting_approval, fixed, rejected), `fix_id` | Control Tower | `expected` = the real data; `actual` = what the agent did or said. |
| **Breaker** | key `merchant|capability`, `paused`, `reason`, `rule_id`, `changed_by`, `changed_at`, `fix_id` | Automation (pause) / human (resume) | `*` means every merchant or every capability (kill switch). |
| **RuleDefinition** | `id` (R14, R15, R19…), `name`, `template`, `params`, `merchant_scope`, `status` (proposed, active, rejected, disabled), `created_by`, `decided_by` | Automation proposes; human decides | A fix as data. |
| **FixProposal** | `id`, `trigger_rule_id`, `merchant_id`, `capability`, `incident_ids`, `rule`, `summary`, `replay` (`checked`, `would_block_bad`, `would_block_good`), `status` | Automation | The approval card. |
| **EvalCase** | `id`, `incident_id`, `rule_id`, `mandate_id`, `tool`, `args`, `snapshot`, `expected_decision` ("blocked") | On fix approval | Regression test; must stay blocked. |
| **AuditEntry** | `seq`, `at`, `actor`, `kind`, `run_id`, `payload`, `prev_hash`, `hash` | Everything | Hash-chained; see [control-tower.md](control-tower.md#audit-log). |

Catalog entities (read-only, from `config/catalog.json`; UCP-shaped in production): **Merchant** (`id`, `name`,
`domain`, `tbc_merchant_key`), **Product** (`id`, `merchant_id`, `name`, `category`, `price`, `currency`, `features`,
`description` *untrusted*, `stock`, `delivery_fee`, `delivery_days`, `installment_eligible`, `rating`),
**Campaign** (`id`, `name`, `terms`, `annual_rate_percent`).

## Postgres layout

Created on startup by `control-tower/src/ControlTower.Api/PostgresStore.cs`:

```sql
CREATE TABLE IF NOT EXISTS ct_docs (
  kind   text        NOT NULL,
  id     text        NOT NULL,
  run_id text        NULL,
  data   text        NOT NULL,      -- the JSON document
  at     timestamptz NOT NULL,
  seq    bigserial,
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS ct_docs_kind_run ON ct_docs (kind, run_id);

CREATE TABLE IF NOT EXISTS ct_audit (
  seq       bigint      PRIMARY KEY,
  at        timestamptz NOT NULL,
  actor     text        NOT NULL,
  kind      text        NOT NULL,
  run_id    text        NULL,
  payload   text        NOT NULL,
  prev_hash text        NOT NULL,
  hash      text        NOT NULL
);
-- A trigger (ct_audit_append_only) raises an error on any UPDATE or DELETE of ct_audit,
-- so the database itself enforces append-only on top of the hash chain.
```

The schema is created on startup. The in-memory store (default) has the same behaviour and is used by the tests.

# Roadmap

## Principle for the hackathon
**If time runs short, cut agent features, not checks.** The Control Tower is the product; the agent exists to show
it working.

## Now (hackathon build)

| Area | Scope | State |
|---|---|---|
| Control Tower core | Mandate filter, 16 built-in rules, stages, untrusted-text handling, claim scanning | Built |
| Error lifecycle | Incidents, self-correction, breakers, fix templates, replay, one-click approval, eval cases | Built |
| Audit log | Hash-chained, verifiable | Built |
| TBC Online Installments | Live sandbox client + simulator; poller; auto-confirm at status 5 | Built (statuses after 0 simulated until TBC gives a test customer) |
| Flitt cards | Saved-card charge, status, refund, signature, callbacks + simulator | Built (live mode needs a rectoken and a tunnel) |
| MCP tools | All tools in [api.md](api.md) | Built |
| Agent | MCP client, provider-agnostic, scripted provider with injectable mistakes | Built (LLM provider to be chosen) |
| Eval runner | Saved cases + scripted scenarios, errors per 100 actions | Built |
| Dashboard | Overview, runs, incidents, approvals, breakers, rules, audit, eval cases | Built |

## Before the demo (team to-do)

1. Choose the LLM provider; run the eval suite on each candidate; pick by measured error rate.
2. Ask the organisers for a TBC installment test customer (else keep statuses 2 → 8 simulated and labelled).
3. Register our own TBC installments app at myapps.tbcbank.ge (shared sample keys can be revoked).
4. Decide whether to run Flitt live in test mode (needs a tunnel for callbacks and a first purchase for a rectoken).
5. Buy a domain for UCP payment handler schemas if we show the UCP profile.
6. Rehearse the live red-team moment: a judge types a malicious product description and watches it get caught.

## Next (after the hackathon)

| Item | Why |
|---|---|
| UCP ingestion: merchant feeds (CSV, WooCommerce, Shopify) → cleaned, validated catalog with field-level sources; `/.well-known/ucp` profiles hosted for merchants | Merchants build nothing |
| Merchant inbox for data problems (price/stock mismatch, planted text) with one-click answers | Route errors to whoever can fix them |
| Full AP2 SD-JWT mandates (intent → cart mandate bound by checkout hash) signed in the TBC app | Standards-grade mandates |
| Gradual rollout of approved rules (share of traffic first, automatic rollback if errors rise) | Safer fixes |
| Required-disclosure rules for credit offers (effective rate, total cost, number of payments), checked against National Bank of Georgia requirements | Catch what the agent leaves out, not only what it gets wrong |
| Georgian-language claim scanning | Real users write in Georgian |
| Refund and dispute handling (Flitt reverse; installment returns prepared as a package for TBC) | The most manual part of payments today |
| BIS reconciliation and supplier payouts that stop for a person to sign in TBC's business bank | Back office automation with TBC's own human-approval step |
| Postgres hardening: app role without UPDATE/DELETE on `audit`; per-tenant data; backups | Production readiness |
| Operator auth and roles on the dashboard | Only authorised people may loosen anything |

## Bigger picture (pitch "where this goes")

1. **TBC as the hub for AI shopping in Georgia.** All merchants' catalogs in one index run by TBC; any agent can buy
   from any TBC merchant through the Control Tower.
2. **Automatic merchant onboarding.** Registry checks, contract, integration, TBC's sandbox tests and a go-live
   package for one approval by a TBC employee.
3. **After-sale operations.** Disputes, returns, refunds and reconciliation in one system with checked evidence.
4. **Merchant financing.** Trustworthy sales and returns data lets TBC offer working capital automatically.
5. **TBC-certified agents.** An agent version must pass the eval suite (real past mistakes) in shadow mode before it
   may touch TBC's APIs.

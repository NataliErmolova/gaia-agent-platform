# Control Tower dashboard

Next.js (App Router) dashboard for the Control Tower: overview metrics, runs with the agent's timeline, incidents
(the agent's claim next to the real data), one-click fix approvals, the kill switch, rules, the hash-chained audit
log and regression eval cases. It only talks to the Control Tower REST API (`../docs/api.md`, section 2).

```bash
npm install
npm run dev      # http://localhost:3200
npm run build && npm start   # production, port 3200
npm run lint
```

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:5080` | Control Tower base URL, as reached from the browser (CORS must allow the dashboard origin) |

Human actions (approve/reject a fix, resume a capability, disable a rule) are sent with the operator name typed in
the page header and are recorded in the audit log. Pausing is allowed for anyone; resuming and disabling are
"loosening" and always human.

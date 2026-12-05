# Control Tower demo website

A Next.js (App Router) site that shows the Control Tower working, in panels a judge can read at a glance:

| Screen | What it shows |
|---|---|
| **Live** | Start a run (card or installments, mistakes to inject, "ask me before buying"), or plant a red-team product. Three windows: **Chat** (you ↔ the agent, with Buy and Sign in TBC buttons; messages the Tower stopped are struck through), **Agent** (signed mandate, chosen product, every step, the options as a price chart), **Control Tower** (checks, what was stopped, the agent's claim next to the real data, paused capabilities) |
| **Overview** | Checks run, allowed, stopped, % fixed by itself, fixed by people, median time to fix; actions per minute; mistakes by rule and by shop |
| **Approvals** | Each proposed fix: the evidence, the new rule, the replay (mistakes it stops vs good actions it would stop), Approve / Reject signed with your name |
| **Purchases** | Every run; open one to replay it in the same three windows |
| **Rules** | Built-in rules and rules added by approved fixes, with how often each stopped a mistake |
| **Audit** | The hash-chained log in plain words, with a tamper check |

It talks to the Control Tower REST API (`../docs/api.md`) and to the agent's run starter (`gaia-agent serve`).

```bash
npm install
npm run dev                  # http://localhost:3200
npm run build && npm start   # production, port 3200
npm run lint
```

| Variable | Default | Meaning |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:5080` | Control Tower, as reached from the browser (CORS must allow this site's origin) |
| `NEXT_PUBLIC_RUNNER_URL` | `http://localhost:5090` | Run starter for the Live screen; when it doesn't answer the header shows "Runner offline" |
| `NEXT_DIST_DIR` | `.next` | Build folder, so a preview build can sit beside the served one |

Both URLs are baked in at build time.

## UI library

`components/system` is a **copy** of the Nairos website's design system (never imported across repos), with:

- `components/system/icons.ts`: the one icon module, mapping the website's Font Awesome Pro icons to Font Awesome Free
  equivalents (no private registry needed);
- `lib/ai`: a no-op stand-in for the website's assistant bridge (the components call it; nothing registers);
- skipped families: Map, Team, Permit and the space-window modal (`AppWindowModal`);
- one addition: `Composer/ChatThread.tsx`, a two-sided chat (the website only had one-sided message previews).

Tokens, Tailwind v3 config and the FiraGO font come from the website as well. The copied folders are excluded from
lint (`eslint.config.mjs`); this site's own code (`app/`, `components/demo/`, `lib/api.ts`, `lib/words.ts`) is linted.
`lib/words.ts` turns every code the API sends (tools, rules, stages, `*` = "All shops") into plain words.

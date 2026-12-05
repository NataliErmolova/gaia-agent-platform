# Control Tower demo website

A Next.js (App Router) site that shows the Control Tower working, in panels a judge can read at a glance:

| Screen | What it shows |
|---|---|
| **Live** | Start a run (card or installments, mistakes to inject, "ask me before buying"), or plant a red-team product. Three windows: **Chat** (you ↔ the agent, with Buy and Sign in TBC buttons; messages the Tower stopped are struck through), **Agent** (signed mandate, chosen product, every step, the options as a price chart), **Control Tower** (checks, what was stopped, the agent's claim next to the real data, paused capabilities) |
| **Overview** | Checks run, allowed, stopped, % fixed by itself, fixed by people, median time to fix; actions per minute; mistakes by rule and by shop |
| **Approvals** | Each proposed fix: the evidence, the new rule, the replay (mistakes it stops vs good actions it would stop), Approve / Reject (recorded as "Demo operator") |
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

## UI

Written for this project on open-source parts only:

| Part | Used for |
|---|---|
| Tailwind CSS v3 + `tailwindcss-animate` | All styling; the theme is CSS variables in `app/globals.css` (TBC blue, GAIA violet accent, light by default, dark on `.dark`) |
| Radix UI primitives | Tabs (segmented switches), Switch, Tooltip, Dialog (side sheet), Collapsible, Slot |
| shadcn/ui-style wrappers | `components/ui/*`: small components in the shadcn pattern (`cva` + `tailwind-merge`) |
| lucide-react | Icons |
| framer-motion | The mandate build, feed entrances, the presenter's pointer, chapter swaps |
| recharts | The actions-per-minute chart on Overview |
| sonner | Toasts |
| `next/font/google` | Inter (Latin) and Noto Sans Georgian |

Layout: `components/app/blocks.tsx` (panels, stats, rows, empty states, bars) and `components/app/chat.tsx`
(the two-sided chat). Demo screens: `components/demo/*`. `lib/motion.ts` holds the demo's timing.

**Languages.** The switch in the sidebar footer (an icon in the phone header) turns the whole site English or
Georgian; it is remembered per browser (`ct-lang`), English by default, and new runs start in that language, so the
agent's messages match. Every word lives in `lib/i18n.ts` (`useT()` gives the words, `money`, `day`, `time`,
`rule`, `shop`, `capability`, `step`, `status`). The API names rules and writes facts in English: Georgian rule
names come from the rule id (or, for rules added by fixes, their template), and `lib/words.ts` rewrites the
Control Tower's expected/actual facts into Georgian keeping the real values. Product and shop names, TBC, GAIA and
Control Tower stay in Latin letters. Every Georgian string is listed for proofreading in `public/georgian.html`,
section 7 (rebuild its rows from the dictionary when words change).

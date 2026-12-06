// Test scripts call /demo-admin/*, which requires X-Demo-Admin-Token when DEMO_ADMIN_TOKEN is set (run.sh sets it from
// ../../.demo-secrets.env). Import first: it adds the header to every fetch to a /demo-admin path.
import fs from "node:fs";
if (!process.env.DEMO_ADMIN_TOKEN) try { for (const l of fs.readFileSync(new URL("../../.demo-secrets.env", import.meta.url), "utf8").split("\n")) { const m = l.match(/^(\w+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; } } catch {}
const f0 = globalThis.fetch;
globalThis.fetch = (u, o = {}) => (String(u?.url ?? u).includes("/demo-admin") && process.env.DEMO_ADMIN_TOKEN
  ? f0(u, { ...o, headers: { ...Object.fromEntries(new Headers(o.headers || {})), "x-demo-admin-token": process.env.DEMO_ADMIN_TOKEN } }) : f0(u, o));

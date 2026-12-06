// Human step, automated: save a Flitt test card via the UI API + Flitt's hosted page.
import fs from 'fs'; import { execFileSync } from 'child_process';
const B = process.env.BASE || 'http://100.80.255.1:8880', T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
const J = (u, b) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': T }, body: JSON.stringify(b) }).then(r => r.json());
const s = await J('/api/card/start', {}); execFileSync('node', ['scripts/flitt-pay.js', s.checkout_url, process.argv[2] || '4444555511116666']);
console.log(await J('/api/card/check', {}));

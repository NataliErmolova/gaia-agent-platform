// Talk to the agent from the terminal: node scripts/chat.js "message" [--reset]
import fs from 'fs';
const B = process.env.BASE || 'http://100.80.255.1:8880', T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
const J = (u, b) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': T }, body: JSON.stringify(b) }).then(r => r.json());
if (process.argv.includes('--reset')) await J('/api/reset', {});
const r = await J('/api/chat', { message: process.argv[2] }); console.log(r.reply || r);

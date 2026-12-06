// Solana devnet rail checks, independent of the LLM and of the control-plane state: tGEL transfers with an AP2 memo
// verified over RPC, escrow hold → capture / release, and the x402 handshake against Zoommer (402 → pay → 200, replay
// refused). Writes SOLANA-PROOF.md with every Explorer link. Usage: node scripts/e2e-solana.js
import fs from 'fs'; import * as sol from '../src/solana.js'; import { solMove } from '../src/rails.js';
const Z = process.env.ZOOMMER || 'http://100.80.255.1:4300';
let pass = 0, fail = 0; const links = [];
const ok = (c, m, x) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m, JSON.stringify(x ?? '')?.slice(0, 220)); };
const bal = async n => Math.round(Number(await sol.balance(n)) * 100); // minor units (sol.balance returns whole tGEL)
const memoOf = async sig => (await sol.conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }))?.meta?.logMessages?.find(l => /Memo/.test(l) && /ap2:|x402:/.test(l));
ok(sol.ready(), 'devnet wallets + tGEL mint configured', sol.mint().toBase58());
for (const n of ['user', 'agent', 'escrow', 'merchant']) console.log('  ', n, sol.pub(n), (await bal(n)) / 100, 'tGEL');
// test setup: the agent session wallet is empty unless a mandate is active (revoke sweeps it), so fund it for this suite
{ const a = await bal('agent'); if (a < 2000) { const f = await solMove('user', 'agent', 2000 - a, 'e2e-solana: fund session wallet'); ok(f.ok, 'setup: user → agent session wallet funded for the rail test', f.explorer); } }
// 1 escrow hold with a memo, then capture to the merchant. The memo here is a fixed placeholder in the AP2 format; memos
// carrying REAL mandate transaction ids are checked in e2e-agent.js / e2e-ui.js (read back from devnet) and SOLANA-PROOF.md.
const h = 'ap2:' + 'a'.repeat(43), e0 = await bal('escrow'), m0 = await bal('merchant');
let r = await solMove('agent', 'escrow', 500, h); ok(r.ok && /explorer/.test(r.explorer), 'hold: agent → escrow 5.00 tGEL, verified over RPC', r.confirm_ms + 'ms'); links.push(['escrow hold (AP2 memo)', r.explorer]);
ok((await memoOf(r.sig))?.includes(h), 'memo round-trips on chain (placeholder in AP2 format; real mandate memos: e2e-ui / e2e-agent)', await memoOf(r.sig));
ok((await bal('escrow')) - e0 === 500, 'escrow balance +5.00');
r = await solMove('escrow', 'merchant', 500, 'capture:' + h.slice(4, 20)); ok(r.ok, 'capture: escrow → Zoommer'); links.push(['escrow capture', r.explorer]);
ok((await bal('merchant')) - m0 === 500, 'merchant balance +5.00');
// 2 hold then refund to the shopper
const u0 = await bal('user'); r = await solMove('agent', 'escrow', 300, h); links.push(['escrow hold 2', r.explorer]);
r = await solMove('escrow', 'user', 300, 'refund:' + h.slice(4, 20)); ok(r.ok && (await bal('user')) - u0 === 300, 'refund: escrow → shopper 3.00, verified', r.confirm_ms + 'ms'); links.push(['escrow refund', r.explorer]);
// 3 x402 against Zoommer
const url = `${Z}/ext/x402/verified-stock/900001`;
const a = await fetch(url); const reqH = a.headers.get('payment-required');
ok(a.status === 402 && !!reqH, 'x402: 402 Payment Required with PAYMENT-REQUIRED header', a.status);
const req = JSON.parse(Buffer.from(reqH, 'base64').toString()); const acc = req.accepts?.[0];
ok(acc?.payTo === sol.pub('merchant') && acc?.asset === sol.mint().toBase58() && +acc.amount === 1, 'x402: pay 0.01 tGEL to Zoommer\'s wallet on solana-devnet', acc);
r = await solMove('agent', 'merchant', +acc.amount, 'x402:' + String(acc.resource).slice(0, 60)); links.push(['x402 micro-fee', r.explorer]);
const sigHdr = Buffer.from(JSON.stringify({ x402Version: 2, scheme: 'exact', network: 'solana-devnet', payload: { signature: r.sig } })).toString('base64');
const b = await fetch(url, { headers: { 'PAYMENT-SIGNATURE': sigHdr } }); const body = await b.json().catch(() => ({}));
ok(b.status === 200 && !!b.headers.get('payment-response'), 'x402: retry with PAYMENT-SIGNATURE → 200 + PAYMENT-RESPONSE', body);
const c = await fetch(url, { headers: { 'PAYMENT-SIGNATURE': sigHdr } }); ok(c.status === 402 || c.status === 409, 'x402: replayed signature refused', c.status);
const bogus = Buffer.from(JSON.stringify({ x402Version: 2, scheme: 'exact', network: 'solana-devnet', payload: { signature: links[0][1].split('/tx/')[1].split('?')[0] } })).toString('base64');
const d = await fetch(url, { headers: { 'PAYMENT-SIGNATURE': bogus } }); ok(d.status !== 200, 'x402: a transaction that did not pay Zoommer is refused', d.status);
const prev = fs.existsSync('SOLANA-PROOF.md') ? '' : '';
fs.writeFileSync('SOLANA-PROOF.md', `# Solana devnet proof (real transactions)\n\nRun ${new Date().toISOString()} by \`node scripts/e2e-solana.js\`. Token: tGEL \`${sol.mint().toBase58()}\` (2 decimals, devnet).\nWallets: user \`${sol.pub('user')}\`, session/agent \`${sol.pub('agent')}\`, escrow \`${sol.pub('escrow')}\`, Zoommer \`${sol.pub('merchant')}\`.\n\n` + links.map(([k, l]) => `- ${k}: ${l}`).join('\n') + '\n\nThe UI end-to-end run (data/e2e-ui/results.md) adds the purchase / refund / x402 links from the chat flows.\n' + prev);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

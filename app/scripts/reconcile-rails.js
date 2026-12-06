// Rail reconciliation: does every payment the control plane recorded match what the RAILS say?
// Flitt: signed Status API per psp_reference. Solana: devnet transactions (payment into escrow, refund, release, x402).
// Also rebuilds each spending mandate's spend from the rails and compares it with the control plane's ledger.
// Read-only (GET /api/state + /api/audit, Flitt Status, devnet RPC). Writes RECONCILE-RAILS.md.
import fs from 'fs'; import * as flitt from '../src/flitt.js'; import * as sol from '../src/solana.js';
const B = process.env.BASE || 'http://100.80.255.1:8880', T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
const get = p => fetch(B + p, { headers: { 'x-ui-token': T } }).then(r => r.json());
const st = await get('/api/state'); const audit = await get('/api/audit?n=20000');
const since = audit.filter(e => e.type === 'demo.reset').at(-1)?.at || '';
const rows = []; let pass = 0, fail = 0; const row = (id, what, ok, detail) => { ok ? pass++ : fail++; rows.push(`| ${ok ? 'PASS' : 'FAIL'} | ${id} | ${what} | ${String(detail).replace(/\|/g, '/').slice(0, 220)} |`); };
const spendFromRails = {}; let escrowHeld = 0; const known = new Set();
const gelS = m => `${(m / 100).toLocaleString('en-US')}₾`;
const addSpend = (m, amt) => { if (m) spendFromRails[m] = (spendFromRails[m] || 0) + amt; };

for (const p of st.payments) {
  if (!p.psp_reference) {   // nothing was sent to a rail: the control plane must not claim money moved
    row(p.id, `no rail call recorded → status must not be paid/refunded (is ${p.status})`, !['paid', 'refunded', 'capture_pending', 'settlement_unknown'].includes(p.status), p.status);
    continue;
  }
  if (p.rail === 'flitt') {
    const s = await flitt.status(p.psp_reference); const sig = flitt.verify(s);
    const info = (() => { try { return JSON.parse(s.additional_info || '{}'); } catch { return {}; } })();
    const rev = +s.reversal_amount || 0, captured = info.capture_status === 'captured';
    const rail = !s.order_status ? 'no order' : s.order_status === 'reversed' || rev >= p.amount ? (captured ? 'captured then refunded' : 'hold released') : s.order_status === 'approved' ? (captured ? 'captured' : 'held') : s.order_status;
    const expect = { paid: ['captured'], refunded: ['captured then refunded'], failed: ['hold released', 'no order', 'declined', 'expired'], failed_out_of_stock: ['hold released'], blocked: ['no order'], capture_pending: ['held'] }[p.status];
    const same = s.order_id === p.psp_reference && +s.amount === p.amount && s.currency === 'GEL';
    row(p.id, `Flitt ${p.psp_reference}: control plane says "${p.status}" ${gelS(p.amount)}, Flitt says "${rail}" ${s.amount ? gelS(+s.amount) + ' ' + s.currency : ''} (SHA-1 ${sig ? 'valid' : 'INVALID'})`,
      expect?.includes('no order') && rail === 'no order' && String(s.error_code) === '1018' ? true : sig && same && (expect ? expect.includes(rail) : false), `order ${s.order_id || '—'}, amount ${s.amount}, reversal ${rev}`);
    if (rail === 'captured' && +s.amount === p.amount) addSpend(p.mandate_id, p.amount);
  } else {
    const v = await sol.verify(p.psp_reference, sol.pub('escrow'), p.amount);
    const refund = p.refund_explorer && p.refund_explorer.match(/tx\/(\w+)/)?.[1];
    const rv = refund ? await sol.verify(refund, sol.pub('user'), p.amount) : null;
    const release = p.capture_explorer && p.capture_explorer.match(/tx\/(\w+)/)?.[1];
    const rl = release ? await sol.verify(release, sol.pub('merchant'), p.amount) : null;
    const voidSig = p.reversal?.explorer?.match(/tx\/(\w+)/)?.[1]; const vv = voidSig ? await sol.verify(voidSig, sol.pub('agent'), p.amount) : null;
    const rail = !v.ok ? `payment not on chain (${v.reason})` : rv?.ok ? 'paid then refunded' : rl?.ok ? 'paid, escrow released to Zoommer' : vv?.ok ? 'paid, returned to the session wallet' : 'paid into escrow';
    // the control plane's escrow state must be exactly what the chain shows
    const expect = { held: 'paid into escrow', released_to_merchant: 'paid, escrow released to Zoommer', refunded_to_user: 'paid then refunded', returned: 'paid, returned to the session wallet' }[p.escrow];
    const statusOk = { paid: ['held', 'released_to_merchant'], refunded: ['refunded_to_user'], failed: ['returned'], failed_out_of_stock: ['returned'] }[p.status]?.includes(p.escrow);
    const neverLanded = p.status === 'failed' && !p.escrow && !v.ok && !v.unknown;
    row(p.id, `devnet ${p.psp_reference.slice(0, 12)}…: control plane says "${p.status}" / escrow "${p.escrow}", chain says "${rail}"`, neverLanded || (!!statusOk && expect === rail), rail);
    if (p.escrow === 'held') escrowHeld += p.amount;
    for (const x of [p.psp_reference, refund, release, voidSig]) if (x) known.add(x);
    if (v.ok && !rv?.ok && !vv?.ok) addSpend(p.mandate_id, p.amount);   // returned to the session wallet = not spent
  }
}
for (const e of audit.filter(e => e.type === 'x402.paid' && e.at >= since)) {
  const v = await sol.verify(e.data.sig, sol.pub('merchant'), +e.data.amount);
  row(`x402 ${e.data.product_id}`, `fee ${e.data.amount} on devnet`, v.ok, v.ok ? 'confirmed' : v.reason);
  if (v.ok) addSpend(e.data.mandate, +e.data.amount);
}
// escrow wallet: balance = what the ledger says is held, and no escrow transaction the ledger does not know about
const escrowBal = Math.round((await sol.balance('escrow')) * 100);
row('escrow wallet', `devnet balance = sum of payments the control plane holds in escrow (${escrowBal} vs ${escrowHeld})`, escrowBal === escrowHeld, `${sol.pub('escrow')}`);
const escrowTx = await sol.signaturesFor('escrow', since); const unknownTx = escrowTx.filter(x => !x.err && !known.has(x.signature));
row('escrow wallet', `every escrow transaction since the reset is in the ledger (${escrowTx.length} on chain)`, unknownTx.length === 0, unknownTx.map(x => x.signature.slice(0, 16)).join(', ') || 'none unknown');
for (const m of st.mandates.filter(m => m.kind === 'spending')) {
  const r = spendFromRails[m.id] || 0;
  row(`mandate ${m.id}`, `spend rebuilt from the rails = ledger spent (${r} vs ${m.spent_minor})`, r === m.spent_minor, `cap ${m.policy.cap_gel * 100}`);
}
const md = [`# Rail reconciliation\n\nGenerated by \`scripts/reconcile-rails.js\` — ${new Date().toISOString()}. Every payment of the current demo run ` +
  `(since the last reset, ${since}) is compared with what the rails say: Flitt's signed Status API per order, and devnet transactions ` +
  `(payment into escrow, refund, release, return, x402), including order id, amount and currency on Flitt and the escrow state on ` +
  `Solana. The escrow wallet's balance must equal what the ledger holds, and every escrow transaction since the reset must be in the ledger. ` +
  `Each spending mandate's spend is rebuilt from the rails alone (captured Flitt orders, Solana payments not refunded, x402 fees) and compared with the control plane's ledger.\n\n**${pass} pass, ${fail} fail.**\n`,
  '| Result | Item | Check | Detail |', '|---|---|---|---|', ...rows];
fs.writeFileSync(new URL('../RECONCILE-RAILS.md', import.meta.url), md.join('\n') + '\n');
console.log(`${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);

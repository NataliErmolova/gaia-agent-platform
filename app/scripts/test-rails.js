// Rail test on the LIVE payment path: src/rails.js (what payments.js calls), real Flitt sandbox, saved-card preauth.
// hold → capture → refund; hold → reverse (release); every step re-read via the signed Status API.
import * as R from '../src/rails.js'; import * as flitt from '../src/flitt.js'; import { execFileSync } from 'child_process';
let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m, JSON.stringify(x ?? '').slice(0, 200)); };
const id = t => `gaia-rails-${t}-${Date.now()}`;
const c = id('card'), cu = await flitt.checkoutUrl({ order_id: c, order_desc: 'save card', amount: 100, required_rectoken: 'Y' });
execFileSync('node', ['scripts/flitt-pay.js', cu.checkout_url, '4444555511116666']);
const rectoken = (await flitt.status(c)).rectoken; ok(!!rectoken, 'card saved on Flitt hosted page → rectoken', !!rectoken);
let o = id('cap'); let h = await R.flittHold({ order_id: o, amountMinor: 3900, rectoken, desc: 'rails test', merchant_data: 'ap2-test' });
ok(h.ok && h.v.status === 'approved' && h.v.sig_ok, 'flittHold: saved-card preauth, Status API approved, SHA-1 verified', { status: h.v.status, capture: h.v.capture_status });
ok(h.v.capture_status === 'hold', 'hold is not captured yet', h.v.capture_status);
const cp = await R.flittCapture(o, 3900); ok(cp.ok && cp.v.capture_status === 'captured', 'flittCapture: captured per Status API', cp.v.capture_status);
const rf = await R.flittReverse(o, 3900, 'rails test refund'); ok(rf.ok && rf.v.status === 'reversed', 'flittReverse after capture: refunded (reversed)', { status: rf.v.status, amount: rf.v.reversal_amount });
o = id('rel'); h = await R.flittHold({ order_id: o, amountMinor: 1900, rectoken, desc: 'rails test', merchant_data: 'ap2-test' }); ok(h.ok, 'second hold', h.v.status);
const rv = await R.flittReverse(o, 1900, 'rails test release'); ok(rv.ok && rv.v.status === 'reversed', 'flittReverse of a hold: released, never captured', { status: rv.v.status, capture: rv.v.capture_status });
const bad = await R.flittHold({ order_id: id('bad'), amountMinor: 1900, rectoken: 'not-a-token', desc: 'rails test', merchant_data: 'x' }).catch(e => ({ ok: false, reason: e.message }));
ok(bad.ok === false, 'invalid card token: hold not ok, nothing to capture', bad.reason);
console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);

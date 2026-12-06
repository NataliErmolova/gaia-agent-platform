// Contract test: the Flitt handler through the UcpPaymentHandler interface, real sandbox (hold/capture/refund, hold/release, saved card).
import { flittHandler as h } from '../src/handlers.js'; import * as flitt from '../src/flitt.js'; import { execFileSync } from 'child_process';
let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m, JSON.stringify(x).slice(0, 200)); };
const cart = a => ({ checkout_id: 'chk_t', total: { amount: a, currency: 'GEL' }, merchant_id: 'zoommer', intent_mandate_hash: 'x', hash: 'f'.repeat(64) });
const id = t => `gaia-ztac-h-${t}-${Date.now()}`, pay = (u, c = '4444555511116666') => execFileSync('node', ['scripts/flitt-pay.js', u, c]);
let o = id('hold'), r = await h.authorizeOrHold({}, cart(6500), o, { capture: false });
ok(r.state === 'awaiting_customer' && r.customer_url, 'hold -> hosted page', r); pay(r.customer_url);
ok((await h.getStatus(o)).state === 'held', 'status after paying = held', await h.getStatus(o));
ok((await h.captureOrRelease(o, cart(6500).total, 'capture')).state === 'paid', 'capture', 0);
ok((await h.getStatus(o)).state === 'paid', 'status after capture = paid', await h.getStatus(o));
ok((await h.refundOrReverse(o, cart(6500).total, 'defect')).state === 'refunded', 'refund after capture', 0);
ok((await h.getStatus(o)).state === 'refunded', 'status = refunded', await h.getStatus(o));
o = id('rel'); r = await h.authorizeOrHold({}, cart(6500), o, { capture: false }); pay(r.customer_url);
ok((await h.captureOrRelease(o, cart(6500).total, 'release')).state === 'released', 'release hold', 0);
// saved card, server-to-server hold then capture (human not present)
const c = id('card'), cu = await flitt.checkoutUrl({ order_id: c, order_desc: 'save card', amount: 100, required_rectoken: 'Y' }); pay(cu.checkout_url);
const tok = (await flitt.status(c)).rectoken; ok(!!tok, 'rectoken from saved card', !!tok);
o = id('rec'); r = await h.authorizeOrHold({}, cart(4500), o, { capture: false, rectoken: tok }); ok(r.state === 'held', 'saved card preauth hold, no human', r);
ok((await h.captureOrRelease(o, cart(4500).total, 'capture')).state === 'paid', 'capture saved-card hold', 0);
o = id('dec'); r = await h.authorizeOrHold({}, cart(100), o); pay(r.customer_url, '4444111155556666');
ok((await h.getStatus(o)).state !== 'paid', 'decline card never paid', await h.getStatus(o));
console.log(`\n${pass} passed, ${fail} failed`);

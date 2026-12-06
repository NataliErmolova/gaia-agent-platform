// AP2 v0.2 mandate tests through the sidecar (official SDK): open → closed (agent / human) → verify, constraint
// violations (auto-limit, budget, wrong item), receipts. Uses a throwaway merchant key to sign a UCP-shaped checkout
// exactly like Zoommer does (detached JWS over JCS), so it runs without Zoommer.
import crypto from 'crypto'; import * as jose from 'jose';
import { jcs, verifyDetached } from '../src/keys.js';
const SC = 'http://127.0.0.1:8881';
const post = async (p, b) => { const r = await fetch(SC + p, { method: 'POST', body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.error); return j; };
let pass = 0, failN = 0; const t = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); ok ? pass++ : failN++; };
const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const mjwk = { ...privateKey.export({ format: 'jwk' }), kid: 'test-merchant' }; const { d, ...mpub } = mjwk;
async function signedCheckout(items, id = 'chk_' + crypto.randomBytes(4).toString('hex')) {
  const line_items = items.map((it, i) => ({ id: 'li_' + i, item: { id: it.id, title: it.title, price: it.price }, quantity: 1, totals: [{ type: 'subtotal', amount: it.price }, { type: 'total', amount: it.price }] }));
  const sum = items.reduce((a, i) => a + i.price, 0);
  const c = { ucp: { version: '2026-08-25' }, id, merchant: { id: 'zoommer', name: 'Zoommer', website: 'https://zoommer.ge' }, status: 'ready_for_complete', currency: 'GEL', line_items,
    totals: [{ type: 'subtotal', amount: sum }, { type: 'total', amount: sum }], links: [{ type: 'privacy_policy', url: 'https://zoommer.ge/privacy' }] };
  const jws = await new jose.CompactSign(Buffer.from(jcs(c))).setProtectedHeader({ alg: 'ES256', kid: 'test-merchant' }).sign(crypto.createPrivateKey({ key: mjwk, format: 'jwk' }));
  const [h, , s] = jws.split('.'); const v = await verifyDetached(`${h}..${s}`, c, [mpub]);
  if (!v.ok) throw new Error('detached verify failed: ' + v.reason); return v.compact;
}
const Z = { id: 'zoommer', name: 'Zoommer', website: 'https://zoommer.ge' }, card = { id: 'flitt-card-6666', type: 'card' };
const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
const pm = amt => ({ payee: Z, payment_amount: { amount: amt, currency: 'GEL' }, payment_instrument: card });
const aud = { checkout_aud: 'https://zoommer.ge', payment_aud: 'gaia-control-plane' };

// spending mandate: auto ≤ 200 GEL, budget 3000 GEL
const open = await post('/open', { checkout: { exp, constraints: [{ type: 'checkout.allowed_merchants', allowed: [Z] }] },
  payment: { exp, constraints: [{ type: 'payment.amount_range', currency: 'GEL', max: 20000 }, { type: 'payment.budget', max: 3000, currency: 'GEL' }, { type: 'payment.agent_recurrence', frequency: 'ON_DEMAND' }, { type: 'payment.allowed_payees', allowed: [Z] }, { type: 'payment.allowed_payment_instruments', allowed: [card] }] } });
t('open mandates signed (vct open.1)', open.open_payment_payload.vct === 'mandate.payment.open.1' && open.open_checkout_payload.vct === 'mandate.checkout.open.1');
async function agentPay(items, amount, ctx = {}, o = open) {
  const cj = await signedCheckout(items), nonce = crypto.randomBytes(8).toString('hex');
  const c = await post('/closed/agent', { open_checkout: o.open_checkout, open_payment: o.open_payment, checkout_jwt: cj, payment_mandate: pm(amount), nonce, ...aud });
  return post('/verify', { checkout_mandate: c.checkout_mandate, payment_mandate: c.payment_mandate, checkout_jwt: cj, nonce, ...aud, open_checkout_hash: o.open_checkout_hash, context: ctx });
}
const charger = { id: 'zm-charger', title: 'USB-C charger 25W', price: 3900 };
let v = await agentPay([charger], 3900, { total_amount: 0, total_uses: 0 });
t('39 GEL within auto-limit: agent-signed chain verifies', v.ok, v.violations.join('; '));
const phone = { id: 'zm-phone', title: 'Phone', price: 149900 };
v = await agentPay([phone], 149900, { total_amount: 0 });
t('1499 GEL over auto-limit: agent cannot sign it (amount_range)', !v.ok && v.violations.some(x => /exceeds maximum/.test(x)), v.violations[0]);
v = await agentPay([charger], 3900, { total_amount: 299000 });
t('cumulative budget: 2990 spent + 39 > 3000 rejected', !v.ok && v.violations.some(x => /budget/.test(x)), v.violations.find(x => /budget/i.test(x)));
// human present (Approve + OTP): closed mandates signed by the trusted-surface key
const cj = await signedCheckout([phone]);
const h = await post('/closed/human', { checkout_jwt: cj, payment_mandate: pm(149900) });
v = await post('/verify', { checkout_mandate: h.checkout_mandate, payment_mandate: h.payment_mandate, checkout_jwt: cj });
t('1499 GEL human-present mandates verify', v.ok && v.mode === 'human_present', v.violations.join('; '));
const cj2 = await signedCheckout([phone]);
v = await post('/verify', { checkout_mandate: h.checkout_mandate, payment_mandate: h.payment_mandate, checkout_jwt: cj2 }).catch(e => ({ ok: false, violations: [e.message] }));
t('mandate replayed on another checkout is rejected', !v.ok, v.violations[0]);
// watch mandate: line_items + payment.reference
const iph = [{ id: 'zm-iphone16-128-teal', title: 'iPhone 16 128GB Teal' }, { id: 'zm-iphone16-128-pink', title: 'iPhone 16 128GB Pink' }];
const w = await post('/open', { bind_reference: true, checkout: { exp, constraints: [{ type: 'checkout.allowed_merchants', allowed: [Z] }, { type: 'checkout.line_items', items: [{ id: 'watched', acceptable_items: iph, quantity: 1 }] }] },
  payment: { exp, constraints: [{ type: 'payment.amount_range', currency: 'GEL', max: 230000 }, { type: 'payment.budget', max: 2300, currency: 'GEL' }, { type: 'payment.agent_recurrence', frequency: 'ON_DEMAND', max_occurrences: 1 }, { type: 'payment.allowed_payees', allowed: [Z] }] } });
v = await agentPay([{ ...iph[0], price: 225000 }], 225000, { total_amount: 0, total_uses: 0 }, w);
t('watch: iPhone 16 at 2250 GEL satisfies open mandate (line_items + reference)', v.ok, v.violations.join('; '));
v = await agentPay([{ id: 'zm-other', title: 'Other phone', price: 100000 }], 100000, { total_amount: 0, total_uses: 0 }, w);
t('watch: a different product is rejected by checkout.line_items', !v.ok, v.violations[0]);
v = await agentPay([{ ...iph[1], price: 225000 }], 225000, { total_amount: 225000, total_uses: 1 }, w);
t('watch: second use rejected (max_occurrences 1)', !v.ok, v.violations.find(x => /occurrence|budget/i.test(x)));
// receipt
const r = await post('/receipt', { kind: 'payment', iss: 'http://cp', iat: Math.floor(Date.now() / 1000), reference: 'ref123', payment_id: 'pay_1', psp_confirmation_id: 'flitt-1', network_confirmation_id: 'flitt-1' });
t('AP2 PaymentReceipt signed + verified by SDK', r.sdk_verify?.verified === true, JSON.stringify(r.sdk_verify));
console.log(`\n${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);

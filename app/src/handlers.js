// UcpPaymentHandler implementations (contract: src/contracts.ts). Called ONLY by the control plane.
import * as flitt from './flitt.js'; import * as sol from './solana.js';
const gel = amount => ({ amount, currency: 'GEL' });
const FL = s => ({ approved: s.additional_info && JSON.parse(s.additional_info).capture_status === 'hold' ? 'held' : 'paid', declined: 'failed', expired: 'failed', reversed: 'refunded', created: 'awaiting_customer', processing: 'awaiting_customer' }[s.order_status] || 'awaiting_customer');

export const flittHandler = {
  id: 'ge.flitt.handler',
  // opts.capture=false -> preauth hold (reservation); saved card (rectoken) -> server-to-server, else hosted page for the human
  async authorizeOrHold(mandate, cart, orderId, { capture = true, rectoken } = {}) {
    const base = { order_id: orderId, order_desc: `order ${orderId}`, amount: cart.total.amount, merchant_data: cart.hash, ...(capture ? {} : { preauth: 'Y' }) };
    if (rectoken) { const r = await flitt.recurring({ ...base, rectoken }); return { ref: orderId, state: r.order_status === 'approved' ? (capture ? 'paid' : 'held') : r.order_status === 'declined' ? 'failed' : 'awaiting_customer', amount: cart.total, reason: r.error_message || r.response_description }; }
    const r = await flitt.checkoutUrl(base);
    if (r.response_status !== 'success') return { ref: orderId, state: 'failed', amount: cart.total, reason: r.error_message };
    return { ref: orderId, state: 'awaiting_customer', amount: cart.total, customer_url: r.checkout_url };
  },
  async captureOrRelease(ref, amount, action) {
    const r = action === 'capture' ? await flitt.capture(ref, amount.amount) : await flitt.reverse(ref, amount.amount);
    if (r.response_status !== 'success') return { ref, state: 'failed', amount, reason: r.error_message };
    return { ref, state: action === 'capture' ? 'paid' : 'released', amount };
  },
  async refundOrReverse(ref, amount, reason) {
    const r = await flitt.reverse(ref, amount.amount);
    return { ref, state: r.response_status === 'success' && r.reverse_status === 'approved' ? 'refunded' : 'failed', amount, reason: r.error_message || reason };
  },
  async getStatus(ref) { const s = await flitt.status(ref); return { ref, state: FL(s), amount: gel(+s.amount), reason: s.response_description }; },
};

// Solana devnet: hold = agent wallet -> escrow wallet; capture = escrow -> merchant; release = escrow -> user; refund = merchant -> user.
// ref = "<orderId>:<last tx signature>". Every move carries an SPL memo with the cart-mandate hash and is verified on chain.
const REFS = {};
async function move(from, to, amount, memo) {
  const sig = await sol.transfer(from, sol.pub(to), amount.amount, memo);
  const v = await sol.verify(sig, sol.pub(to), amount.amount);
  return { sig, ok: v.ok, reason: v.reason, explorer: sol.explorer(sig), unconfirmed: !v.ok && v.reason?.startsWith('not confirmed') };
}
export const solanaHandler = {
  id: 'org.solana.transfer_handler',
  async authorizeOrHold(mandate, cart, orderId, { capture = true } = {}) {
    const m = await move('agent', capture ? 'merchant' : 'escrow', cart.total, `ap2:${cart.hash.slice(0, 32)}`);
    REFS[orderId] = { state: m.ok ? (capture ? 'paid' : 'held') : m.unconfirmed ? 'unconfirmed' : 'failed', hash: cart.hash, txs: [m.sig] };
    return { ref: orderId, state: REFS[orderId].state, amount: cart.total, explorer: m.explorer, reason: m.reason };
  },
  async captureOrRelease(ref, amount, action) {
    const o = REFS[ref]; if (o?.state !== 'held') return { ref, state: 'failed', amount, reason: 'not held' };
    const m = await move('escrow', action === 'capture' ? 'merchant' : 'user', amount, `${action}:${o.hash.slice(0, 32)}`);
    o.txs.push(m.sig); if (m.ok) o.state = action === 'capture' ? 'paid' : 'released';
    return { ref, state: m.ok ? o.state : 'unconfirmed', amount, explorer: m.explorer, reason: m.reason };
  },
  async refundOrReverse(ref, amount, reason) {
    const o = REFS[ref]; if (o?.state !== 'paid') return { ref, state: 'failed', amount, reason: 'not paid' };
    const m = await move('merchant', 'user', amount, `refund:${o.hash.slice(0, 32)}`);
    o.txs.push(m.sig); if (m.ok) o.state = 'refunded';
    return { ref, state: m.ok ? 'refunded' : m.unconfirmed ? 'unconfirmed' : 'failed', amount, explorer: m.explorer, reason: m.reason || reason };
  },
  async getStatus(ref) { const o = REFS[ref]; return o ? { ref, state: o.state, amount: gel(0), explorer: sol.explorer(o.txs.at(-1)) } : { ref, state: 'failed', amount: gel(0), reason: 'unknown' }; },
};
export const HANDLERS = { flitt: flittHandler, solana: solanaHandler };

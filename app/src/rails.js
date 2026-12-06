// Payment rails, called ONLY by the control plane. Every result is re-read from the rail itself:
// Flitt Status API (+ SHA-1 response signature check) or Solana devnet RPC (confirmed tx + token balance delta).
import * as flitt from './flitt.js'; import * as sol from './solana.js';
import { audit } from './state.js';

// ---------- Flitt (GEL, card) ----------
export const flittInfo = s => { try { return JSON.parse(s.additional_info || '{}'); } catch { return {}; } };
// Read status from Flitt and check: response signature (SHA-1 with merchant secret), order id, amount, currency, merchant.
export async function flittVerified(order_id, amountMinor) {
  const s = await flitt.status(order_id);
  const sigOk = flitt.verify(s), info = flittInfo(s);
  const match = s.order_id === order_id && Number(s.amount) === amountMinor && s.currency === 'GEL' && String(s.merchant_id) === flitt.MERCHANT;
  return { status: s.order_status, capture_status: info.capture_status, sig_ok: sigOk, match, masked_card: s.masked_card,
    response_code: s.response_code, response_description: s.response_description, reversal_amount: s.reversal_amount, raw: s };
}
// Agent purchase on the saved card: merchant-initiated preauth HOLD (no money taken until Zoommer confirms stock).
export async function flittHold({ order_id, amountMinor, rectoken, desc, merchant_data }) {
  const r = await flitt.recurring({ order_id, order_desc: desc.replace(/[|]/g, '/').slice(0, 200), amount: amountMinor, rectoken, preauth: 'Y', merchant_data });
  audit('flitt.recurring_preauth', { order_id, response_status: r.response_status, order_status: r.order_status, error: r.error_message, response_signature_ok: flitt.verify(r) });
  const v = await flittVerified(order_id, amountMinor);
  const ok = v.sig_ok && v.match && v.status === 'approved';
  audit(ok ? 'payment.verified' : 'payment.not_verified', { rail: 'flitt', step: 'hold', order_id, status_api: v.status, capture_status: v.capture_status, sha1_signature: v.sig_ok ? 'verified' : 'INVALID', amount_match: v.match, masked_card: v.masked_card }, ok ? 'ok' : 'warn');
  return { ok, v, reason: ok ? null : `Flitt: ${v.status || "declined (no order created)"}${v.response_description ? ' – ' + v.response_description : ''}` };
}
export async function flittCapture(order_id, amountMinor) {
  const c = await flitt.capture(order_id, amountMinor).catch(e => ({ response_status: 'transport_error', error_message: e.message }));
  const v = await flittVerified(order_id, amountMinor).catch(() => ({}));
  const ok = c.response_status === 'success' && v.sig_ok && v.capture_status === 'captured';
  audit(ok ? 'payment.verified' : 'payment.not_verified', { rail: 'flitt', step: 'capture', order_id, capture_status: v.capture_status, sha1_signature: v.sig_ok ? 'verified' : 'INVALID', error: c.error_message }, ok ? 'ok' : 'warn');
  return { ok, v, reason: ok ? null : c.error_message || v.capture_status };
}
// Release a hold or refund a captured payment: Flitt reverse, then re-read status.
// Never throws: a transport error is { ok: false, unknown: true } and the caller routes it to human review.
export async function flittReverse(order_id, amountMinor, why) {
  const r = await flitt.reverse(order_id, amountMinor).catch(e => ({ response_status: 'transport_error', error_message: e.message, unknown: true }));
  // decided by Flitt's SIGNED Status, not by the reverse reply (a lost reply after a successful reverse is still a reverse)
  const done = v => !!v && v.sig_ok && v.match && (v.status === 'reversed' || Number(v.reversal_amount) >= amountMinor);
  let v = await flittVerified(order_id, amountMinor).catch(() => null);
  // Flitt said the reverse succeeded but Status has not caught up yet: re-read a few times before deciding
  for (let i = 0; i < 3 && !done(v) && r.response_status === 'success'; i++) { await new Promise(res => setTimeout(res, 2000)); v = await flittVerified(order_id, amountMinor).catch(() => null); }
  const ok = done(v);
  // a successful reverse reply that Status never confirms is unknown (human review), not a definite failure
  const unknown = !ok && (!v || !v.sig_ok || r.response_status !== 'failure');
  audit(ok ? 'refund.verified' : 'refund.failed', { rail: 'flitt', order_id, why, reverse_status: r.reverse_status, status_api: v?.status, reversal_amount: v?.reversal_amount, sha1_signature: v?.sig_ok ? 'verified' : 'n/a', error: r.error_message, unknown }, ok ? 'ok' : 'warn');
  return { ok, unknown, v: v || {}, error: r.error_message };
}
// "No order at Flitt" only when the Status API answers 1018 (Order not found) every time over ~60 s: one failure reply
// (unsigned, possibly transient) is never proof that nothing is held.
export async function flittNoOrder(order_id, ms = +process.env.FLITT_NOORDER_MS || 60000) {
  for (let i = 0; i < 4; i++) { const s = await flitt.status(order_id).catch(() => null); if (!s || String(s.error_code) !== '1018' || s.order_status) return false; if (i < 3) await new Promise(r => setTimeout(r, ms / 3)); }
  return true;
}

// ---------- Solana devnet (tGEL test SPL token, 2 decimals) ----------
// Wallets: user (shopper), agent (capped session wallet, funded with exactly the mandate cap), escrow (holds the
// purchase until delivery + claim window), merchant (Zoommer). Every transfer carries an SPL memo.
export async function solMove(from, to, amountMinor, memo) {
  let sig; try { sig = await sol.transfer(from, sol.pub(to), amountMinor, memo); }
  catch (e) { // rejected before it reached the chain (e.g. insufficient funds in simulation): nothing moved
    const reason = /insufficient funds/i.test(JSON.stringify(e.transactionLogs || e.message)) ? `insufficient tGEL in ${from} wallet` : 'send failed: ' + String(e.message).slice(0, 100);
    audit('payment.not_sent', { rail: 'solana', from, to, amount: amountMinor, memo, reason }, 'warn'); return { ok: false, unknown: sol.transient(e) && !!e.sig, sig: e.sig, explorer: e.sig && sol.explorer(e.sig), reason }; }
  const t0 = Date.now(); const v = await sol.verify(sig, sol.pub(to), amountMinor); const ms = Date.now() - t0;
  audit(v.ok ? 'payment.verified' : 'payment.not_verified', { rail: 'solana', from, to, amount: amountMinor, memo, sig, rpc: v.ok ? 'confirmed, balance delta matches' : v.reason, confirm_ms: ms, explorer: sol.explorer(sig) }, v.ok ? 'ok' : 'warn');
  return { ok: v.ok, unknown: !!v.unknown, sig, explorer: sol.explorer(sig), reason: v.reason, confirm_ms: ms };
}
// Re-check a transfer whose verification was inconclusive (RPC down): every 15 s for up to 5 min.
// Sequential (one check at a time, a check can take up to a minute) and done() runs exactly once.
export function recheck(sig, to, amountMinor, done) {
  let n = 0, finished = false;
  const once = v => { if (finished) return; finished = true; audit('solana.recheck', { sig, ok: v.ok, unknown: !!v.unknown, reason: v.reason, attempts: n }, v.ok ? 'ok' : 'warn'); done(v); };
  const tick = async () => { n++; const v = await sol.verify(sig, sol.pub(to), amountMinor).catch(e => ({ ok: false, unknown: true, reason: e.message }));
    if (v.ok || !v.unknown || n >= 20) once(v); else setTimeout(tick, 15000); };
  setTimeout(tick, 15000);
}
// On-chain cap: the agent session wallet holds exactly the mandate cap; it physically cannot pay more.
export async function capSessionWallet(capMinor, memo) {
  const bal = Math.round((await sol.balance('agent')) * 100);
  if (bal === capMinor) return { ok: true, balance: capMinor, note: 'already at cap' };
  const r = bal < capMinor ? await solMove('user', 'agent', capMinor - bal, memo) : await solMove('agent', 'user', bal - capMinor, memo);
  return { ...r, balance: capMinor };
}
export { sol };

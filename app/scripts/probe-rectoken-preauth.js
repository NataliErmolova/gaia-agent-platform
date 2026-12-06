// Probe (real Flitt sandbox): save card -> rectoken -> recurring with preauth=Y (hold) -> status signature -> capture -> reverse.
import * as f from '../src/flitt.js'; import { execFileSync } from 'child_process';
const id = `gaia-cp-card-${Date.now()}`;
const r = await f.checkoutUrl({ order_id: id, order_desc: 'save card', amount: 100, required_rectoken: 'Y', verification: 'Y' });
execFileSync('node', ['scripts/flitt-pay.js', r.checkout_url, '4444555511116666']);
const s0 = await f.status(id); console.log('save card:', s0.order_status, !!s0.rectoken, s0.masked_card, 'sig ok:', f.verify(s0), Object.keys(s0).join(','));
const oid = `gaia-cp-pre-${Date.now()}`;
const h = await f.recurring({ order_id: oid, order_desc: 'agent hold', amount: 3900, rectoken: s0.rectoken, preauth: 'Y' });
console.log('recurring preauth:', h.response_status, h.order_status, h.error_message || '', 'sig ok:', f.verify(h));
let s = await f.status(oid); console.log('status:', s.order_status, s.additional_info, 'sig ok:', f.verify(s));
const c = await f.capture(oid, 3900); console.log('capture:', c.response_status, c.capture_status, 'sig ok:', f.verify(c));
s = await f.status(oid); console.log('status2:', s.order_status, JSON.parse(s.additional_info||'{}').capture_status, 'sig', f.verify(s));
const v = await f.reverse(oid, 3900); console.log('reverse:', v.response_status, v.reverse_status, 'sig', f.verify(v));
s = await f.status(oid); console.log('status3:', s.order_status, s.reversal_amount);

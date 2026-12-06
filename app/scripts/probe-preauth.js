// Gate 2 probe: preauth hold -> capture -> reverse, and preauth hold -> release (reverse without capture). Real Flitt sandbox.
import * as f from '../src/flitt.js'; import { execFileSync } from 'child_process';
async function hold(tag) {
  const id = `gaia-ztac-${tag}-${Date.now()}`;
  const r = await f.checkoutUrl({ order_id: id, order_desc: tag, amount: 6500, preauth: 'Y' });
  execFileSync('node', ['scripts/flitt-pay.js', r.checkout_url, '4444555511116666']);
  const s = await f.status(id); console.log(tag, 'after pay:', s.order_status, 'tran_type', s.tran_type, 'capture', JSON.parse(s.additional_info || '{}').capture_status);
  return id;
}
const a = await hold('preauth-capture');
const c = await f.capture(a, 6500); console.log('capture:', c.response_status, c.capture_status, c.error_message || '');
let s = await f.status(a); console.log('after capture:', s.order_status, JSON.parse(s.additional_info).capture_status, JSON.parse(s.additional_info).capture_amount);
const rv = await f.reverse(a, 6500); console.log('reverse after capture:', rv.response_status, rv.reverse_status, rv.error_message || '');
s = await f.status(a); console.log('final:', s.order_status, 'reversal_amount', s.reversal_amount);
const b = await hold('preauth-release');
const rl = await f.reverse(b, 6500); console.log('release hold:', rl.response_status, rl.reverse_status, rl.error_message || '');
s = await f.status(b); console.log('final:', s.order_status, 'reversal_amount', s.reversal_amount);

import * as f from '../src/flitt.js'; import { execFileSync } from 'child_process';
const id = 'gaia-ztac-probe-' + Date.now(), card = process.argv[2] || '4444555511116666';
const r = await f.checkoutUrl({ order_id: id, order_desc: 'probe', amount: 100, required_rectoken: 'Y' });
console.log(execFileSync('node', ['scripts/flitt-pay.js', r.checkout_url, card], { encoding: 'utf8' }).trim());
const s = await f.status(id); console.log(id, s.order_status, s.masked_card, 'rectoken:', s.rectoken ? 'yes' : 'no', s.response_description);

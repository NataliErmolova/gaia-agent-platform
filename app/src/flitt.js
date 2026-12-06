// Real Flitt API client (sandbox: public test merchant 1549901 / secret "test"). Docs: docs.flitt.com
import crypto from 'crypto';
const BASE = 'https://pay.flitt.com/api';
export const MERCHANT = process.env.FLITT_MERCHANT || '1549901';
const SECRET = process.env.FLITT_SECRET || 'test';
export function sign(params) {
  const vals = Object.keys(params).filter(k => k !== 'signature' && k !== 'response_signature_string' && params[k] !== '' && params[k] != null).sort().map(k => String(params[k]));
  return crypto.createHash('sha1').update([SECRET, ...vals].join('|')).digest('hex');
}
export const verify = p => p.signature === sign(p);
async function post(path, req) {
  req = { merchant_id: MERCHANT, ...req }; req.signature = sign(req);
  const r = await fetch(`${BASE}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ request: req }), signal: AbortSignal.timeout(20000) });
  return (await r.json()).response;
}
export const checkoutUrl = o => post('checkout/url', { currency: 'GEL', ...o });
export const status = order_id => post('status/order_id', { order_id, version: '1.0' });
export const reverse = (order_id, amount) => post('reverse/order_id', { order_id, amount, currency: 'GEL', version: '1.0' });
export const recurring = o => post('recurring', { currency: 'GEL', version: '1.0', ...o });
export const capture = (order_id, amount) => post('capture/order_id', { order_id, amount, currency: 'GEL', version: '1.0' });

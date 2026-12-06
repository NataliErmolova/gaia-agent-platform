// The control plane's OWN client to Zoommer (UCP over MCP + Zoommer extensions). Used for independent re-reads
// (never trusting what the LLM says a checkout contains), completing checkouts, settlement and refund sync.
import { S, Z_BASE, C_BASE, audit } from './state.js';
import { signDetached, verifyDetached } from './keys.js';
export const UCP_VERSION = '2026-08-25';
export const PLATFORM_PROFILE = `${C_BASE}/.well-known/ucp`;
let profile = null, profileAt = 0;
export async function businessProfile(force = false) {
  if (!force && profile && Date.now() - profileAt < 300e3) return profile;
  const r = await fetch(`${Z_BASE}/.well-known/ucp`); if (!r.ok) throw new Error(`Zoommer profile ${r.status}`);
  profile = await r.json(); profileAt = Date.now(); return profile;
}
export async function zoommerKeys() { const p = await businessProfile(); return p.keys || p.ucp?.keys || []; }

let rpcId = 1;
// Every UCP JSON-RPC exchange the platform sends (its own calls and the assistant's, after the proxy adds meta) is kept
// in data/ucp-capture.jsonl so scripts/validate-ucp-live.mjs can check the REAL traffic with ucp-schema.
import fs from 'fs';
const CAPTURE = new URL('../data/ucp-capture.jsonl', import.meta.url);
export function capture(who, request, status, responseText, original) {
  // original = the caller's request before the platform added meta / normalised LLM arguments (kept so the validator can report both)
  try { fs.appendFileSync(CAPTURE, JSON.stringify({ at: new Date().toISOString(), who, request, ...(original ? { original } : {}), status, response: (() => { const t = String(responseText || ''); try { return JSON.parse(t.startsWith('event:') || t.startsWith('data:') ? t.split('\n').find(l => l.startsWith('data:')).slice(5) : t); } catch { return t.slice(0, 2000); } })() }) + '\n'); } catch {}
}
// One MCP tools/call over streamable HTTP (Zoommer runs stateless with JSON responses).
export async function call(name, args = {}, { auth = true, idem } = {}) {
  const meta = { 'ucp-agent': { profile: PLATFORM_PROFILE }, ...(idem ? { 'idempotency-key': idem } : {}) };
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (auth && S.identity?.access_token) headers.authorization = `Bearer ${S.identity.access_token}`;
  const body = { jsonrpc: '2.0', id: rpcId++, method: 'tools/call', params: { name, arguments: { meta, ...args } } };
  let r = await fetch(`${Z_BASE}/ucp/mcp`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (r.status === 401 && auth && S.identity?.refresh_token) {
    const { refresh } = await import('./identity.js');
    if (await refresh()) { headers.authorization = `Bearer ${S.identity.access_token}`; r = await fetch(`${Z_BASE}/ucp/mcp`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); }
  }
  if (r.status === 401) { const e = new Error('identity_required'); e.code = 'identity_required'; e.www = r.headers.get('www-authenticate'); throw e; }
  const text = await r.text(); let j; capture('control-plane', body, r.status, text);
  try { j = text.startsWith('event:') || text.startsWith('data:') ? JSON.parse(text.split('\n').find(l => l.startsWith('data:')).slice(5)) : JSON.parse(text); }
  catch { throw new Error(`Zoommer MCP ${r.status}: ${text.slice(0, 200)}`); }
  if (j.error) { const e = new Error(`MCP error ${j.error.code}: ${j.error.message}`); e.rpc = j.error; throw e; }
  const res = j.result || {};
  return res.structuredContent ?? (() => { try { return JSON.parse(res.content?.[0]?.text); } catch { return res; } })();
}

// Verify Zoommer's ap2.merchant_authorization and rebuild the AP2 checkout_jwt (header.JCS(payload).sig).
export async function verifyMerchantSignature(checkout) {
  const { ap2, ...payload } = checkout || {};
  if (!ap2?.merchant_authorization) return { ok: false, reason: 'checkout has no ap2.merchant_authorization' };
  let v = await verifyDetached(ap2.merchant_authorization, payload, await zoommerKeys());
  if (!v.ok && /unknown kid/.test(v.reason)) { await businessProfile(true); v = await verifyDetached(ap2.merchant_authorization, payload, await zoommerKeys()); }
  return v.ok ? { ok: true, checkout_jwt: v.compact, kid: v.kid } : v;
}

async function signedPost(path, body) {
  const sig = await signDetached(body);
  const r = await fetch(`${Z_BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cp-signature': sig }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, body: j };
}
export const settle = body => signedPost('/ext/agent-payments/settlement', body);
// Money already moved when this runs: a failed sync is audited (status 0), never thrown into the claim flow.
export const refundSync = body => signedPost('/ext/agent-payments/refund', body).catch(e => ({ status: 0, body: { error: e.message } }));

const ADMIN = process.env.DEMO_ADMIN_TOKEN ? { 'x-demo-admin-token': process.env.DEMO_ADMIN_TOKEN } : {};
export async function admin(path, body = {}, method = 'POST') {
  const r = await fetch(`${Z_BASE}/demo-admin${path}`, { method, headers: { 'content-type': 'application/json', ...ADMIN }, body: method === 'GET' ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j };
}
export async function scenario() { return (await admin('/scenario', {}, 'GET')).body; }

// x402: the merchant's paid "verified stock" API (UC5.1).
export async function x402Get(productId, paymentSignature) {
  const r = await fetch(`${Z_BASE}/ext/x402/verified-stock/${encodeURIComponent(productId)}`, { headers: paymentSignature ? { 'PAYMENT-SIGNATURE': paymentSignature } : {} });
  let body = null; try { body = await r.json(); } catch {}
  return { status: r.status, required: r.headers.get('payment-required'), response: r.headers.get('payment-response'), body };
}
export { verifyDetached };
export const logCall = (tool, args, who = 'control-plane') => audit('mcp.call', { who, tool, args });

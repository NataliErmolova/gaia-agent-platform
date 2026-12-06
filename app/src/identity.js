// UCP identity linking (dev.ucp.common.identity_linking): OAuth 2.0 authorization code + PKCE S256 against Zoommer's
// authorization server, which wraps Zoommer's existing phone OTP login. The platform (this control plane) holds the
// tokens; the LLM never sees them. RFC 8414 discovery, state + iss checks, RFC 7009 revocation.
import crypto from 'crypto';
import { S, Z_BASE, C_BASE, audit, emit } from './state.js';
import { businessProfile } from './zoommer.js';
export const CLIENT_ID = 'zoommer-chat-assistant';
export const REDIRECT = `${C_BASE}/oauth/callback`;
let meta = null;
async function asMeta() {
  if (meta) return meta;
  const r = await fetch(`${Z_BASE}/.well-known/oauth-authorization-server`);
  if (!r.ok) throw new Error(`AS metadata ${r.status}`); meta = await r.json(); return meta;
}
async function scopes() {
  try {
    const p = await businessProfile(); const il = p.ucp?.capabilities?.['dev.ucp.common.identity_linking'];
    const s = (Array.isArray(il) ? il[0] : il)?.config?.scopes;
    if (Array.isArray(s) && s.length) return s.map(x => typeof x === 'string' ? x : x.name || x.id).filter(Boolean);
    if (s && typeof s === 'object') return Object.keys(s);
  } catch {}
  const m = await asMeta(); return (m.scopes_supported || []).filter(x => !/offline|openid/.test(x));
}
export async function startLink(reason = 'checkout') {
  const m = await asMeta();
  if (!(m.code_challenge_methods_supported || []).includes('S256')) throw new Error('AS does not support PKCE S256');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('base64url');
  const u = new URL(m.authorization_endpoint);
  Object.entries({ response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: (await scopes()).join(' '),
    state, code_challenge: challenge, code_challenge_method: 'S256', login_hint: S.phone }).forEach(([k, v]) => u.searchParams.set(k, v));
  S.pendingLink = { state, verifier, url: u.toString(), reason, at: Date.now() };
  audit('identity.link_started', { reason, authorize: m.authorization_endpoint, pkce: 'S256', scope: u.searchParams.get('scope') });
  return S.pendingLink;
}
export async function callback({ code, state, iss, error }) {
  const p = S.pendingLink;
  if (error) { audit('identity.link_failed', { error }, 'warn'); return { ok: false, error }; }
  if (!p || state !== p.state) { audit('identity.link_failed', { reason: 'state mismatch' }, 'block'); return { ok: false, error: 'state mismatch' }; }
  const m = await asMeta();
  if (iss && iss !== m.issuer) { audit('identity.link_failed', { reason: 'iss mismatch', iss }, 'block'); return { ok: false, error: 'iss mismatch' }; }
  const r = await fetch(m.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: CLIENT_ID, code_verifier: p.verifier }) });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) { audit('identity.link_failed', { status: r.status, error: t.error }, 'block'); return { ok: false, error: t.error || r.status }; }
  S.pendingLink = null;
  S.identity = { access_token: t.access_token, refresh_token: t.refresh_token, scope: t.scope, expires_at: Date.now() + (t.expires_in || 3600) * 1e3, linked_at: new Date().toISOString(), phone: null };   // phone: from Zoommer's signed checkout buyer (payments.js inspect)
  audit('identity.linked', { scope: t.scope, expires_in: t.expires_in, token_type: t.token_type, pkce: 'S256 verified by Zoommer' }, 'ok');
  emit('identity', { linked: true, scope: t.scope });
  return { ok: true };
}
export async function refresh() {
  if (!S.identity?.refresh_token) return false;
  const m = await asMeta();
  const r = await fetch(m.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: S.identity.refresh_token, client_id: CLIENT_ID }) });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) { audit('identity.refresh_failed', { status: r.status }, 'warn'); S.identity = null; emit('identity', { linked: false }); return false; }
  Object.assign(S.identity, { access_token: t.access_token, refresh_token: t.refresh_token || S.identity.refresh_token, expires_at: Date.now() + (t.expires_in || 3600) * 1e3 });
  audit('identity.refreshed', {}); return true;
}
export async function unlink() {
  if (!S.identity) return { ok: true };
  const m = await asMeta(); const out = {};
  for (const [hint, tok] of [['refresh_token', S.identity.refresh_token], ['access_token', S.identity.access_token]]) {
    if (!tok) continue;
    const r = await fetch(m.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: tok, token_type_hint: hint, client_id: CLIENT_ID }) });
    out[hint] = r.status;
  }
  S.identity = null; audit('identity.revoked', { rfc7009: out }, 'ok'); emit('identity', { linked: false }); return { ok: true, ...out };
}

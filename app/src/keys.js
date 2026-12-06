// Control-plane signing key (ES256, kid cp-2026-12) + RFC 8785 JCS + detached JWS (UCP signatures / ap2-mandates.md).
// The private key never leaves this process and the AP2 sidecar (data/cp-key.json, gitignored, 0600).
import fs from 'fs'; import crypto from 'crypto';
import * as jose from 'jose';
const F = new URL('../data/cp-key.json', import.meta.url);
export const CP_KID = 'cp-2026-12';
if (!fs.existsSync(F)) {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...privateKey.export({ format: 'jwk' }), kid: CP_KID, alg: 'ES256', use: 'sig' };
  fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
  fs.writeFileSync(F, JSON.stringify(jwk), { mode: 0o600 });
}
const JWK = JSON.parse(fs.readFileSync(F, 'utf8'));
export const publicJwk = (() => { const { d, ...pub } = JWK; return pub; })();
const priv = crypto.createPrivateKey({ key: JWK, format: 'jwk' });

// RFC 8785 JSON Canonicalization Scheme (numbers via ES2019 Number.toString = JCS number serialization).
export function jcs(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('JCS: non-finite number');
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return '[' + v.map(x => jcs(x === undefined ? null : x)).join(',') + ']';
  const keys = Object.keys(v).filter(k => v[k] !== undefined).sort((a, b) => {
    // sort by UTF-16 code units (JS default string compare is code-unit based)
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return '{' + keys.map(k => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}';
}
const b64u = b => Buffer.from(b).toString('base64url');
// Detached JWS: <b64 header>..<b64 sig> over header.b64(JCS(payload))
export async function signDetached(payload) {
  const jws = await new jose.CompactSign(Buffer.from(jcs(payload))).setProtectedHeader({ alg: 'ES256', kid: CP_KID }).sign(priv);
  const [h, , s] = jws.split('.'); return `${h}..${s}`;
}
export async function signJwt(payload, typ = 'JWT') {
  return new jose.CompactSign(Buffer.from(JSON.stringify(payload))).setProtectedHeader({ alg: 'ES256', kid: CP_KID, typ }).sign(priv);
}
// Verify a detached JWS made by someone else (e.g. Zoommer's ap2.merchant_authorization) against a JWK set.
export async function verifyDetached(detached, payload, jwks) {
  const [h, empty, s] = String(detached || '').split('.');
  if (!h || empty !== '' || !s) return { ok: false, reason: 'not a detached JWS' };
  let header; try { header = JSON.parse(Buffer.from(h, 'base64url')); } catch { return { ok: false, reason: 'bad header' }; }
  if (header.alg !== 'ES256') return { ok: false, reason: `alg ${header.alg} not accepted` };
  const key = (jwks || []).find(k => k.kid === header.kid);
  if (!key) return { ok: false, reason: `unknown kid ${header.kid}` };
  const compact = `${h}.${b64u(jcs(payload))}.${s}`;
  try { await jose.compactVerify(compact, await jose.importJWK(key, 'ES256')); return { ok: true, kid: header.kid, compact }; }
  catch (e) { return { ok: false, reason: 'signature invalid: ' + e.message }; }
}

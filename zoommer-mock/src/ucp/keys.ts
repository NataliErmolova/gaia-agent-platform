// Zoommer's ES256 signing key (EC P-256). Generated once and kept in data/ (gitignored).
// Public JWK goes into the business profile keys[]; the private key signs
// ap2.merchant_authorization (detached JWS over JCS(checkout minus ap2)) and order webhooks.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as nodeSign, verify as nodeVerify, type KeyObject } from "node:crypto";
import type { webcrypto } from "node:crypto";
type JsonWebKey = webcrypto.JsonWebKey;
import { jcsBytes } from "./jcs.ts";

export const ZOOMMER_KID = process.env.ZOOMMER_KID ?? "zoommer-2026-12";
const KEY_FILE = new URL("../../data/zoommer-signing-key.json", import.meta.url);

function loadOrCreate(): { priv: KeyObject; pub: KeyObject } {
  if (existsSync(KEY_FILE)) {
    const jwk = JSON.parse(readFileSync(KEY_FILE, "utf8")) as JsonWebKey;
    const priv = createPrivateKey({ key: jwk, format: "jwk" });
    return { priv, pub: createPublicKey(priv) };
  }
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  mkdirSync(new URL("../../data/", import.meta.url), { recursive: true });
  writeFileSync(KEY_FILE, JSON.stringify(privateKey.export({ format: "jwk" })), { mode: 0o600 });
  return { priv: privateKey, pub: publicKey };
}

const { priv, pub } = loadOrCreate();

export const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Public JWK as published in /.well-known/ucp keys[] (no private members). */
export function publicJwk() {
  const j = pub.export({ format: "jwk" }) as JsonWebKey;
  return { kid: ZOOMMER_KID, kty: "EC", crv: "P-256", x: j.x!, y: j.y!, alg: "ES256", use: "sig" };
}

/** ES256 over `${b64u(header)}.${b64u(payload)}`; signature in JOSE (r||s) form. */
function es256(signingInput: string, key: KeyObject): Buffer {
  return nodeSign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
}

/** Detached JWS (`<header>..<sig>`, RFC 7515 App. F) over JCS(payload). */
export function signDetached(payload: unknown, kid = ZOOMMER_KID): string {
  const header = b64u(JSON.stringify({ alg: "ES256", kid }));
  const sig = es256(`${header}.${b64u(jcsBytes(payload))}`, priv);
  return `${header}..${b64u(sig)}`;
}

export interface VerifyResult {
  ok: boolean;
  kid?: string;
  reason?: string;
}

export function parseDetachedHeader(jws: string): { alg?: string; kid?: string } | null {
  const m = /^([A-Za-z0-9_-]+)\.\.([A-Za-z0-9_-]+)$/.exec(jws.trim());
  if (!m) return null;
  try {
    return JSON.parse(Buffer.from(m[1]!, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** Verify a detached ES256 JWS over JCS(payload) with a public JWK. */
export function verifyDetached(jws: string, payload: unknown, jwk: JsonWebKey): VerifyResult {
  const m = /^([A-Za-z0-9_-]+)\.\.([A-Za-z0-9_-]+)$/.exec(jws.trim());
  if (!m) return { ok: false, reason: "not a detached JWS (<header>..<signature>)" };
  const header = parseDetachedHeader(jws);
  if (!header || header.alg !== "ES256") return { ok: false, reason: `unsupported alg ${header?.alg}` };
  try {
    const key = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: "jwk" });
    const ok = nodeVerify("sha256", Buffer.from(`${m[1]}.${b64u(jcsBytes(payload))}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(m[2]!, "base64url"));
    return ok ? { ok, kid: header.kid } : { ok, kid: header.kid, reason: "signature mismatch" };
  } catch (e) {
    return { ok: false, kid: header.kid, reason: (e as Error).message };
  }
}

/** Checkout signing per UCP ap2-mandates.md "Business Authorization": JCS(checkout without ap2). */
export function merchantAuthorization(checkout: Record<string, unknown>): string {
  const { ap2: _ap2, ...rest } = checkout;
  return signDetached(rest);
}

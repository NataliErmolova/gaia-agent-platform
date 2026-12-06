// [OURS — Zoommer would host this] OAuth 2.0 grants for account linking. In memory, cleared on reset.
// Codes and tokens are random opaque strings; only their SHA-256 hashes are stored.

import { createHash, randomBytes } from "node:crypto";
import { onReset } from "../data/store.ts";

export const CODE_TTL_MS = 60_000;
export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_S = 30 * 24 * 60 * 60;

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;

export interface Grant {
  id: string;
  userId: number;
  clientId: string;
  scopes: string[];
  revoked: boolean;
  createdAt: number;
}

export interface CodeRecord {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: string[];
  userId: number;
  expiresAt: number;
  used: boolean;
  /** Grant created when the code was redeemed (revoked if the code is replayed). */
  grantId: string | null;
}

export interface TokenRecord {
  grantId: string;
  expiresAt: number;
  /** refresh tokens rotate: a used one is dead */
  used?: boolean;
}

export const oauthState = {
  codes: new Map<string, CodeRecord>(),
  grants: new Map<string, Grant>(),
  access: new Map<string, TokenRecord>(),
  refresh: new Map<string, TokenRecord>(),
};

onReset(() => {
  oauthState.codes.clear();
  oauthState.grants.clear();
  oauthState.access.clear();
  oauthState.refresh.clear();
});

export function newGrant(userId: number, clientId: string, scopes: string[]): Grant {
  const g: Grant = { id: randomBytes(12).toString("hex"), userId, clientId, scopes, revoked: false, createdAt: Date.now() };
  oauthState.grants.set(g.id, g);
  return g;
}

/** Revoke a whole grant: every access and refresh token issued under it stops working. */
export function revokeGrant(grantId: string): void {
  const g = oauthState.grants.get(grantId);
  if (g) g.revoked = true;
  for (const m of [oauthState.access, oauthState.refresh]) for (const [k, t] of m) if (t.grantId === grantId) m.delete(k);
}

export function issueTokenPair(g: Grant) {
  const access = randomToken("zat");
  const refresh = randomToken("zrt");
  const now = Date.now();
  oauthState.access.set(hash(access), { grantId: g.id, expiresAt: now + ACCESS_TTL_S * 1000 });
  oauthState.refresh.set(hash(refresh), { grantId: g.id, expiresAt: now + REFRESH_TTL_S * 1000 });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: g.scopes.join(" ") };
}

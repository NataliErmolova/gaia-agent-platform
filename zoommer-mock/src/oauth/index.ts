// [OURS — the OAuth AS Zoommer would have to add] Identity linking (UCP dev.ucp.common.identity_linking)
// over Zoommer's own phone OTP. Authorization Code + PKCE S256 (RFC 6749/7636), metadata (RFC 8414, RFC 9728),
// iss in the authorization response (RFC 9207), revocation (RFC 7009). Contract §3.

import { createHash } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { config } from "../config.ts";
import { db } from "../data/store.ts";
import { logEvent } from "../lib/events.ts";
import { normalizeGeorgianPhone } from "../lib/lookup.ts";
import { findOrCreateUser } from "../routes/auth.ts";
import { SCOPES_SUPPORTED } from "../ucp/profile.ts";
import { checkOtp } from "./otp.ts";
import { authorizePage, errorPage, type AuthorizeParams } from "./page.ts";
import { CODE_TTL_MS, hash, issueTokenPair, newGrant, oauthState, randomToken, revokeGrant } from "./store.ts";

export type TokenCheck = { ok: true; userId: number; scopes: string[]; clientId: string } | { ok: false; reason: string };

export const CLIENT_ID = "zoommer-chat-assistant";
export const ISSUER = config.publicBase;

function registeredRedirects(): Set<string> {
  const extra = (process.env.OAUTH_EXTRA_REDIRECT_URIS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return new Set([`${config.cpBase}/oauth/callback`, ...extra]);
}

function frameAncestors(): string {
  const extra = (process.env.OAUTH_FRAME_ANCESTORS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ["'self'", config.cpBase, ...extra].join(" ");
}

/** Validate an OAuth access token issued by /oauth/token. */
export function verifyAccessToken(token: string): TokenCheck {
  const t = oauthState.access.get(hash(token));
  if (!t) return { ok: false, reason: "unknown or revoked token" };
  if (Date.now() > t.expiresAt) return { ok: false, reason: "token expired" };
  const g = oauthState.grants.get(t.grantId);
  if (!g || g.revoked) return { ok: false, reason: "grant revoked" };
  if (!db.users.some((u) => u.id === g.userId)) return { ok: false, reason: "user no longer exists" };
  return { ok: true, userId: g.userId, scopes: g.scopes, clientId: g.clientId };
}

type Q = Record<string, string | undefined>;

function pickParams(q: Q): AuthorizeParams {
  return {
    response_type: q.response_type ?? "",
    client_id: q.client_id ?? "",
    redirect_uri: q.redirect_uri ?? "",
    // Decision: a missing scope means "everything this AS offers" (both UCP scopes); see DECISIONS-zoommer.md.
    scope: (q.scope ?? "").trim() || SCOPES_SUPPORTED.join(" "),
    state: q.state ?? "",
    code_challenge: q.code_challenge ?? "",
    code_challenge_method: q.code_challenge_method ?? "",
  };
}

type Check = { kind: "page"; title: string; detail: string } | { kind: "redirect"; error: string; description: string } | { kind: "ok" };

function validate(p: AuthorizeParams): Check {
  if (p.client_id !== CLIENT_ID) return { kind: "page", title: "უცნობი აპლიკაცია", detail: `client_id "${p.client_id}" is not registered` };
  if (!registeredRedirects().has(p.redirect_uri)) return { kind: "page", title: "არასწორი redirect_uri", detail: "redirect_uri is not registered for this client (exact match required)" };
  if (p.response_type !== "code") return { kind: "redirect", error: "unsupported_response_type", description: "only response_type=code" };
  if (!p.code_challenge) return { kind: "redirect", error: "invalid_request", description: "PKCE code_challenge is required" };
  if (p.code_challenge_method !== "S256") return { kind: "redirect", error: "invalid_request", description: "code_challenge_method must be S256" };
  if (!/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) return { kind: "redirect", error: "invalid_request", description: "code_challenge must be BASE64URL(SHA256(verifier))" };
  const scopes = p.scope.split(" ").filter(Boolean);
  if (!scopes.every((s) => SCOPES_SUPPORTED.includes(s as (typeof SCOPES_SUPPORTED)[number]))) return { kind: "redirect", error: "invalid_scope", description: `supported scopes: ${SCOPES_SUPPORTED.join(" ")}` };
  return { kind: "ok" };
}

function redirectWith(reply: FastifyReply, redirectUri: string, params: Record<string, string>) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  u.searchParams.set("iss", ISSUER);
  reply.header("Cache-Control", "no-store");
  return reply.redirect(u.toString(), 302);
}

function pageHeaders(reply: FastifyReply) {
  reply.header("Content-Security-Policy", `frame-ancestors ${frameAncestors()}`);
  reply.header("Cache-Control", "no-store");
  reply.header("Referrer-Policy", "no-referrer");
  reply.type("text/html; charset=utf-8");
}

function tokenError(reply: FastifyReply, error: string, description: string, status = 400) {
  reply.header("Cache-Control", "no-store");
  return reply.status(status).send({ error, error_description: description });
}

const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export const oauthRoutes: FastifyPluginAsync = async (app) => {
  const asMetadata = () => ({
    issuer: ISSUER,
    authorization_endpoint: `${ISSUER}/oauth/authorize`,
    token_endpoint: `${ISSUER}/oauth/token`,
    revocation_endpoint: `${ISSUER}/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: SCOPES_SUPPORTED,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${ISSUER}/docs`,
  });
  app.get("/.well-known/oauth-authorization-server", { schema: { hide: true } }, async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return asMetadata();
  });
  const prm = async (_req: unknown, reply: FastifyReply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return {
      resource: `${ISSUER}/ucp/mcp`,
      authorization_servers: [ISSUER],
      scopes_supported: SCOPES_SUPPORTED,
      bearer_methods_supported: ["header"],
      resource_name: "Zoommer UCP (MCP)",
    };
  };
  app.get("/.well-known/oauth-protected-resource", { schema: { hide: true } }, prm);
  app.get("/.well-known/oauth-protected-resource/ucp/mcp", { schema: { hide: true } }, prm);

  app.get("/oauth/authorize", { schema: { hide: true } }, async (req, reply) => {
    const q = req.query as Q;
    const p = pickParams(q);
    const c = validate(p);
    if (c.kind === "page") {
      pageHeaders(reply);
      return reply.status(400).send(errorPage(c.title, c.detail));
    }
    if (c.kind === "redirect") return redirectWith(reply, p.redirect_uri, { error: c.error, error_description: c.description, state: p.state });
    const hint = q.login_hint ? (normalizeGeorgianPhone(q.login_hint) ?? q.login_hint) : "";
    pageHeaders(reply);
    return reply.send(authorizePage(p, { phone: hint }));
  });

  app.post("/oauth/authorize/decision", { schema: { hide: true } }, async (req, reply) => {
    const b = (req.body ?? {}) as Q;
    const p = pickParams(b);
    const c = validate(p);
    if (c.kind === "page") {
      pageHeaders(reply);
      return reply.status(400).send(errorPage(c.title, c.detail));
    }
    if (c.kind === "redirect") return redirectWith(reply, p.redirect_uri, { error: c.error, error_description: c.description, state: p.state });
    if (b.decision !== "allow") {
      logEvent("oauth", `Account linking denied by the user (${CLIENT_ID})`);
      return redirectWith(reply, p.redirect_uri, { error: "access_denied", error_description: "the user denied access", state: p.state });
    }
    const phone = normalizeGeorgianPhone(b.phone ?? "");
    if (!phone) {
      pageHeaders(reply);
      return reply.status(400).send(authorizePage(p, { phone: b.phone, error: "შეიყვანეთ ქართული მობილურის ნომერი (5XX XX XX XX)" }));
    }
    const result = checkOtp(phone, "oauth", b.otp ?? "");
    if (result !== "ok") {
      pageHeaders(reply);
      const msg = result === "wrong" ? "არასწორი კოდი" : result === "expired" ? "კოდს ვადა გაუვიდა — მოითხოვეთ ახალი" : result === "locked" ? "ძალიან ბევრი მცდელობა — მოითხოვეთ ახალი კოდი" : "ჯერ მოითხოვეთ კოდი";
      return reply.status(400).send(authorizePage(p, { phone, error: msg, codeSent: result === "wrong" }));
    }
    const user = findOrCreateUser(phone);
    const code = randomToken("zac");
    oauthState.codes.set(hash(code), {
      clientId: p.client_id,
      redirectUri: p.redirect_uri,
      codeChallenge: p.code_challenge,
      scopes: p.scope.split(" ").filter(Boolean),
      userId: user.id,
      expiresAt: Date.now() + CODE_TTL_MS,
      used: false,
      grantId: null,
    });
    logEvent("oauth", `User ${user.id} linked Zoommer account to ${CLIENT_ID} (scopes: ${p.scope})`, { userId: user.id });
    return redirectWith(reply, p.redirect_uri, { code, state: p.state });
  });

  app.post("/oauth/token", { schema: { hide: true } }, async (req, reply) => {
    const b = (req.body ?? {}) as Q;
    if (b.client_id != null && b.client_id !== CLIENT_ID) return tokenError(reply, "invalid_client", "unknown client_id", 401);
    if (b.grant_type === "authorization_code") {
      if (b.client_id !== CLIENT_ID) return tokenError(reply, "invalid_client", "client_id is required", 401);
      const rec = b.code ? oauthState.codes.get(hash(b.code)) : undefined;
      if (!rec) return tokenError(reply, "invalid_grant", "unknown authorization code");
      if (rec.used) {
        // Replay: kill everything issued from this code (RFC 6749 §4.1.2).
        if (rec.grantId) revokeGrant(rec.grantId);
        logEvent("oauth", "Authorization code replayed — tokens from it revoked", { ok: false });
        return tokenError(reply, "invalid_grant", "authorization code already used");
      }
      rec.used = true;
      if (Date.now() > rec.expiresAt) return tokenError(reply, "invalid_grant", "authorization code expired");
      if (rec.clientId !== b.client_id) return tokenError(reply, "invalid_grant", "code was issued to another client");
      if (rec.redirectUri !== b.redirect_uri) return tokenError(reply, "invalid_grant", "redirect_uri does not match the authorization request");
      if (!b.code_verifier) return tokenError(reply, "invalid_grant", "code_verifier is required (PKCE)");
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier) || s256(b.code_verifier) !== rec.codeChallenge) return tokenError(reply, "invalid_grant", "PKCE verification failed");
      const g = newGrant(rec.userId, rec.clientId, rec.scopes);
      rec.grantId = g.id;
      reply.header("Cache-Control", "no-store").header("Pragma", "no-cache");
      return issueTokenPair(g);
    }
    if (b.grant_type === "refresh_token") {
      const key = b.refresh_token ? hash(b.refresh_token) : "";
      const rec = oauthState.refresh.get(key);
      if (!rec) return tokenError(reply, "invalid_grant", "unknown or revoked refresh token");
      const g = oauthState.grants.get(rec.grantId);
      if (rec.used) {
        revokeGrant(rec.grantId); // refresh-token reuse: treat the grant as stolen
        return tokenError(reply, "invalid_grant", "refresh token already used");
      }
      if (!g || g.revoked || Date.now() > rec.expiresAt) return tokenError(reply, "invalid_grant", "refresh token expired or revoked");
      if (b.scope) {
        const asked = b.scope.split(" ").filter(Boolean);
        if (!asked.every((s) => g.scopes.includes(s))) return tokenError(reply, "invalid_scope", "cannot widen scope on refresh");
      }
      rec.used = true;
      reply.header("Cache-Control", "no-store").header("Pragma", "no-cache");
      return issueTokenPair(g);
    }
    return tokenError(reply, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  });

  app.post("/oauth/revoke", { schema: { hide: true } }, async (req, reply) => {
    const b = (req.body ?? {}) as Q;
    if (b.token) {
      const h = hash(b.token);
      const t = oauthState.access.get(h) ?? oauthState.refresh.get(h);
      if (t) {
        revokeGrant(t.grantId);
        logEvent("oauth", "Account link revoked (RFC 7009)");
      }
    }
    reply.header("Cache-Control", "no-store");
    return reply.status(200).send({});
  });
};

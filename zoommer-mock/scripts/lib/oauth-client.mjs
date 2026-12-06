// Programmatic account linking, exactly as the /oauth/authorize page does it in a browser:
// GET page → POST /v1/Users/generate-and-send-otp {purpose:"oauth"} → OTP read from the SMS the stub gateway
// received (like reading the phone) → POST /oauth/authorize/decision → 302 Location (code, state, iss) → /oauth/token.
import { randomBytes } from "node:crypto";
import { pkcePair } from "./harness.mjs";

export const CLIENT_ID = "zoommer-chat-assistant";
export const ALL_SCOPES = "dev.ucp.shopping.checkout:manage dev.ucp.shopping.order:read";

export function authorizeUrl(base, { redirectUri, scope = ALL_SCOPES, state, challenge, method = "S256", loginHint, clientId = CLIENT_ID }) {
  const u = new URL(`${base}/oauth/authorize`);
  const p = { response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope, state, code_challenge: challenge, code_challenge_method: method, login_hint: loginHint };
  for (const [k, v] of Object.entries(p)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

export async function sendOtp(base, phone, purpose = "oauth") {
  const r = await fetch(`${base}/v1/Users/generate-and-send-otp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: phone, purpose }) });
  return { status: r.status, body: await r.json() };
}

export async function postDecision(base, fields) {
  return fetch(`${base}/oauth/authorize/decision`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
    redirect: "manual",
  });
}

export async function tokenRequest(base, fields) {
  const r = await fetch(`${base}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });
  return { status: r.status, headers: r.headers, body: await r.json() };
}

/** Get a code (no token exchange). Returns { code, verifier, state, location }. */
export async function authorizeCode({ base, stub, phone = "+995555123456", scope = ALL_SCOPES, redirectUri }) {
  const { verifier, challenge } = pkcePair();
  const state = randomBytes(16).toString("base64url");
  const page = await fetch(authorizeUrl(base, { redirectUri, scope, state, challenge, loginHint: phone }), { redirect: "manual" });
  if (page.status !== 200) throw new Error(`authorize page HTTP ${page.status}`);
  const since = stub.inbox.length;
  const sent = await sendOtp(base, phone, "oauth");
  if (sent.status !== 200) throw new Error(`send OTP HTTP ${sent.status}: ${JSON.stringify(sent.body)}`);
  if ("demoOtp" in sent.body) throw new Error("oauth-purpose OTP response leaked the code");
  const otp = stub.otpFrom(await stub.waitForSms(phone, since));
  const res = await postDecision(base, {
    response_type: "code", client_id: CLIENT_ID, redirect_uri: redirectUri, scope, state,
    code_challenge: challenge, code_challenge_method: "S256", phone, otp, decision: "allow",
  });
  if (res.status !== 302) throw new Error(`decision HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const location = new URL(res.headers.get("location"));
  if (location.origin + location.pathname !== redirectUri) throw new Error(`redirected to ${location}`);
  if (location.searchParams.get("state") !== state) throw new Error("state mismatch");
  const meta = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  if (location.searchParams.get("iss") !== meta.issuer) throw new Error(`iss ${location.searchParams.get("iss")} != issuer ${meta.issuer}`);
  const code = location.searchParams.get("code");
  if (!code) throw new Error(`no code: ${location}`);
  return { code, verifier, state, location: location.toString(), otp };
}

/** Full link: returns { access_token, refresh_token, scope, expires_in, code, verifier }. */
export async function linkAccount({ base, stub, phone = "+995555123456", scope = ALL_SCOPES, redirectUri }) {
  const { code, verifier } = await authorizeCode({ base, stub, phone, scope, redirectUri });
  const t = await tokenRequest(base, { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: CLIENT_ID, code_verifier: verifier });
  if (t.status !== 200) throw new Error(`token HTTP ${t.status}: ${JSON.stringify(t.body)}`);
  return { ...t.body, code, verifier };
}

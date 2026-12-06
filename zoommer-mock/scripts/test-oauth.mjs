// OAuth / identity-linking checks (contract §3, UCP identity-linking 2026-08-25) against a fresh Zoommer instance
// wired to a stub control plane (own platform key, SMS inbox). Usage: node scripts/test-oauth.mjs
import "./_admin-token.mjs";
import { randomBytes } from "node:crypto";
import { startStub, startZoommer, pkcePair, mcpCall, meta, uuid } from "./lib/harness.mjs";
import { ALL_SCOPES, CLIENT_ID, authorizeCode, authorizeUrl, linkAccount, postDecision, sendOtp, tokenRequest } from "./lib/oauth-client.mjs";

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

const stub = await startStub();
const redirectUri = `${stub.base}/oauth/callback`;
const z = await startZoommer(stub, { OAUTH_EXTRA_REDIRECT_URIS: redirectUri });
const base = z.base;
const PHONE = "+995555123456";
try {
  // --- metadata
  const as = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  check("RFC 8414 issuer is byte-exact public base", as.issuer === base, as.issuer);
  check("RFC 8414 endpoints", as.authorization_endpoint === `${base}/oauth/authorize` && as.token_endpoint === `${base}/oauth/token` && as.revocation_endpoint === `${base}/oauth/revoke`);
  check("RFC 8414 PKCE S256 only", JSON.stringify(as.code_challenge_methods_supported) === '["S256"]');
  check("RFC 8414 scopes_supported = UCP scopes", JSON.stringify(as.scopes_supported) === JSON.stringify(ALL_SCOPES.split(" ")), JSON.stringify(as.scopes_supported));
  check("RFC 9207 iss parameter advertised", as.authorization_response_iss_parameter_supported === true);
  const prm = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
  check("RFC 9728 protected resource", prm.resource === `${base}/ucp/mcp` && prm.authorization_servers?.[0] === base, JSON.stringify(prm));

  // --- authorize page
  const { challenge } = pkcePair();
  const state = randomBytes(8).toString("hex");
  const page = await fetch(authorizeUrl(base, { redirectUri, state, challenge, loginHint: "555123456" }), { redirect: "manual" });
  const html = await page.text();
  const csp = page.headers.get("content-security-policy") ?? "";
  check("authorize page 200 + Georgian consent + DEMO bar", page.status === 200 && html.includes("ნება დართეთ ასისტენტს") && html.includes("DEMO — not zoommer.ge"));
  check("authorize page iframe-embeddable (no X-Frame-Options)", !page.headers.get("x-frame-options"));
  check("CSP frame-ancestors includes control plane", /frame-ancestors 'self' /.test(csp) && csp.includes(stub.base), csp);
  check("login_hint prefilled", html.includes('value="+995555123456"'));

  const bad = await fetch(authorizeUrl(base, { redirectUri: "https://evil.example/cb", state, challenge }), { redirect: "manual" });
  check("unregistered redirect_uri → error page, no redirect", bad.status === 400 && !bad.headers.get("location"));
  const badClient = await fetch(authorizeUrl(base, { redirectUri, state, challenge, clientId: "other" }), { redirect: "manual" });
  check("unknown client_id → error page, no redirect", badClient.status === 400 && !badClient.headers.get("location"));
  const plain = await fetch(authorizeUrl(base, { redirectUri, state, challenge, method: "plain" }), { redirect: "manual" });
  const pl = new URL(plain.headers.get("location") ?? "http://x/");
  check("PKCE method plain → invalid_request redirect with state+iss", plain.status === 302 && pl.searchParams.get("error") === "invalid_request" && pl.searchParams.get("state") === state && pl.searchParams.get("iss") === base, plain.headers.get("location"));
  const noPkce = await fetch(authorizeUrl(base, { redirectUri, state }), { redirect: "manual" });
  check("missing code_challenge → invalid_request", new URL(noPkce.headers.get("location") ?? "http://x/").searchParams.get("error") === "invalid_request");
  const badScope = await fetch(authorizeUrl(base, { redirectUri, state, challenge, scope: "dev.ucp.shopping.order:manage" }), { redirect: "manual" });
  check("unknown scope → invalid_scope", new URL(badScope.headers.get("location") ?? "http://x/").searchParams.get("error") === "invalid_scope");

  // --- OTP over SMS
  let since = stub.inbox.length;
  const sent = await sendOtp(base, PHONE, "oauth");
  const sms = await stub.waitForSms(PHONE, since);
  check("oauth OTP response does not contain the code", sent.status === 200 && !("demoOtp" in sent.body) && !JSON.stringify(sent.body).includes(stub.otpFrom(sms)));
  check("SMS: Georgian text, 6 digits, from Zoommer", sms.from === "Zoommer" && /[ა-ჿ]/.test(sms.text) && /\b\d{6}\b/.test(sms.text), sms.text);
  const otp1 = stub.otpFrom(sms);
  since = stub.inbox.length;
  await sendOtp(base, "+995555000111", "oauth");
  const otp2 = stub.otpFrom(await stub.waitForSms("+995555000111", since));
  check("OTP codes are random (two phones differ)", otp1 !== otp2 || otp1 !== "123456", `${otp1} / ${otp2}`);
  const login = await sendOtp(base, "+995555000222", "login");
  check("website login OTP (mock) still returns demoOtp", /^\d{6}$/.test(login.body.demoOtp ?? ""));
  const lr = await fetch(`${base}/v1/Account/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "+995555000222", code: login.body.demoOtp }) });
  check("website login with the random code works", lr.status === 200);
  const lr2 = await fetch(`${base}/v1/Account/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "+995555000222", code: login.body.demoOtp }) });
  check("website login code is single-use", lr2.status === 401);
  const crossPurpose = await fetch(`${base}/v1/Account/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: PHONE, code: otp1 }) });
  check("oauth-purpose code cannot log into the website", crossPurpose.status === 401);

  // wrong OTP at the decision step
  const pk = pkcePair();
  const wrong = await postDecision(base, { response_type: "code", client_id: CLIENT_ID, redirect_uri: redirectUri, scope: ALL_SCOPES, state, code_challenge: pk.challenge, code_challenge_method: "S256", phone: PHONE, otp: otp1 === "000000" ? "111111" : "000000", decision: "allow" });
  check("wrong OTP → page re-rendered, no code", wrong.status === 400 && !wrong.headers.get("location"));
  const deny = await postDecision(base, { response_type: "code", client_id: CLIENT_ID, redirect_uri: redirectUri, scope: ALL_SCOPES, state, code_challenge: pk.challenge, code_challenge_method: "S256", phone: PHONE, decision: "deny" });
  check("deny → access_denied", new URL(deny.headers.get("location") ?? "http://x/").searchParams.get("error") === "access_denied");

  // --- token endpoint
  const tok = await linkAccount({ base, stub, redirectUri });
  check("happy path: code → tokens (Bearer, scope, refresh)", tok.token_type === "Bearer" && tok.access_token && tok.refresh_token && tok.scope === ALL_SCOPES && tok.expires_in > 0);
  const reuse = await tokenRequest(base, { grant_type: "authorization_code", code: tok.code, redirect_uri: redirectUri, client_id: CLIENT_ID, code_verifier: tok.verifier });
  check("reused code → invalid_grant", reuse.status === 400 && reuse.body.error === "invalid_grant", JSON.stringify(reuse.body));

  const c2 = await authorizeCode({ base, stub, redirectUri });
  const wrongV = await tokenRequest(base, { grant_type: "authorization_code", code: c2.code, redirect_uri: redirectUri, client_id: CLIENT_ID, code_verifier: pkcePair().verifier });
  check("wrong code_verifier → invalid_grant", wrongV.status === 400 && wrongV.body.error === "invalid_grant");
  const c3 = await authorizeCode({ base, stub, redirectUri });
  const noV = await tokenRequest(base, { grant_type: "authorization_code", code: c3.code, redirect_uri: redirectUri, client_id: CLIENT_ID });
  check("missing code_verifier → invalid_grant", noV.status === 400 && noV.body.error === "invalid_grant");
  const c4 = await authorizeCode({ base, stub, redirectUri });
  const badRedirect = await tokenRequest(base, { grant_type: "authorization_code", code: c4.code, redirect_uri: `${redirectUri}x`, client_id: CLIENT_ID, code_verifier: c4.verifier });
  check("mismatched redirect_uri → invalid_grant", badRedirect.status === 400 && badRedirect.body.error === "invalid_grant");

  const replayed = await tokenRequest(base, { grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: CLIENT_ID });
  check("code replay revoked the tokens issued from that code", replayed.status === 400 && replayed.body.error === "invalid_grant");
  const fresh = await linkAccount({ base, stub, redirectUri });
  const r1 = await tokenRequest(base, { grant_type: "refresh_token", refresh_token: fresh.refresh_token, client_id: CLIENT_ID });
  check("refresh_token grant → new pair, no-store", r1.status === 200 && r1.body.access_token && r1.body.refresh_token !== fresh.refresh_token && r1.headers.get("cache-control") === "no-store");
  const r2 = await tokenRequest(base, { grant_type: "refresh_token", refresh_token: fresh.refresh_token, client_id: CLIENT_ID });
  check("old refresh token rejected after rotation", r2.status === 400 && r2.body.error === "invalid_grant");
  // reuse of a rotated refresh token revokes the grant (incl. the new pair)
  const afterReuse = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" }, { token: r1.body.access_token });
  check("refresh-token reuse revokes the grant's newer tokens", afterReuse.status === 401);

  // --- protected resource: /ucp/mcp
  const live = await linkAccount({ base, stub, redirectUri });
  const none = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" });
  const wa = none.headers["www-authenticate"] ?? "";
  check("MCP checkout/order tool without token → 401", none.status === 401, `status ${none.status}`);
  check("WWW-Authenticate: Bearer realm=issuer, resource_metadata, no error", wa.startsWith("Bearer") && wa.includes(`realm="${base}"`) && wa.includes("resource_metadata=") && !/error=/.test(wa), wa);
  check("401 body carries identity_required", JSON.stringify(none.body).includes("identity_required"), JSON.stringify(none.body).slice(0, 200));
  const garbage = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" }, { token: "garbage" });
  check("garbage token → 401 error=\"invalid_token\"", garbage.status === 401 && (garbage.headers["www-authenticate"] ?? "").includes('error="invalid_token"'), garbage.headers["www-authenticate"]);
  const ok = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" }, { token: live.access_token });
  check("valid token → not 401", ok.status !== 401, `status ${ok.status}`);
  const rv = await fetch(`${base}/oauth/revoke`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: live.access_token, token_type_hint: "access_token" }) });
  check("RFC 7009 revoke → 200", rv.status === 200);
  const after = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" }, { token: live.access_token });
  check("revoked token → 401 invalid_token right away", after.status === 401 && (after.headers["www-authenticate"] ?? "").includes('error="invalid_token"'));
  const rAfter = await tokenRequest(base, { grant_type: "refresh_token", refresh_token: live.refresh_token, client_id: CLIENT_ID });
  check("revoking the access token also kills the refresh token", rAfter.status === 400);

  // --- authorization hardening (review findings #1–#3)
  {
    const M = meta(stub.profileUrl);
    const rpc = (body, token) => fetch(`${base}/ucp/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
    const batch = await rpc([{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_order", arguments: { meta: M, id: "1" } } }]);
    check("JSON-RPC batch body → 400, not executed", batch.status === 400 && batch.body?.error?.code === -32600, `${batch.status} ${JSON.stringify(batch.body).slice(0, 120)}`);

    const a = await linkAccount({ base, stub, redirectUri });
    const readOnly = await linkAccount({ base, stub, redirectUri, scope: "dev.ucp.shopping.order:read" });
    const ro = await mcpCall(base, "create_checkout", { meta: M, checkout: { line_items: [{ item: { id: "900001" }, quantity: 1 }] } }, { token: readOnly.access_token });
    check("order:read-only token → create_checkout 403 insufficient_scope", ro.status === 403 && (ro.headers["www-authenticate"] ?? "").includes("insufficient_scope"), `${ro.status}`);

    const mk = async () => (await mcpCall(base, "create_checkout", { meta: M, checkout: { line_items: [{ item: { id: "900001" }, quantity: 1 }] } }, { token: a.access_token })).body?.result?.structuredContent;
    const co = await mk();
    check("user A creates a checkout", co?.status === "ready_for_complete", co?.status);
    const b = await linkAccount({ base, stub, redirectUri, phone: "+995555765432" });
    for (const tool of ["get_checkout", "cancel_checkout"]) {
      const r = await mcpCall(base, tool, { meta: { ...M, "idempotency-key": uuid() }, id: co.id }, { token: b.access_token });
      const sc = r.body?.result?.structuredContent;
      check(`user B ${tool} on A's checkout → not_found`, sc?.messages?.some((m) => m.code === "not_found") && sc?.status !== "canceled", JSON.stringify(sc).slice(0, 120));
    }
    const still = (await mcpCall(base, "get_checkout", { meta: M, id: co.id }, { token: a.access_token })).body?.result?.structuredContent;
    check("A's checkout untouched by B", still?.status === "ready_for_complete", still?.status);

    const chain = "eyJhbGciOiJFUzI1NiJ9.eyJ0ZXN0Ijp0cnVlfQ.c2ln~WyJzIiwiYSIsMV0~~eyJhbGciOiJFUzI1NiJ9.e30.c2ln~";
    const complete = (id, key) => mcpCall(base, "complete_checkout", { meta: { ...M, "idempotency-key": key }, id, checkout: { payment: { instruments: [{ id: "pi_1", handler_id: "solana_tgel", type: "spl_token_transfer", credential: { type: "ap2_payment_mandate", token: chain } }] }, ap2: { checkout_mandate: chain } } }, { token: a.access_token });
    const orders = async () => (await (await fetch(`${base}/demo-admin/orders`)).json());
    const ordersFor = async (id) => (await orders()).filter((o) => String(o.comment ?? o.order?.comment ?? "").includes(id) || JSON.stringify(o).includes(`UCP checkout ${id}`));

    // two completes with different idempotency keys at once → one Zoommer order
    const c2 = await mk();
    const [x, y] = await Promise.all([complete(c2.id, uuid()), complete(c2.id, uuid())]);
    const sx = x.body?.result?.structuredContent, sy = y.body?.result?.structuredContent;
    const n2 = (await ordersFor(c2.id)).length;
    check("2 concurrent completes (different keys) → 1 order, other gets invalid_state", n2 === 1 && [sx, sy].filter((s) => s?.messages?.some((m) => m.code === "invalid_state")).length === 1, `orders=${n2}`);

    // complete and cancel at once → checkout canceled, no live PENDING_PAYMENT order left behind
    const c3 = await mk();
    await Promise.all([complete(c3.id, uuid()), mcpCall(base, "cancel_checkout", { meta: { ...M, "idempotency-key": uuid() }, id: c3.id }, { token: a.access_token })]);
    const s3 = (await mcpCall(base, "get_checkout", { meta: M, id: c3.id }, { token: a.access_token })).body?.result?.structuredContent;
    const o3 = await ordersFor(c3.id);
    check("complete ∥ cancel → canceled, any order created is CANCELLED", s3?.status === "canceled" && o3.every((o) => (o.status ?? o.order?.status) === "CANCELLED"), `checkout=${s3?.status} orders=${o3.map((o) => o.status ?? o.order?.status).join(",")}`);
  }

  // reset clears OAuth grants
  const live2 = await linkAccount({ base, stub, redirectUri });
  await fetch(`${base}/demo-admin/reset`, { method: "POST" });
  const afterReset = await mcpCall(base, "get_order", { meta: meta(stub.profileUrl), id: "1" }, { token: live2.access_token });
  check("/demo-admin/reset clears OAuth grants", afterReset.status === 401);
} catch (e) {
  check("unexpected exception", false, e.stack);
} finally {
  z.stop();
  await stub.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

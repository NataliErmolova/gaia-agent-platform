// Drives every UCP tool of the Zoommer MCP server over real MCP (streamable HTTP, JSON responses), including the
// OAuth 2.0 + PKCE identity linking dance, and validates EVERY request and response with the official validator:
//   ~/.cargo/bin/ucp-schema validate --schema-local-base research/specs/ucp-2026-08-25/source/schemas
//                                    --schema-remote-base https://ucp.dev/2026-08-25/schemas --op <op> ...
// Also: business profile (profile.json def business_schema), the 401 identity_required body, and an MCP SDK Client
// pass (tools/list + every tool through Client.callTool, which compiles each outputSchema and checks structuredContent).
// Runs its own Zoommer instance + a stub control plane (scripts/lib/harness.mjs); never touches the demo on :4300.
// Output: table on stdout, data/validate-ucp.txt and VALIDATION-UCP.md.
//   node scripts/validate-ucp.mjs
import "./_admin-token.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ROOT, startStub, startZoommer, mcpCall, meta, uuid } from "./lib/harness.mjs";
import { linkAccount } from "./lib/oauth-client.mjs";

const UCP = process.env.UCP_SCHEMA_BIN ?? `${process.env.HOME}/.cargo/bin/ucp-schema`;
const LOCAL = join(ROOT, "../research/specs/ucp-2026-08-25/source/schemas");
const REMOTE = "https://ucp.dev/2026-08-25/schemas";
const tmp = mkdtempSync(join(tmpdir(), "ucp-validate-"));
const S = (p) => join(LOCAL, p);
// Real devnet tx (app/SOLANA-PROOF.md "payment"): 3,900 raw tGEL (39.00 ₾) into the merchant account.
const SOLANA_PAYMENT_TX = "3vPaMUZ1jRMDbL8qah2msbdHEAPbAChumMwPM7TB4Jq1zBTeMVYiZFpwPizGJk6rn7bFjwKf1t4HZZ5koSAvbW31";

const rows = [];
let n = 0;
function record(step, target, ok, detail = "", known = false) {
  rows.push({ step, target, ok, detail, known });
  const tag = ok ? "PASS" : known ? "KNOWN" : "FAIL";
  console.log(`${tag.padEnd(5)} ${step.padEnd(34)} ${target.padEnd(44)} ${detail}`.trimEnd());
}

/** ucp-schema validate; returns {valid, errors} */
function validate(payload, { schema, op = "read", dir, def }) {
  const file = join(tmp, `p${++n}.json`);
  writeFileSync(file, JSON.stringify(payload));
  const args = ["validate", file, "--schema-local-base", LOCAL, "--schema-remote-base", REMOTE, "--op", op, "--json"];
  if (schema) args.push("--schema", schema);
  if (dir) args.push(`--${dir}`);
  if (def) args.push("--def", def);
  let out;
  try {
    out = execFileSync(UCP, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    out = e.stdout || JSON.stringify({ valid: false, errors: [{ path: "", message: String(e.stderr || e.message).slice(0, 300) }] });
  }
  try {
    return JSON.parse(out);
  } catch {
    return { valid: false, errors: [{ path: "", message: out.slice(0, 300) }] };
  }
}
const errText = (r) => (r.errors ?? []).map((e) => `${e.path || "/"}: ${e.message}`).join("; ").slice(0, 400);
function check(step, target, payload, opts, known) {
  const r = validate(payload, opts);
  const isKnown = !r.valid && known?.(r);
  record(step, target, r.valid, r.valid ? "" : (isKnown ? `UCP↔AP2 conflict: ${errText(r)}` : errText(r)), isKnown);
  return r.valid;
}

// Checkout schema composed exactly as the response declares (checkout + fulfillment + ap2_mandate), for request validation.
const capsFile = join(tmp, "caps.json");
writeFileSync(capsFile, JSON.stringify({ ucp: { version: "2026-08-25", capabilities: {
  "dev.ucp.shopping.checkout": [{ version: "2026-08-25", schema: `${REMOTE}/shopping/checkout.json` }],
  "dev.ucp.shopping.fulfillment": [{ version: "2026-08-25", schema: `${REMOTE}/shopping/fulfillment.json`, extends: "dev.ucp.shopping.checkout" }],
  "dev.ucp.common.payment.ap2_mandate": [{ version: "2026-08-25", schema: `${REMOTE}/common/payment_ap2_mandate.json`, extends: "dev.ucp.shopping.checkout" }],
}, payment_handlers: {} } }));
const COMPOSED_CHECKOUT = join(tmp, "checkout-composed.json");
writeFileSync(COMPOSED_CHECKOUT, execFileSync(UCP, ["compose", capsFile, "--schema-local-base", LOCAL, "--schema-remote-base", REMOTE], { encoding: "utf8" }));

const PAYLOAD = {
  search_catalog: ["catalog", { schema: S("shopping/catalog_search.json"), def: "search_request" }],
  lookup_catalog: ["catalog", { schema: S("shopping/catalog_lookup.json"), def: "lookup_request" }],
  get_product: ["catalog", { schema: S("shopping/catalog_lookup.json"), def: "get_product_request" }],
  create_cart: ["cart", { schema: S("shopping/cart.json"), op: "create" }],
  update_cart: ["cart", { schema: S("shopping/cart.json"), op: "update" }],
  create_checkout: ["checkout", { schema: COMPOSED_CHECKOUT, op: "create" }],
  update_checkout: ["checkout", { schema: COMPOSED_CHECKOUT, op: "update" }],
  complete_checkout: ["checkout", { schema: COMPOSED_CHECKOUT, op: "complete" }],
};
const RESPONSE = {
  search_catalog: { schema: S("shopping/catalog_search.json"), def: "search_response" },
  lookup_catalog: { schema: S("shopping/catalog_lookup.json"), def: "lookup_response" },
  get_product: { schema: S("shopping/catalog_lookup.json"), def: "get_product_response" },
  // carts, checkouts, orders: self-describing — the validator composes from ucp.capabilities[*].schema
};

const VERSION_OK = (sc) => sc?.ucp?.version === "2026-08-25";

/** One MCP call, validated at every layer. Returns structuredContent. */
async function call(step, base, name, args, { token, knownRequest } = {}) {
  const r = await mcpCall(base, name, args, { token });
  check(step, "JSON-RPC request (mcp_tool_call#request)", r.request, { schema: S("transports/mcp_tool_call.json"), def: "request", dir: "request" });
  // cart → checkout requests validate against the cart extension's checkout def (UCP cart/index.md example)
  const p = name === "create_checkout" && args.checkout?.cart_id ? ["checkout", { schema: S("shopping/cart.json"), def: "checkout", op: "create" }] : PAYLOAD[name];
  if (p && args[p[0]] !== undefined) check(step, `request ${name}.${p[0]} (${p[1].def ?? "op " + (p[1].op ?? "read")})`, args[p[0]], { ...p[1], dir: "request" }, knownRequest);
  if (r.status !== 200) {
    record(step, `HTTP status`, false, `HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
    return null;
  }
  if (r.body?.error) {
    record(step, "JSON-RPC result", false, `JSON-RPC error ${JSON.stringify(r.body.error).slice(0, 300)}`);
    return null;
  }
  check(step, "JSON-RPC response (mcp_tool_call#response)", r.body, { schema: S("transports/mcp_tool_call.json"), def: "response", dir: "response" });
  const sc = r.body.result.structuredContent;
  const text = r.body.result.content?.[0]?.text;
  record(step, "content[0].text == structuredContent", text != null && JSON.stringify(JSON.parse(text)) === JSON.stringify(sc));
  record(step, 'ucp.version == "2026-08-25"', VERSION_OK(sc), VERSION_OK(sc) ? "" : JSON.stringify(sc?.ucp));
  if (sc?.ucp?.status === "error") check(step, `response error_response`, sc, { schema: S("common/types/error_response.json"), dir: "response" });
  else if (RESPONSE[name]) check(step, `response ${name} (${RESPONSE[name].def})`, sc, { ...RESPONSE[name], dir: "response" });
  else check(step, `response ${name} (composed from ucp.capabilities)`, sc, { dir: "response", op: "read" });
  return sc;
}

const stub = await startStub();
const redirectUri = `${stub.base}/oauth/callback`;
const z = await startZoommer(stub, { OAUTH_EXTRA_REDIRECT_URIS: redirectUri });
const base = z.base;
const M = meta(stub.profileUrl);
const MK = () => meta(stub.profileUrl, { "idempotency-key": uuid() });
let failed = false;
try {
  // ---------- business profile
  const pr = await fetch(`${base}/.well-known/ucp`);
  const profile = await pr.json();
  record("profile", "GET /.well-known/ucp → 200", pr.status === 200);
  const cc = pr.headers.get("cache-control") ?? "";
  record("profile", "Cache-Control public, max-age≥60", /public/.test(cc) && Number(/max-age=(\d+)/.exec(cc)?.[1]) >= 60, cc);
  check("profile", "profile.json#business_schema", profile, { schema: S("profile.json"), def: "business_schema" });
  // namespace authority binding: ge.zoommer.* → https://zoommer.ge/...; the mock serves identical copies at the same path
  const own = [...Object.entries(profile.ucp.capabilities), ...Object.entries(profile.ucp.payment_handlers)].filter(([k]) => k.startsWith("ge.zoommer."));
  record("profile", "ge.zoommer.* schema/spec URLs on https://zoommer.ge", own.length === 4 && own.every(([, v]) => v.every((e) => e.schema.startsWith("https://zoommer.ge/ucp/schemas/") && e.spec.startsWith("https://zoommer.ge/ucp/specs/"))));
  for (const [k, v] of own) {
    const path = new URL(v[0].schema).pathname;
    const s = await fetch(`${base}${path}`);
    const sj = s.status === 200 ? await s.json() : {};
    record("profile", `mock serves ${path}`, s.status === 200 && sj.$id === v[0].schema, sj.$id ?? `HTTP ${s.status}`);
  }
  record("profile", "keys[] ES256 P-256 public JWK, no d", profile.keys?.length === 1 && profile.keys[0].alg === "ES256" && profile.keys[0].crv === "P-256" && !("d" in profile.keys[0]), profile.keys?.[0]?.kid);

  // ---------- anonymous catalog + cart
  const search = await call("search_catalog", base, "search_catalog", { meta: M, catalog: { query: "Pixel", filters: { price: { max: 150000 } }, pagination: { limit: 3 } } });
  record("search_catalog", "found Pixel ≤ 1,500 ₾", !!search?.products?.some((p) => p.id === "52563"));
  const lookup = await call("lookup_catalog", base, "lookup_catalog", { meta: M, catalog: { ids: ["900001", "43991", "900002"] } });
  record("lookup_catalog", "iPhone 16 out of stock at reset", lookup?.products?.find((p) => p.id === "43991")?.variants[0].availability.available === false);
  await call("get_product", base, "get_product", { meta: M, catalog: { id: "900002" } });
  const cart = await call("create_cart", base, "create_cart", { meta: M, cart: { line_items: [{ item: { id: "900001" }, quantity: 1 }] } });
  await call("get_cart", base, "get_cart", { meta: M, id: cart.id });
  await call("update_cart", base, "update_cart", { meta: M, id: cart.id, cart: { line_items: [{ item: { id: "900001" }, quantity: 2 }] } });
  const cart2 = await call("create_cart (to cancel)", base, "create_cart", { meta: M, cart: { line_items: [{ item: { id: "900002" }, quantity: 1 }] } });
  const ck = MK();
  const c1 = await call("cancel_cart", base, "cancel_cart", { meta: ck, id: cart2.id });
  const c2 = await mcpCall(base, "cancel_cart", { meta: ck, id: cart2.id });
  record("cancel_cart", "same idempotency-key → same response", JSON.stringify(c2.body.result?.structuredContent) === JSON.stringify(c1));

  // ---------- identity: no token → 401 identity_required
  const anon = await mcpCall(base, "create_checkout", { meta: M, checkout: { line_items: [{ item: { id: "900001" }, quantity: 1 }] } });
  record("identity", "create_checkout without token → 401", anon.status === 401, `WWW-Authenticate: ${anon.headers["www-authenticate"]}`);
  check("identity", "401 body = error_response (identity_required)", anon.body, { schema: S("common/types/error_response.json"), dir: "response" });
  record("identity", "message code identity_required", anon.body?.messages?.[0]?.code === "identity_required");

  // ---------- OAuth 2.0 + PKCE (S256) account linking, programmatic (OTP read from the stub SMS gateway)
  const tok = await linkAccount({ base, stub, redirectUri });
  record("identity", "OAuth code+PKCE → access_token", !!tok.access_token, `scope="${tok.scope}"`);
  const T = { token: tok.access_token };

  // ---------- checkout
  const chk = await call("create_checkout (cart_id)", base, "create_checkout", { meta: M, checkout: { cart_id: cart.id, line_items: [] } }, T);
  record("create_checkout", "status ready_for_complete", chk?.status === "ready_for_complete", chk?.status);
  record("create_checkout", "merchant + ap2.merchant_authorization", chk?.merchant?.id === "zoommer" && /^[\w-]+\.\.[\w-]+$/.test(chk?.ap2?.merchant_authorization ?? ""));
  // merchant_authorization verifies with the profile key over JCS(checkout minus ap2)
  record("create_checkout", "merchant_authorization verifies (ES256, JCS)", await verifyMerchantAuth(chk, profile.keys[0]));
  const again = await call("create_checkout (same cart)", base, "create_checkout", { meta: M, checkout: { cart_id: cart.id, line_items: [] } }, T);
  record("create_checkout", "cart → checkout idempotent (same id)", again?.id === chk?.id);
  await call("get_checkout", base, "get_checkout", { meta: M, id: chk.id }, T);
  const upd = await call("update_checkout", base, "update_checkout", { meta: M, id: chk.id, checkout: { line_items: [{ item: { id: "900001" }, quantity: 1 }] } }, T);
  record("update_checkout", "total 3900 tetri after update", upd?.totals?.find((t) => t.type === "total")?.amount === 3900);
  const oos = await call("create_checkout (iPhone 16 OOS)", base, "create_checkout", { meta: M, checkout: { line_items: [{ item: { id: "43991" }, quantity: 1 }] } }, T);
  record("create_checkout", "iPhone 16 → incomplete + out_of_stock", oos?.status === "incomplete" && oos?.messages?.some((m) => m.code === "out_of_stock"));
  await call("cancel_checkout", base, "cancel_checkout", { meta: MK(), id: oos.id }, T);

  // complete with an AP2 v0.2 style dSD-JWT chain (what the control plane sends): "<jwt>~<disc>~~<kb-jwt>~"
  const jwt = (o) => `${Buffer.from(JSON.stringify({ alg: "ES256", typ: "dc+sd-jwt" })).toString("base64url")}.${Buffer.from(JSON.stringify(o)).toString("base64url")}.c2ln`;
  const ap2Chain = `${jwt({ vct: "mandate.checkout" })}~WyJzYWx0IiwiY2hlY2tvdXQiXQ~~${jwt({ aud: "zoommer" })}~`;
  const completeKey = MK();
  const completeArgs = { meta: completeKey, id: chk.id, checkout: { payment: { instruments: [{ id: "pi_1", handler_id: "solana_tgel", type: "spl_token_transfer", credential: { type: "ap2_payment_mandate", token: ap2Chain } }] }, ap2: { checkout_mandate: ap2Chain } } };
  const done = await call("complete_checkout", base, "complete_checkout", completeArgs, { ...T, knownRequest: (r) => r.errors?.every((e) => e.path === "/ap2/checkout_mandate") });
  record("complete_checkout", "status complete_in_progress, no order", done?.status === "complete_in_progress" && !("order" in done));
  const replay = await mcpCall(base, "complete_checkout", completeArgs, T);
  record("complete_checkout", "same idempotency-key → identical response", JSON.stringify(replay.body.result?.structuredContent) === JSON.stringify(done));
  const conflict = await mcpCall(base, "complete_checkout", { ...completeArgs, checkout: { ...completeArgs.checkout, ap2: { checkout_mandate: "eyJhIjoxfQ.eyJiIjoyfQ.c2ln" } } }, T);
  record("complete_checkout", "same key, other payload → -32000 conflict", conflict.body?.error?.code === -32000, JSON.stringify(conflict.body?.error?.data ?? {}));
  // the same complete request with a mandate that matches the 2026-08-25 pattern validates fully
  check("complete_checkout", "request (pattern-conforming mandate)", { ...completeArgs.checkout, ap2: { checkout_mandate: "eyJhIjoxfQ.eyJiIjoyfQ.c2ln~WyJzIl0" } }, { schema: COMPOSED_CHECKOUT, op: "complete", dir: "request" });

  const zOrders = await (await fetch(`${base}/demo-admin/orders`)).json();
  const zOrder = zOrders.find((o) => o.comment === `UCP checkout ${chk.id}`);
  record("complete_checkout", "Zoommer order PENDING_PAYMENT via /v1/Orders/checkout", zOrder?.status === "PENDING_PAYMENT", `order ${zOrder?.id}`);
  await call("get_order (pending)", base, "get_order", { meta: M, id: String(zOrder.id) }, T);

  // settle with a REAL devnet transfer (39.00 ₾ to the merchant) through the signed extension → completed + PAID
  const sbody = { checkout_id: chk.id, rail: "solana", psp_reference: SOLANA_PAYMENT_TX, amount: { amount: 3900, currency: "GEL" }, transaction_id: `tx_${uuid()}` };
  const sr = await fetch(`${base}/ext/agent-payments/settlement`, { method: "POST", headers: { "content-type": "application/json", "x-cp-signature": stub.key.signDetached(sbody) }, body: JSON.stringify(sbody) });
  const sj = await sr.json();
  record("settlement (devnet)", "signed settlement → 200 PAID", sr.status === 200 && sj.status === "PAID", JSON.stringify(sj).slice(0, 200));
  const completed = await call("get_checkout (completed)", base, "get_checkout", { meta: M, id: chk.id }, T);
  record("get_checkout", "status completed with order{id,permalink_url}", completed?.status === "completed" && completed?.order?.id === String(zOrder.id) && !!completed?.order?.permalink_url);
  await fetch(`${base}/demo-admin/orders/${zOrder.id}/deliver`, { method: "POST" });
  const order = await call("get_order (delivered)", base, "get_order", { meta: M, id: String(zOrder.id) }, T);
  record("get_order", "fulfillment events processing→shipped→delivered", JSON.stringify(order?.fulfillment?.events?.map((e) => e.type)) === JSON.stringify(["processing", "shipped", "delivered"]), JSON.stringify(order?.fulfillment?.events?.map((e) => e.type)));
  const rbody = { order_id: String(zOrder.id), rail: "solana", psp_reference: SOLANA_PAYMENT_TX, amount: { amount: 3900, currency: "GEL" }, kind: "dispute_opened", reason: "Item not as described (validation run)" };
  const rr = await fetch(`${base}/ext/agent-payments/refund`, { method: "POST", headers: { "content-type": "application/json", "x-cp-signature": stub.key.signDetached(rbody) }, body: JSON.stringify(rbody) });
  record("refund ext (dispute_opened)", "→ 200", rr.status === 200, `HTTP ${rr.status}`);
  const disputed = await call("get_order (dispute)", base, "get_order", { meta: M, id: String(zOrder.id) }, T);
  record("get_order", "adjustment dispute pending appended", disputed?.adjustments?.some((a) => a.type === "dispute" && a.status === "pending"));

  // ---------- SDK client pass: tools/list + Client.callTool on every tool (compiles outputSchema, validates structuredContent)
  await sdkPass(base, tok.access_token);
} catch (e) {
  record("run", "unexpected exception", false, String(e.stack || e).slice(0, 500));
} finally {
  z.stop();
  await stub.close();
}

async function verifyMerchantAuth(checkout, jwk) {
  const { createPublicKey, verify } = await import("node:crypto");
  const { jcs } = await import("./lib/harness.mjs");
  const [h, , s] = checkout.ap2.merchant_authorization.split(".");
  const { ap2, ...rest } = checkout;
  const key = createPublicKey({ key: jwk, format: "jwk" });
  return verify("sha256", Buffer.from(`${h}.${Buffer.from(jcs(rest)).toString("base64url")}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
}

async function sdkPass(base, token) {
  const client = new Client({ name: "validate-ucp", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/ucp/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } });
  await client.connect(transport);
  const { tools } = await client.listTools();
  const expected = ["search_catalog", "lookup_catalog", "get_product", "create_cart", "get_cart", "update_cart", "cancel_cart", "create_checkout", "get_checkout", "update_checkout", "complete_checkout", "cancel_checkout", "get_order"];
  const names = tools.map((t) => t.name).sort();
  record("MCP SDK client", "tools/list = the 13 UCP shopping tools", JSON.stringify(names) === JSON.stringify([...expected].sort()), names.join(","));
  record("MCP SDK client", "every tool has inputSchema + outputSchema", tools.every((t) => t.inputSchema?.type === "object" && t.outputSchema?.type === "object"));
  const sdk = async (name, args) => {
    try {
      const r = await client.callTool({ name, arguments: args });
      record("MCP SDK client", `callTool ${name} (outputSchema check)`, !r.isError && !!r.structuredContent, r.isError ? JSON.stringify(r.content).slice(0, 200) : "");
      return r.structuredContent;
    } catch (e) {
      record("MCP SDK client", `callTool ${name} (outputSchema check)`, false, String(e.message).slice(0, 300));
      return null;
    }
  };
  await sdk("search_catalog", { meta: M, catalog: { query: "iPhone", pagination: { limit: 2 } } });
  await sdk("lookup_catalog", { meta: M, catalog: { ids: ["900001"] } });
  await sdk("get_product", { meta: M, catalog: { id: "52563" } });
  const c = await sdk("create_cart", { meta: M, cart: { line_items: [{ item: { id: "52563" }, quantity: 1 }] } });
  await sdk("get_cart", { meta: M, id: c?.id });
  await sdk("update_cart", { meta: M, id: c?.id, cart: { line_items: [{ item: { id: "52563" }, quantity: 1 }, { item: { id: "900001" }, quantity: 1 }] } });
  const k = await sdk("create_checkout", { meta: M, checkout: { cart_id: c?.id, line_items: [] } });
  await sdk("get_checkout", { meta: M, id: k?.id });
  await sdk("update_checkout", { meta: M, id: k?.id, checkout: { line_items: [{ item: { id: "52563" }, quantity: 1 }] } });
  await sdk("complete_checkout", { meta: MK(), id: k?.id, checkout: { payment: { instruments: [{ id: "pi_1", handler_id: "flitt_card", type: "card", credential: { type: "ap2_payment_mandate", token: "eyJhIjoxfQ.eyJiIjoyfQ.c2ln~" } }] }, ap2: { checkout_mandate: "eyJhIjoxfQ.eyJiIjoyfQ.c2ln~" } } });
  await sdk("cancel_checkout", { meta: MK(), id: k?.id });
  await sdk("cancel_cart", { meta: MK(), id: c?.id });
  await sdk("get_order", { meta: M, id: "99999999" });
  await client.close();
}

// ---------- report
const pass = rows.filter((r) => r.ok).length;
const known = rows.filter((r) => !r.ok && r.known).length;
const fail = rows.filter((r) => !r.ok && !r.known).length;
failed = fail > 0;
const now = new Date().toISOString();
const ver = execFileSync(UCP, ["--version"], { encoding: "utf8" }).trim();
const table = rows.map((r) => `| ${r.ok ? "PASS" : r.known ? "KNOWN" : "FAIL"} | ${r.step} | ${r.target} | ${String(r.detail).replace(/\|/g, "\\|").replace(/\n/g, " ")} |`).join("\n");
const txt = rows.map((r) => `${(r.ok ? "PASS" : r.known ? "KNOWN" : "FAIL").padEnd(5)} ${r.step.padEnd(34)} ${r.target.padEnd(44)} ${r.detail}`.trimEnd()).join("\n");
const summary = `${pass} pass, ${fail} fail, ${known} known spec conflict(s) — ${now}, ${ver}, UCP 2026-08-25`;
mkdirSync(join(ROOT, "data"), { recursive: true });
writeFileSync(join(ROOT, "data/validate-ucp.txt"), `${summary}\n\n${txt}\n`);
writeFileSync(
  join(ROOT, "VALIDATION-UCP.md"),
  `# UCP validation — Zoommer MCP server

Generated by \`node scripts/validate-ucp.mjs\` (do not edit by hand). ${summary}.

What it does: starts a fresh Zoommer instance and a stub control plane (own P-256 key, mock SMS inbox), drives all 13
UCP shopping tools over MCP streamable HTTP (raw JSON-RPC, then again through the official MCP SDK \`Client\`, which compiles
each tool's \`outputSchema\` and checks \`structuredContent\`), links the account with OAuth 2.0 code + PKCE S256 (OTP read
from the stub SMS gateway), settles one checkout with a real Solana devnet transfer through the signed extension, and
validates every request and response with \`ucp-schema validate --schema-local-base research/specs/ucp-2026-08-25/source/schemas
--schema-remote-base ${REMOTE}\`: JSON-RPC envelopes against \`transports/mcp_tool_call.json\`, tool payloads against
their schema/op (checkout requests against checkout + fulfillment + ap2_mandate as composed by \`ucp-schema compose\`),
catalog responses against their \`$defs\`, and cart/checkout/order responses self-described (composed from
\`ucp.capabilities[*].schema\`).

**KNOWN** rows are not our bug: the AP2 v0.2 SDK's dSD-JWT chains (\`<jwt>~<disclosure>~~<kb-jwt>~\`, with \`~~\` and a
trailing \`~\`) do not match UCP 2026-08-25's \`checkout_mandate\` pattern \`^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]*\\.[A-Za-z0-9_-]+(~[A-Za-z0-9_-]+)*$\`
(\`payment_ap2_mandate.json#/$defs/checkout_mandate\`). Zoommer accepts the AP2 form anyway (any non-empty string); the same
request with a pattern-conforming mandate validates (row "request (pattern-conforming mandate)").

| Result | Step | Checked | Detail |
|---|---|---|---|
${table}
`,
);
console.log(`\n${summary}`);
process.exit(failed ? 1 : 0);

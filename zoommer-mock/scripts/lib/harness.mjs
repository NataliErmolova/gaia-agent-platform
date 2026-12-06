import { join } from "node:path";
import { tmpdir } from "node:os";
// Test harness shared by validate-ucp / test-oauth / test-ext.
// - startStub(): a stand-in for the control plane (C): platform profile with its OWN P-256 key,
//   mock SMS gateway inbox (that is how tests read the OTP: like reading the phone), order-webhook sink.
// - startZoommer(): spawns a fresh Zoommer server (tsx src/server.ts) on a free port wired to the stub.
// Nothing here touches the demo instance on :4300.
import http from "node:http";
import { spawn } from "node:child_process";
import { generateKeyPairSync, sign as nodeSign, createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const UCP_VERSION = "2026-08-25";

export function jcs(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : jcs(x))).join(",")}]`;
  if (typeof v === "object") {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${jcs(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
const b64u = (b) => Buffer.from(b).toString("base64url");

export function makeKey(kid) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const j = publicKey.export({ format: "jwk" });
  return {
    kid,
    privateKey,
    jwk: { kid, kty: "EC", crv: "P-256", x: j.x, y: j.y, alg: "ES256", use: "sig" },
    /** detached JWS over JCS(body) */
    signDetached(body) {
      const h = b64u(JSON.stringify({ alg: "ES256", kid }));
      const sig = nodeSign("sha256", Buffer.from(`${h}.${b64u(jcs(body))}`), { key: privateKey, dsaEncoding: "ieee-p1363" });
      return `${h}..${b64u(sig)}`;
    },
  };
}

const readBody = (req) => new Promise((res) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => res(s)); });

export async function startStub({ kid = "cp-test-2026-12" } = {}) {
  const key = makeKey(kid);
  const inbox = [];
  const webhooks = [];
  let base = "";
  const server = http.createServer(async (req, res) => {
    const body = await readBody(req);
    const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
    if (req.method === "GET" && req.url === "/.well-known/ucp") return send(200, platformProfile(base, key.jwk));
    if (req.method === "POST" && req.url === "/sms-gateway/send") {
      if (req.headers["x-sms-gateway-key"] !== (process.env.SMS_GATEWAY_KEY ?? "demo-sms-key")) return send(401, { error: "bad key" });
      const m = JSON.parse(body || "{}");
      inbox.push({ ...m, at: Date.now() });
      return send(200, { ok: true, id: `sms_${inbox.length}` });
    }
    if (req.method === "POST" && req.url === "/ucp/webhooks/order") {
      webhooks.push({ headers: req.headers, body: JSON.parse(body || "null"), at: Date.now() });
      return send(200, { ok: true });
    }
    send(404, { error: "not found" });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    key,
    inbox,
    webhooks,
    profileUrl: `${base}/.well-known/ucp`,
    /** Wait for the next SMS to `to` (E.164) after index `since`; returns the message. */
    async waitForSms(to, since = 0, timeoutMs = 8000) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        const m = inbox.slice(since).find((x) => x.to === to);
        if (m) return m;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`no SMS to ${to} within ${timeoutMs} ms`);
    },
    otpFrom(msg) {
      const m = /\b(\d{6})\b/.exec(msg.text ?? "");
      if (!m) throw new Error(`no 6-digit code in SMS: ${msg.text}`);
      return m[1];
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

export function platformProfile(base, jwk) {
  const cap = (name, path, schema, extra = {}) => [{ version: UCP_VERSION, spec: `https://ucp.dev/${UCP_VERSION}/specification/${path}`, schema: `https://ucp.dev/${UCP_VERSION}/schemas/${schema}`, ...extra }];
  return {
    ucp: {
      version: UCP_VERSION,
      services: {
        "dev.ucp.shopping": [{ version: UCP_VERSION, spec: `https://ucp.dev/${UCP_VERSION}/specification/overview`, transport: "mcp", schema: `https://ucp.dev/${UCP_VERSION}/services/shopping/mcp.openrpc.json` }],
      },
      capabilities: {
        "dev.ucp.shopping.catalog.search": cap("x", "shopping/catalog/search", "shopping/catalog_search.json"),
        "dev.ucp.shopping.catalog.lookup": cap("x", "shopping/catalog/lookup", "shopping/catalog_lookup.json"),
        "dev.ucp.shopping.cart": cap("x", "shopping/cart", "shopping/cart.json"),
        "dev.ucp.shopping.checkout": cap("x", "shopping/checkout", "shopping/checkout.json"),
        "dev.ucp.shopping.fulfillment": cap("x", "shopping/extensions/fulfillment", "shopping/fulfillment.json", { extends: "dev.ucp.shopping.checkout" }),
        "dev.ucp.shopping.order": cap("x", "shopping/order", "shopping/order.json", { config: { webhook_url: `${base}/ucp/webhooks/order` } }),
        "dev.ucp.common.identity_linking": cap("x", "common/identity-linking", "common/identity_linking.json"),
        "dev.ucp.common.payment.ap2_mandate": cap("x", "payment/extensions/ap2-mandates", "common/payment_ap2_mandate.json", { extends: "dev.ucp.shopping.checkout" }),
      },
      payment_handlers: {},
    },
    keys: [jwk],
  };
}

async function freePort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}

/** Spawn a fresh Zoommer server wired to the stub. */
export async function startZoommer(stub, env = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const logs = [];
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: ROOT,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      PUBLIC_UCP_BASE: base,
      CP_BASE_URL: stub.base,
      PLATFORM_PROFILE_OVERRIDE_URL: stub.profileUrl,
      SMS_GATEWAY_URL: `${stub.base}/sms-gateway/send`,
      ORDER_WEBHOOK_URL: `${stub.base}/ucp/webhooks/order`,
      LOG_LEVEL: "warn",
      // fresh used-payment ledger per test instance (the fixed devnet proof txs are re-verified every run)
      PSP_LEDGER_FILE: join(tmpdir(), `zoommer-psp-ledger-${process.pid}-${port}.json`),
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => logs.push(String(d)));
  child.stderr.on("data", (d) => logs.push(String(d)));
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) break;
    } catch {}
    if (child.exitCode != null) throw new Error(`zoommer exited: ${logs.join("")}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  return { base, port, logs, stop: () => { child.kill("SIGTERM"); } };
}

let rpcId = 0;
/** Raw MCP tools/call over streamable HTTP (JSON response mode). */
export async function mcpCall(base, name, args, { token, headers = {} } = {}) {
  const request = { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } };
  const r = await fetch(`${base}/ucp/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: JSON.stringify(request),
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { request, status: r.status, headers: Object.fromEntries(r.headers), body };
}

export function pkcePair() {
  const verifier = b64u(randomBytes(32));
  const challenge = b64u(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export const meta = (profile, extra = {}) => ({ "ucp-agent": { profile }, ...extra });
export const uuid = () => crypto.randomUUID();

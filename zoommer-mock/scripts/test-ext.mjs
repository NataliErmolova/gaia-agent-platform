// Extensions (contract §5, §6) against a fresh Zoommer instance + stub control plane (own P-256 key).
// REAL: Flitt sandbox payments (Playwright + test card 4444555511116666, preauth hold like the control plane),
// Solana devnet reads of the real txs in app/SOLANA-PROOF.md. Usage: node scripts/test-ext.mjs
import "./_admin-token.mjs";
import { createRequire } from "node:module";
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { startStub, startZoommer, makeKey, mcpCall, meta, uuid, jcs } from "./lib/harness.mjs";
import { linkAccount } from "./lib/oauth-client.mjs";

const require = createRequire(new URL("../../app/package.json", import.meta.url));
const CHROME = process.env.CHROME || "/home/widger/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";
const FLITT = "https://pay.flitt.com/api";

// Real devnet txs from app/SOLANA-PROOF.md (inspected with getTransaction):
const SOL_PAY = "3vPaMUZ1jRMDbL8qah2msbdHEAPbAChumMwPM7TB4Jq1zBTeMVYiZFpwPizGJk6rn7bFjwKf1t4HZZ5koSAvbW31"; // 3900 raw tGEL → merchant
const SOL_REFUND = "2ytjkGtRpJ5gWuhzX332NPunLfEdzZ1fqdeBZvYKAovRT1eW4gt1A33QKkhwpZDtsj6MnQ8S5XkgD1n7wwsJRf5s"; // 3900 out of merchant
const SOL_X402 = "3mWaJdq3EG7fbmyjh4BwmdUEsycvWGxYpFyUxc6TnkvkBUHpmQfXbZ1V7NcYPAnjNzqEYJ2t5Ez5dRhcfSmVjLrs"; // 1 raw → merchant
const SOL_HOLD = "3UMNXz9Ct75MdxjfL3NsVc2KiQpW1MiFjGcQurvPsDifYSnoqDgmLnPBrRP2GErYKxih9cjMDgj3oxzE9q2h6Ry9"; // 500 raw → escrow

const CHARGER = "900001", CASE = "900002", PIXEL = "52563";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

// ---- Flitt (same calls as src/lib/flitt.ts / app/src/flitt.js) ----
function flittSign(p) {
  const vals = Object.keys(p).filter((k) => k !== "signature" && p[k] !== "" && p[k] != null).sort().map((k) => String(p[k]));
  return createHash("sha1").update(["test", ...vals].join("|")).digest("hex");
}
async function flitt(path, req) {
  const body = { merchant_id: "1549901", ...req };
  body.signature = flittSign(body);
  const r = await fetch(`${FLITT}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request: body }) });
  return (await r.json()).response;
}
let browser;
/** A real approved Flitt preauth hold for `amount` tetri (what the control plane does), paid with the test card. */
async function realFlittHold(amount) {
  const order_id = `gaia-zm-agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const r = await flitt("checkout/url", { order_id, order_desc: "test-ext agent hold", amount, currency: "GEL", version: "1.0", preauth: "Y", lifetime: 900 });
  if (r.response_status !== "success") throw new Error(`checkout/url: ${JSON.stringify(r)}`);
  if (!browser) browser = await require("playwright").chromium.launch({ executablePath: CHROME });
  const p = await browser.newPage();
  await p.goto(r.checkout_url, { waitUntil: "networkidle" });
  await p.getByText("Card", { exact: true }).first().click().catch(() => {});
  await p.waitForTimeout(1200);
  await p.locator("input[name=f-card_number]").first().fill("4444555511116666");
  await p.locator("input[name=f-expiry_date]").first().fill("1230");
  await p.locator("input[name=f-cvv2]").first().fill("123");
  await p.getByRole("button", { name: /^Pay\s+[0-9]/ }).click();
  let st;
  for (let i = 0; i < 30; i++) {
    await p.waitForTimeout(1500);
    st = await flitt("status/order_id", { order_id, version: "1.0" });
    if (st.order_status === "approved" || st.order_status === "declined") break;
  }
  await p.close();
  return { order_id, status: st };
}

const stub = await startStub();
const LEDGER = `/tmp/zoommer-test-ext-ledger-${process.pid}.json`;
const z = await startZoommer(stub, { OAUTH_EXTRA_REDIRECT_URIS: `${stub.base}/oauth/callback`, PSP_LEDGER_FILE: LEDGER });
const B = z.base;
const M = (extra) => meta(stub.profileUrl, extra);
const signed = (path, body, sig = stub.key.signDetached(body)) =>
  fetch(`${B}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(sig ? { "x-cp-signature": sig } : {}) }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
const adminOrder = async (id) => (await (await fetch(`${B}/demo-admin/orders`)).json()).find((o) => String(o.id) === String(id));
const tetriOf = (co) => co.totals.find((t) => t.type === "total").amount;

let token;
async function completedCheckout(productId, qty = 1, handler = "flitt_card") {
  const c = await mcpCall(B, "create_checkout", { meta: M(), checkout: { line_items: [{ item: { id: productId }, quantity: qty }] } }, { token });
  const co = c.body?.result?.structuredContent;
  if (!co?.id) throw new Error(`create_checkout: ${JSON.stringify(c.body).slice(0, 400)}`);
  const done = await mcpCall(B, "complete_checkout", {
    meta: M({ "idempotency-key": uuid() }),
    id: co.id,
    checkout: { payment: { instruments: [{ id: "pi_1", handler_id: handler, type: handler === "flitt_card" ? "card" : "spl_token_transfer", credential: { type: "ap2_payment_mandate", token: "test-payment-mandate" } }] }, ap2: { checkout_mandate: "test.checkout.mandate" } },
  }, { token });
  const sc = done.body?.result?.structuredContent;
  if (sc?.status !== "complete_in_progress") throw new Error(`complete_checkout: ${JSON.stringify(done.body).slice(0, 400)}`);
  const orderId = (await (await fetch(`${B}/demo-admin/orders`)).json())[0].id; // newest
  return { id: co.id, total: tetriOf(sc), orderId: String(orderId) };
}

try {
  // ---------- signatures ----------
  const probe = { checkout_id: "chk_none", rail: "flitt", psp_reference: "x", amount: { amount: 100, currency: "GEL" }, transaction_id: "t" };
  let r = await signed("/ext/agent-payments/settlement", probe, null);
  check("settlement unsigned → 401 signature_missing", r.status === 401 && r.body.code === "signature_missing", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/settlement", probe, "eyJhbGciOiJFUzI1NiJ9..AAAA");
  check("settlement garbage signature → 401", r.status === 401 && r.body.code === "signature_invalid", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/settlement", probe, makeKey(stub.key.kid).signDetached(probe));
  check("settlement signed by another key (same kid) → 401", r.status === 401 && r.body.code === "signature_invalid", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/settlement", probe, makeKey("cp-unknown").signDetached(probe));
  check("settlement unknown kid → 401 key_not_found", r.status === 401 && r.body.code === "key_not_found", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/settlement", probe, stub.key.signDetached({ ...probe, amount: { amount: 1, currency: "GEL" } }));
  check("settlement body tampered after signing → 401", r.status === 401 && r.body.code === "signature_invalid", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/refund", { order_id: "1", rail: "flitt", psp_reference: "x", amount: { amount: 1, currency: "GEL" }, kind: "refund" }, null);
  check("refund unsigned → 401", r.status === 401, `${r.status} ${r.body.code}`);

  // ---------- x402 ----------
  const ps = (sig) => Buffer.from(JSON.stringify({ x402Version: 2, scheme: "exact", network: "solana-devnet", payload: { signature: sig } })).toString("base64");
  let x = await fetch(`${B}/ext/x402/verified-stock/${PIXEL}`);
  const reqd = JSON.parse(Buffer.from(x.headers.get("payment-required") ?? "", "base64").toString() || "null");
  const a = reqd?.accepts?.[0];
  check("x402 no payment → 402 + PAYMENT-REQUIRED", x.status === 402 && reqd?.x402Version === 2 && a?.scheme === "exact" && a?.network === "solana-devnet" && a?.amount === "1" && a?.payTo === "CqZnJkXS75RYVQTNqDAoP6rN7xCWdF5MQ9FRCSqeDU7F" && a?.asset === "9WUQzaBF7nebQ71GVwcCZMJfPpt9dXuXhyv4WVZgUuGn" && a?.resource === `${B}/ext/x402/verified-stock/${PIXEL}` && a?.maxTimeoutSeconds === 120, JSON.stringify(a));
  x = await fetch(`${B}/ext/x402/verified-stock/${PIXEL}`, { headers: { "payment-signature": ps(SOL_HOLD) } });
  let xb = await x.json();
  check("x402 real devnet tx that paid the escrow, not payTo → 402", x.status === 402 && /payment_not_verified/.test(xb.error), xb.error);
  x = await fetch(`${B}/ext/x402/verified-stock/${PIXEL}`, { headers: { "payment-signature": ps(SOL_X402) } });
  xb = await x.json();
  const pr = JSON.parse(Buffer.from(x.headers.get("payment-response") ?? "", "base64").toString() || "null");
  check("x402 real devnet tx (1 raw tGEL → merchant) → 200 + PAYMENT-RESPONSE", x.status === 200 && xb.productId === PIXEL && xb.verified_in_stock === true && xb.price?.amount === 144900 && xb.price?.currency === "GEL" && pr?.success === true && pr?.transaction === SOL_X402, `${x.status} ${JSON.stringify(xb)} ${JSON.stringify(pr)}`);
  x = await fetch(`${B}/ext/x402/verified-stock/${PIXEL}`, { headers: { "payment-signature": ps(SOL_X402) } });
  xb = await x.json();
  check("x402 replay of the same signature → 402", x.status === 402 && xb.error === "payment_already_used", xb.error);

  // ---------- account link + checkouts ----------
  const link = await linkAccount({ base: B, stub, redirectUri: `${stub.base}/oauth/callback` });
  token = link.access_token;
  check("OAuth link for the tests", !!token);

  // ---------- Solana settlement ----------
  const pix = await completedCheckout(PIXEL, 1, "solana_tgel");
  r = await signed("/ext/agent-payments/settlement", { checkout_id: pix.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: pix.total, currency: "GEL" }, transaction_id: "cp-1" });
  check("solana: real tx paid 3900 to merchant, order total 144900 → mismatch detected (422)", r.status === 422 && r.body.code === "PAYMENT_NOT_VERIFIED", `${r.status} ${r.body.message}`);
  check("  order stays PENDING_PAYMENT", (await adminOrder(pix.orderId))?.status === "PENDING_PAYMENT");
  r = await signed("/ext/agent-payments/settlement", { checkout_id: pix.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" } });
  check("settlement amount ≠ order total → 422 AMOUNT_MISMATCH", r.status === 422 && r.body.code === "AMOUNT_MISMATCH", `${r.status} ${r.body.code}`);

  const railCo = await completedCheckout(CHARGER); // completed with handler flitt_card
  r = await signed("/ext/agent-payments/settlement", { checkout_id: railCo.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" } });
  check("settlement rail ≠ the checkout's handler (flitt_card vs solana) → 422 RAIL_MISMATCH", r.status === 422 && r.body.code === "RAIL_MISMATCH", `${r.status} ${r.body.code}`);
  const solCo = await completedCheckout(CHARGER, 1, "solana_tgel");
  check("charger checkout total is 3900 tetri", solCo.total === 3900, String(solCo.total));
  const xp = (sig) => Buffer.from(JSON.stringify({ x402Version: 2, scheme: "exact", network: "solana-devnet", payload: { signature: sig } })).toString("base64");
  const front = await fetch(`${B}/ext/x402/verified-stock/${PIXEL}`, { headers: { "payment-signature": xp(SOL_PAY) } });
  check("x402 accepts a merchant payment tx (≥1 raw) — the front-running attempt", front.status === 200, String(front.status));
  const solBody = { checkout_id: solCo.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" }, transaction_id: "cp-2" };
  r = await signed("/ext/agent-payments/settlement", solBody);
  check("solana: real devnet tx (3900 raw tGEL → merchant) settles the 39 ₾ charger → 200 PAID", r.status === 200 && r.body.status === "PAID" && r.body.order_id === solCo.orderId && /\/shop#\/order\//.test(r.body.permalink_url), JSON.stringify(r.body));
  const solOrder = await adminOrder(solCo.orderId);
  check("  Zoommer order PAID, provider agent-solana", solOrder?.status === "PAID" && solOrder?.payment?.provider === "agent-solana", `${solOrder?.status} ${solOrder?.payment?.provider}`);
  check("  …and that x402 use did not block the settlement (separate namespace)", r.status === 200);
  const again = await signed("/ext/agent-payments/settlement", solBody);
  check("  same settlement again → identical 200", again.status === 200 && jcs(again.body) === jcs(r.body));
  const sol2 = await completedCheckout(CHARGER, 1, "solana_tgel");
  r = await signed("/ext/agent-payments/settlement", { ...solBody, checkout_id: sol2.id });
  check("solana: same tx for another checkout → 409 PSP_REFERENCE_REUSED", r.status === 409 && r.body.code === "PSP_REFERENCE_REUSED", `${r.status} ${r.body.code}`);
  const gc = await mcpCall(B, "get_checkout", { meta: M(), id: solCo.id }, { token });
  const gcs = gc.body?.result?.structuredContent;
  check("  get_checkout → completed with order {id, permalink_url}", gcs?.status === "completed" && gcs?.order?.id === solCo.orderId && !!gcs?.order?.permalink_url, `${gcs?.status} ${JSON.stringify(gcs?.order)}`);

  // ---------- disputes + Solana refund ----------
  const dBody = { order_id: solCo.orderId, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" }, kind: "dispute_opened", reason: "ბარათის მფლობელმა გაასაჩივრა" };
  r = await signed("/ext/agent-payments/refund", dBody);
  const dAdj = r.body.adjustments?.filter((x) => x.type === "dispute") ?? [];
  check("dispute_opened → UCP adjustment dispute pending", r.status === 200 && dAdj.length === 1 && dAdj[0].status === "pending", JSON.stringify(dAdj));
  r = await signed("/ext/agent-payments/refund", dBody);
  check("  same dispute_opened again → no second adjustment", r.status === 200 && r.body.adjustments.filter((x) => x.type === "dispute").length === 1);
  r = await signed("/ext/agent-payments/refund", { ...dBody, kind: "dispute_resolved", reason: "resolved for merchant" });
  const dAdj2 = r.body.adjustments?.filter((x) => x.type === "dispute") ?? [];
  check("dispute_resolved → new completed dispute adjustment, old one untouched (append-only)", dAdj2.length === 2 && dAdj2[0].status === "pending" && dAdj2[1].status === "completed");
  r = await signed("/ext/agent-payments/refund", { order_id: solCo.orderId, rail: "solana", psp_reference: SOL_HOLD, amount: { amount: 3900, currency: "GEL" }, kind: "refund", reason: "x" });
  check("solana refund with a tx that paid INTO escrow → 422, not refunded", r.status === 422 && (await adminOrder(solCo.orderId)).status === "PAID", `${r.status} ${r.body.message}`);
  r = await signed("/ext/agent-payments/refund", { order_id: solCo.orderId, rail: "solana", psp_reference: SOL_REFUND, amount: { amount: 3900, currency: "GEL" }, kind: "refund", reason: "მომხმარებელმა გააუქმა" });
  const rAdj = r.body.adjustments?.filter((x) => x.type === "refund") ?? [];
  check("solana refund (real tx: 3900 out of merchant) → REFUNDED + refund adjustment completed", r.status === 200 && rAdj.length === 1 && rAdj[0].status === "completed" && rAdj[0].totals?.[0]?.amount === -3900 && (await adminOrder(solCo.orderId)).status === "REFUNDED", `${r.status} ${JSON.stringify(rAdj)}`);

  // ---------- Flitt: real approved preauth hold → PAID ----------
  const fCo = await completedCheckout(CHARGER);
  const hold = await realFlittHold(fCo.total);
  check("Flitt sandbox hold approved (test card, preauth)", hold.status.order_status === "approved", `${hold.order_id} ${hold.status.order_status} capture_status=${hold.status.capture_status}`);
  const fBody = { checkout_id: fCo.id, rail: "flitt", psp_reference: hold.order_id, amount: { amount: fCo.total, currency: "GEL" }, transaction_id: "cp-3" };
  r = await signed("/ext/agent-payments/settlement", { ...fBody, psp_reference: "gaia-zm-agent-does-not-exist" });
  check("flitt: unknown Flitt order → 422 PAYMENT_NOT_VERIFIED", r.status === 422 && r.body.code === "PAYMENT_NOT_VERIFIED", r.body.message);
  // a real website payment (Zoommer's own Flitt checkout) started by the shopper for another of their orders
  const post = (path, body, tok) => fetch(`${B}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }).then((x) => x.json());
  const otp = await post("/v1/Users/generate-and-send-otp", { address: "+995555123456" });
  const login = await post("/v1/Account/login", { username: "+995555123456", code: otp.demoOtp });
  const started = await post("/v1/Payments/start", { orderId: Number(railCo.orderId) }, login.accessToken ?? login.token?.accessToken);
  const webPay = started.flittOrderId;
  r = await signed("/ext/agent-payments/settlement", { ...fBody, psp_reference: webPay });
  check("flitt: a Zoommer website payment's Flitt order id → 409 PSP_REFERENCE_REUSED", !!webPay && r.status === 409 && r.body.code === "PSP_REFERENCE_REUSED", `${webPay} ${r.status} ${r.body.code}`);
  const [fa, fb] = await Promise.all([signed("/ext/agent-payments/settlement", fBody), signed("/ext/agent-payments/settlement", fBody)]);
  check("flitt: same settlement sent twice at once → both 200 with the same body (retry waits, no 409)", fa.status === 200 && fb.status === 200 && jcs(fa.body) === jcs(fb.body), `${fa.status}/${fb.status} ${fb.body.code ?? ""}`);
  r = fa;
  check("flitt: real approved hold → 200 PAID", r.status === 200 && r.body.status === "PAID" && r.body.order_id === fCo.orderId, JSON.stringify(r.body));
  const fOrder = await adminOrder(fCo.orderId);
  check("  Zoommer order PAID, flittOrderId = hold", fOrder?.status === "PAID" && fOrder?.payment?.flittOrderId === hold.order_id, `${fOrder?.status} ${fOrder?.payment?.flittOrderId}`);
  const fAgain = await signed("/ext/agent-payments/settlement", fBody);
  check("  same settlement again → identical response", fAgain.status === 200 && jcs(fAgain.body) === jcs(r.body));
  r = await signed("/ext/agent-payments/settlement", { ...fBody, psp_reference: "gaia-zm-agent-other" });
  check("  other psp_reference for the settled checkout → 409 ALREADY_SETTLED", r.status === 409 && r.body.code === "ALREADY_SETTLED", r.body.code);
  const fGet = await mcpCall(B, "get_checkout", { meta: M(), id: fCo.id }, { token });
  check("  get_checkout → completed + order", fGet.body?.result?.structuredContent?.status === "completed" && fGet.body?.result?.structuredContent?.order?.id === fCo.orderId);

  // refund before Flitt reversed → refused; after reverse → REFUNDED
  r = await signed("/ext/agent-payments/refund", { order_id: fCo.orderId, rail: "solana", psp_reference: SOL_REFUND, amount: { amount: fCo.total, currency: "GEL" }, kind: "refund", reason: "x" });
  check("refund of a Flitt-paid order claimed with a Solana tx → 422 RAIL_MISMATCH, still PAID", r.status === 422 && r.body.code === "RAIL_MISMATCH" && (await adminOrder(fCo.orderId)).status === "PAID", `${r.status} ${r.body.code}`);
  r = await signed("/ext/agent-payments/refund", { order_id: fCo.orderId, rail: "flitt", psp_reference: hold.order_id, amount: { amount: fCo.total, currency: "GEL" }, kind: "refund", reason: "x" });
  check("flitt refund claimed while Flitt still shows approved → 422", r.status === 422 && r.body.code === "PAYMENT_NOT_VERIFIED", r.body.message);
  const rev = await flitt("reverse/order_id", { order_id: hold.order_id, amount: fCo.total, currency: "GEL", version: "1.0" });
  r = await signed("/ext/agent-payments/refund", { order_id: fCo.orderId, rail: "flitt", psp_reference: hold.order_id, amount: { amount: fCo.total, currency: "GEL" }, kind: "refund", reason: "Refund via control plane" });
  check("flitt refund after real reverse → REFUNDED + adjustment", rev.response_status === "success" && r.status === 200 && r.body.adjustments?.some((x) => x.type === "refund" && x.status === "completed") && (await adminOrder(fCo.orderId)).status === "REFUNDED", `${rev.response_status} ${r.status} ${r.body.message ?? ""}`);

  // ---------- out of stock at settlement ----------
  const oCo = await completedCheckout(CASE);
  const caseStockBefore = (await (await fetch(`${B}/demo-admin/products`)).json()).find((p) => String(p.id) === CASE)?.quantity;
  await fetch(`${B}/demo-admin/products/${CASE}/stock`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quantity: 0 }) });
  const oHold = await realFlittHold(oCo.total);
  r = await signed("/ext/agent-payments/settlement", { checkout_id: oCo.id, rail: "flitt", psp_reference: oHold.order_id, amount: { amount: oCo.total, currency: "GEL" }, transaction_id: "cp-4" });
  const oOrder = await adminOrder(oCo.orderId);
  check("out of stock after a real approved hold → 409 OUT_OF_STOCK, order NOT paid", oHold.status.order_status === "approved" && r.status === 409 && r.body.code === "OUT_OF_STOCK" && String(r.body.productId) === CASE && oOrder?.status === "PENDING_PAYMENT", `${r.status} ${JSON.stringify(r.body)} order=${oOrder?.status} (stock was ${caseStockBefore})`);
  const stockAfter = (await (await fetch(`${B}/demo-admin/products`)).json()).find((p) => String(p.id) === CASE)?.quantity;
  check("  stock not taken (still 0)", stockAfter === 0, String(stockAfter));
  await fetch(`${B}/demo-admin/products/${CASE}/stock`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quantity: 5 }) });
  r = await signed("/ext/agent-payments/settlement", { checkout_id: oCo.id, rail: "flitt", psp_reference: oHold.order_id, amount: { amount: oCo.total, currency: "GEL" } });
  check("  the OOS hold can't pay later after a restock (ref burned) → 409 PSP_REFERENCE_REUSED, still PENDING_PAYMENT", r.status === 409 && r.body.code === "PSP_REFERENCE_REUSED" && (await adminOrder(oCo.orderId))?.status === "PENDING_PAYMENT", `${r.status} ${r.body.code}`);
  await flitt("reverse/order_id", { order_id: oHold.order_id, amount: oCo.total, currency: "GEL", version: "1.0" }); // release the test hold

  // ---------- order webhooks ----------
  await new Promise((res) => setTimeout(res, 1500));
  const prof = await (await fetch(`${B}/.well-known/ucp`)).json();
  const zk = prof.keys.find((k) => k.kid === "zoommer-2026-12") ?? prof.keys[0];
  const pub = createPublicKey({ key: { kty: zk.kty, crv: zk.crv, x: zk.x, y: zk.y }, format: "jwk" });
  const verifyWh = (w) => {
    const [h, , s] = String(w.headers["x-merchant-signature"]).split(".");
    return nodeVerify("sha256", Buffer.from(`${h}.${Buffer.from(jcs(w.body)).toString("base64url")}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  };
  const forSol = stub.webhooks.filter((w) => w.body?.id === solCo.orderId);
  const paidWh = forSol.find((w) => w.body?.["ge.zoommer.order_status"] === "PAID" || w.body?.fulfillment?.events?.some((e) => e.type === "processing"));
  check("order webhook PAID received by platform with valid X-Merchant-Signature + Webhook-Id/Timestamp", !!paidWh && verifyWh(paidWh) && !!paidWh.headers["webhook-id"] && /^\d+$/.test(paidWh.headers["webhook-timestamp"]), `${stub.webhooks.length} webhooks total, ${forSol.length} for order ${solCo.orderId}`);
  check("webhooks for dispute + refund received (all signatures valid)", forSol.some((w) => w.body?.adjustments?.some((a) => a.type === "dispute")) && forSol.some((w) => w.body?.adjustments?.some((a) => a.type === "refund")) && forSol.every(verifyWh));
  const tampered = forSol[0] && { ...forSol[0], body: { ...forSol[0].body, id: "999" } };
  check("tampered webhook body fails signature check", tampered && !verifyWh(tampered));

  // ---------- used references survive a restart ----------
  z.stop();
  const z2 = await startZoommer(stub, { OAUTH_EXTRA_REDIRECT_URIS: `${stub.base}/oauth/callback`, PSP_LEDGER_FILE: LEDGER });
  try {
    const t2 = (await linkAccount({ base: z2.base, stub, redirectUri: `${stub.base}/oauth/callback` })).access_token;
    const c = (await mcpCall(z2.base, "create_checkout", { meta: M(), checkout: { line_items: [{ item: { id: CHARGER }, quantity: 1 }] } }, { token: t2 })).body?.result?.structuredContent;
    await mcpCall(z2.base, "complete_checkout", { meta: M({ "idempotency-key": uuid() }), id: c.id, checkout: { payment: { instruments: [{ id: "pi_1", handler_id: "solana_tgel", type: "spl_token_transfer", credential: { type: "ap2_payment_mandate", token: "t" } }] }, ap2: { checkout_mandate: "m" } } }, { token: t2 });
    const res = await fetch(`${z2.base}/ext/agent-payments/settlement`, { method: "POST", headers: { "content-type": "application/json", "x-cp-signature": stub.key.signDetached({ checkout_id: c.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" } }) }, body: JSON.stringify({ checkout_id: c.id, rail: "solana", psp_reference: SOL_PAY, amount: { amount: 3900, currency: "GEL" } }) });
    const rb = await res.json();
    check("after a restart the already-used devnet tx is still refused → 409 PSP_REFERENCE_REUSED", res.status === 409 && rb.code === "PSP_REFERENCE_REUSED", `${res.status} ${rb.code}`);
  } finally {
    z2.stop();
  }
  const fs = await import("node:fs");
  const badLedger = `${LEDGER}.bad`;
  fs.writeFileSync(badLedger, '{"half":');
  const refused = await startZoommer(stub, { PSP_LEDGER_FILE: badLedger }).then((z3) => (z3.stop(), false), () => true);
  fs.rmSync(badLedger, { force: true });
  check("a corrupt used-reference ledger stops the server (fail closed)", refused);
} catch (e) {
  check("test run", false, e.stack);
} finally {
  await browser?.close();
  z.stop();
  await import("node:fs").then((fs) => fs.rmSync(LEDGER, { force: true }));
  await stub.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);

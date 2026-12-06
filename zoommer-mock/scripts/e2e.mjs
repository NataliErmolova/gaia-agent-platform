// Drives the shop like a customer, in headless Chromium, against the REAL Flitt sandbox.
// Usage: node scripts/e2e.mjs [baseUrl]   (screenshots → data/e2e-*.png)
// Flows: approve card → PAID · decline card → PAYMENT_FAILED · return → admin accepts → Flitt reversed → REFUNDED.
import "./_admin-token.mjs";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../app/package.json", import.meta.url));
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://100.80.255.1:4300";
const CHROME = process.env.CHROME || "/home/widger/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

const b = await chromium.launch({ executablePath: CHROME });
const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const shot = (n) => page.screenshot({ path: `data/e2e-${n}.png`, fullPage: false });
await fetch(`${BASE}/demo-admin/reset`, { method: "POST" });

let flitt;
async function buyFirst(nameRe) {
  await page.goto(`${BASE}/shop#/`, { waitUntil: "networkidle" });
  const card = page.locator(".card", { hasText: nameRe }).first();
  await card.locator(".add").click();
  if (await page.locator("#lp").isVisible().catch(() => false)) {
    await page.fill("#lp", "555123456"); await page.click("#lb");
    await page.waitForFunction(() => /^\d{6}$/.test(document.querySelector("#lc")?.value ?? "")); await page.click("#lb"); // random OTP, prefilled from demoOtp
  }
  await page.waitForSelector("#bask.on");   // the basket pop-up replaced the "added" toast
  await page.click("#cartBtn"); await page.waitForSelector(".cartrow");
  await page.getByText("ყიდვა", { exact: true }).click();
  await page.waitForSelector("text=შეკვეთის დეტალები");
  await page.fill('[data-k="recipientFirstName"]', "Gaioz");
  await page.fill('[data-k="recipientLastName"]', "Tabatadze");
  await page.fill('[data-k="recipientPersonalNumber"]', "01001000000");
  await page.fill('[data-k="recipientPhoneNumber"]', "555123456");
  await shot("checkout");
  const popup = page.waitForEvent("popup");
  await page.click("#nextBtn");
  flitt = await popup;
  await flitt.waitForURL(/pay\.flitt\.com/, { timeout: 30000 });
}
async function payOnFlitt(card) {
  const f = flitt;
  await f.waitForLoadState("networkidle");
  await f.getByText("Card", { exact: true }).first().click(); await f.waitForTimeout(1500);
  await f.locator("input[name=f-card_number]").first().fill(card);
  await f.locator("input[name=f-expiry_date]").first().fill("1230");
  await f.locator("input[name=f-cvv2]").first().fill("123");
  await f.getByRole("button", { name: /^Pay\s+[0-9]/ }).click();
}
async function waitShopOrder() {
  // The ORIGINAL shop tab (not the Flitt tab) must show the order paid without any redirect.
  for (let i = 0; i < 60; i++) { if ((await page.locator("#ost").innerText().catch(() => "")) === "გადახდილი") return; await page.waitForTimeout(1000); }
  throw new Error("shop tab never showed paid: " + page.url());
}
const orderId = () => Number(page.url().match(/#\/order\/(\d+)/)?.[1]);
const adminOrder = async (id) => (await (await fetch(`${BASE}/demo-admin/orders`)).json()).find((o) => o.id === id);

// 1. Approved card
await page.goto(`${BASE}/shop#/`, { waitUntil: "networkidle" }); await shot("home");
await buyFirst(/./);
await flitt.screenshot({ path: "data/e2e-flitt.png" });
await payOnFlitt("4444555511116666");
await waitShopOrder();
await page.waitForSelector(".st");
const paidId = orderId();
await shot("paid");
const statusText = await page.locator("#ost").innerText();
let o = await adminOrder(paidId);
check("approve card → order PAID (shop page + server)", o.status === "PAID" && statusText === "გადახდილი", `order ${paidId}, Flitt ${o.payments.at(-1).flittOrderId} ${o.payments.at(-1).flittStatus}`);

// 2. Declined card
await buyFirst(/./);
const flittUrl = page.url();
await payOnFlitt("4444111155556666");
await flitt.waitForTimeout(6000);
await flitt.screenshot({ path: "data/e2e-declined-flitt.png" });
const declinedId = (await (await fetch(`${BASE}/demo-admin/orders`)).json())[0].id;
await flitt.close(); // shopper gives up on the Flitt tab; the shop tab is already on the order
check("shop tab shows the pending order while paying", page.url().includes(`#/order/${declinedId}`), page.url());
for (let i = 0; i < 10 && (await adminOrder(declinedId)).status === "PENDING_PAYMENT"; i++) await page.waitForTimeout(3000);
await page.waitForTimeout(4500);
await shot("failed");
o = await adminOrder(declinedId);
check("decline card → order PAYMENT_FAILED, shown in shop", o.status === "PAYMENT_FAILED" && (await page.locator(".banner.bad").count()) === 1, `${o.payment.failureReason}`);

// 3. Return → refund through Flitt
await fetch(`${BASE}/demo-admin/orders/${paidId}/ship`, { method: "POST" });
await fetch(`${BASE}/demo-admin/orders/${paidId}/deliver`, { method: "POST" });
await page.goto(`${BASE}/shop#/order/${paidId}`, { waitUntil: "networkidle" });
await page.click("#retBtn"); await page.waitForSelector("#ost:has-text('დაბრუნება')");
const adm = await b.newPage({ viewport: { width: 1440, height: 900 } });
adm.on("dialog", (d) => d.accept());
await adm.goto(`${BASE}/admin${process.env.DEMO_ADMIN_TOKEN ? "#t=" + process.env.DEMO_ADMIN_TOKEN : ""}`, { waitUntil: "networkidle" });
await adm.locator(`[data-a="accept-return"][data-id="${paidId}"]`).click();
for (let i = 0; i < 30 && (await adminOrder(paidId)).status !== "REFUNDED"; i++) await adm.waitForTimeout(1000);
await adm.waitForTimeout(3500); // let the admin page repaint
await adm.screenshot({ path: "data/e2e-admin.png" });
o = await adminOrder(paidId);
check("return → admin accept → Flitt reversed → REFUNDED", o.status === "REFUNDED" && o.payments.at(-1).flittStatus === "reversed", `reversal ${o.payments.at(-1).reversalAmountTetri} tetri`);
await page.goto(`${BASE}/shop#/order/${paidId}`, { waitUntil: "networkidle" }); await shot("refunded");

// 4. Cancel a paid (not shipped) order from the shop → Flitt reverse → REFUNDED
await buyFirst(/./);
await payOnFlitt("4444555511116666");
await waitShopOrder(); await page.waitForSelector(".st");
const cancelId = orderId();
page.once("dialog", (d) => d.accept());
await page.click("#cancelBtn");
await page.waitForSelector("#ost:has-text('დაბრუნებულია')", { timeout: 30000 });
await shot("cancelled-refunded");
o = await adminOrder(cancelId);
check("cancel paid order → Flitt reversed → REFUNDED", o.status === "REFUNDED" && o.payments.at(-1).flittStatus === "reversed", o.payments.at(-1).flittOrderId);

await b.close();
console.log(results.every((r) => r.ok) ? "ALL PASS" : "SOME FAILED");
process.exit(results.every((r) => r.ok) ? 0 : 1);

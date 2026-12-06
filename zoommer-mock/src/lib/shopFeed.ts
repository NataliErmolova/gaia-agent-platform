// [EXT] Live feed of what the shopper does on the WEBSITE (search, product views, cart, login code, checkout,
// Flitt payment start/result, orders) to the platform's judges' window. Each event is signed with Zoommer's ES256 key
// (detached JWS over JCS, the same key and format as the order webhooks) and posted to the control plane, which
// verifies it before adding it to its hash-chained audit log. Best effort: never blocks or fails the shop request.
// Only real requests are reported; nothing is synthesised.

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.ts";
import { findProduct } from "./lookup.ts";
import { signDetached } from "../ucp/keys.ts";

const url = () => process.env.SHOP_EVENT_URL ?? `${config.cpBase}/shop-events`;
let seq = 0;
const nameOf = (ref: unknown) => {
  try { const p = findProduct(ref as number | string); return p ? (p.name.ka || p.name.en) : undefined; } catch { return undefined; }
};
const mask = (phone: unknown) => String(phone ?? "").replace(/^(\+?\d{3,6})\d+(\d{2})$/, "$1•••$2");

export function shopEvent(type: string, data: Record<string, unknown>): void {
  const body = { id: `se_${Date.now().toString(36)}_${++seq}`, at: new Date().toISOString(), type, data };
  const sig = signDetached(body);
  setTimeout(async () => {
    for (const wait of [0, 1500]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try {
        const r = await fetch(url(), { method: "POST", headers: { "content-type": "application/json", "X-Merchant-Signature": sig }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) });
        if (r.ok || r.status < 500) return;
      } catch { /* retry once */ }
    }
  }, 0);
}

type Req = FastifyRequest & { userId?: number };
const json = (payload: unknown) => { try { return typeof payload === "string" ? JSON.parse(payload) : null; } catch { return null; } };

/** Website routes → one shop.* event each. Polling reads (profile, cart, address, cities, plain product lists) are skipped. */
function describe(req: Req, status: number, out: any): [string, Record<string, unknown>] | null {
  const path = (req.url.split("?")[0] ?? "").toLowerCase();
  const q = (req.query ?? {}) as Record<string, unknown>;
  const b = (req.body ?? {}) as Record<string, any>;
  const ok = status < 400;
  const base = { status, user: req.userId ?? null };
  if (req.method === "GET") {
    if (path === "/v1/products/v3" && (q.Name || q.name)) return ["shop.search", { ...base, query: String(q.Name ?? q.name), results: out?.productsCount ?? out?.products?.length ?? null }];
    if (path === "/v1/products/details") { const id = q.productId ?? q.productid ?? q.url; return ["shop.product_view", { ...base, product_id: id, name: nameOf(id) }]; }
    if (path === "/v1/orders/get-order") return ["shop.order_view", { ...base, order_id: q.orderId ?? q.orderid }];
    return null;
  }
  if (path === "/v1/cart") return ["shop.cart_update", { ...base, product_id: b.productId, name: nameOf(b.productId), quantity: b.quantity, action: b.quantity === 0 ? "removed" : "set", ok }];
  if (path === "/v1/users/generate-and-send-otp") return ["shop.otp_requested", { ...base, phone: mask(b.address ?? b.phone), purpose: b.purpose ?? "login", ok }];
  if (path === "/v1/account/login") return ["shop.login", { ...base, phone: mask(b.username ?? b.phone), ok }];
  if (path === "/v1/orders/checkout") return ["shop.checkout", { ...base, order_no: out?.orderNo ?? out?.data?.orderNo ?? null, order_id: out?.orderId ?? out?.data?.orderId ?? null, total: out?.amount ?? out?.total ?? null, ok }];
  if (path === "/v1/payments/start") return ["shop.payment_start", { ...base, order_id: b.orderId ?? null, method: b.paymentMethod ?? b.method ?? "card", provider: "Flitt hosted page", ok }];
  if (path.startsWith("/v1/orders/cancel-post")) return ["shop.order_cancel", { ...base, order_id: q.orderId ?? q.orderid, ok }];
  if (path === "/v1/orders/return-order") return ["shop.order_return", { ...base, order_id: b.orderId ?? null, ok }];
  if (path.startsWith("/v1/promocodes/set")) return ["shop.promo_code", { ...base, code: q.code, ok }];
  if (path === "/v1/address") return ["shop.address_saved", { ...base, ok }];
  return null;
}

let lastView = 0;
export function registerShopFeed(app: FastifyInstance): void {
  app.addHook("onSend", async (req: Req, reply: FastifyReply, payload: unknown) => {
    try {
      if (!/^\/v1\//i.test(req.url)) return payload;
      // only the website itself: its pages send a same-origin Referer of /shop. The assistant widget's own reads (product
      // pictures for its cards, served with no-referrer from the control plane's origin) are not shopper activity.
      const ref = String(req.headers.referer ?? ""), origin = req.headers.origin;
      if (!/\/shop(\b|[/?#]|$)/.test(ref) || (origin && !ref.startsWith(origin))) return payload;
      const d = describe(req, reply.statusCode, req.method === "GET" || reply.statusCode < 400 ? json(payload) : null);
      if (d?.[0] === "shop.product_view") {   // a product page also loads its colour variants: one view per page, not per variant
        if (Date.now() - lastView < 3000) return payload;
        lastView = Date.now();
      }
      if (d) shopEvent(d[0], { who: "shopper (website)", ...d[1] });
    } catch { /* never break the response */ }
    return payload;
  });
}

/** Payment results reached by the website's Flitt flow (callback or status read), reported from lib/payments.ts. */
export function shopPaymentResult(orderNo: unknown, result: string, extra: Record<string, unknown> = {}): void {
  shopEvent("shop.payment_result", { who: "shopper (website)", order_no: orderNo, result, ...extra });
}

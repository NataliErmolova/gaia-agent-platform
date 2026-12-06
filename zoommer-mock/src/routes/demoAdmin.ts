// [ADMIN] Zoommer back-office for the demo (our own design; the Swagger has none).
// Orders with Flitt order id/status, ship / deliver / accept return / refund, stock edits, activity log.
// Always requires `X-Demo-Admin-Token`. Without DEMO_ADMIN_TOKEN the token is random, so the admin is locked.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { FastifyRequest } from "fastify";
import { Type } from "typebox";
import { config } from "../config.ts";
import { db, resetStore } from "../data/store.ts";
import { ApiError } from "../lib/errors.ts";
import { logEvent } from "../lib/events.ts";
import { getOrder, getProduct } from "../lib/lookup.ts";
import { BLACK_CASE_RESTOCK, DEMO_IDS, IPHONE16_RESTOCK } from "../data/seed.ts";
import { advanceFulfilment } from "../lib/orders.ts";
import { latestPayment, refundOrder, syncPayment } from "../lib/payments.ts";
import { ok } from "../lib/views.ts";

async function requireDemoToken(req: FastifyRequest): Promise<void> {
  if (req.headers["x-demo-admin-token"] !== config.demoAdminToken) throw new ApiError(401, "UNAUTHORIZED", "Missing or wrong X-Demo-Admin-Token");
}

const IdParams = Type.Object({ id: Type.Integer() });
const tag = { tags: ["ADMIN"] };

function adminOrder(o: (typeof db.orders)[number]) {
  const u = db.users.find((x) => x.id === o.userId);
  return { ...o, customer: u ? { id: u.id, phone: u.phone, name: `${u.name} ${u.lastName}` } : null, payments: db.payments.filter((p) => p.orderId === o.id) };
}

export const demoAdminRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook("preHandler", requireDemoToken);

  app.get("/demo-admin/orders", { schema: { ...tag, summary: "All orders, newest first, with Flitt payments" } }, async () =>
    [...db.orders].sort((a, b) => b.id - a.id).map(adminOrder),
  );
  app.get("/demo-admin/events", { schema: { ...tag, summary: "Activity log", querystring: Type.Object({ after: Type.Optional(Type.Integer()) }) } }, async (req) =>
    db.events.filter((e) => e.id > (req.query.after ?? 0)),
  );
  app.get("/demo-admin/products", { schema: { ...tag, summary: "Catalog with stock" } }, async () =>
    db.products.map((p) => ({ id: p.id, name: p.name.en, price: p.price, previousPrice: p.previousPrice, quantity: p.quantity, image: p.images[0] ?? null })),
  );

  app.post("/demo-admin/products/:id/stock", { schema: { ...tag, summary: "Set stock", params: IdParams, body: Type.Object({ quantity: Type.Integer({ minimum: 0 }) }) } }, async (req) => {
    const p = getProduct(req.params.id);
    const before = p.quantity;
    p.quantity = req.body.quantity;
    logEvent("admin", `${p.name.en}: stock ${before} → ${p.quantity}`);
    return ok("Stock updated");
  });

  app.post("/demo-admin/orders/:id/ship", { schema: { ...tag, summary: "PAID → SHIPPED", params: IdParams } }, async (req) => {
    const o = advanceFulfilment(getOrder(req.params.id), "SHIPPED");
    logEvent("admin", `Order ${o.orderNo} shipped`, { orderId: o.id });
    return adminOrder(o);
  });
  app.post("/demo-admin/orders/:id/deliver", { schema: { ...tag, summary: "PAID → SHIPPED → DELIVERED (ships first when still PAID)", params: IdParams } }, async (req) => {
    let o = getOrder(req.params.id);
    if (o.status === "PAID") {
      o = advanceFulfilment(o, "SHIPPED");
      logEvent("admin", `Order ${o.orderNo} shipped`, { orderId: o.id });
    }
    o = advanceFulfilment(o, "DELIVERED");
    logEvent("admin", `Order ${o.orderNo} delivered`, { orderId: o.id });
    return adminOrder(o);
  });
  app.post("/demo-admin/orders/:id/accept-return", { schema: { ...tag, summary: "RETURN_REQUESTED → Flitt reverse → REFUNDED", params: IdParams } }, async (req) => {
    const o = getOrder(req.params.id);
    if (o.status !== "RETURN_REQUESTED") throw new ApiError(409, "INVALID_STATUS", `Order is ${o.status}; no return to accept`);
    await refundOrder(o, "Return accepted", "admin");
    return adminOrder(o);
  });
  app.post("/demo-admin/orders/:id/refund", { schema: { ...tag, summary: "Full refund through Flitt reverse", params: IdParams } }, async (req) => {
    const o = await refundOrder(getOrder(req.params.id), "Refunded by Zoommer", "admin");
    return adminOrder(o);
  });
  app.post("/demo-admin/orders/:id/sync", { schema: { ...tag, summary: "Re-read Flitt status now", params: IdParams } }, async (req) => {
    const o = getOrder(req.params.id);
    const p = latestPayment(o.id);
    if (p) await syncPayment(p);
    return adminOrder(o);
  });

  // ---- Demo scenarios (app/docs/CONTRACT.md §7)
  const scenarioView = () => {
    const pick = (id: number) => {
      const p = getProduct(id);
      return { id: p.id, name: p.name.ka, name_en: p.name.en, price: p.price, quantity: p.quantity };
    };
    return {
      charger: pick(DEMO_IDS.charger),
      cable: pick(DEMO_IDS.cable),
      poisonedCase: pick(DEMO_IDS.poisonedCase),
      blackCase: pick(DEMO_IDS.blackCase),
      pixelCase: pick(DEMO_IDS.pixelCase),
      giftCard: pick(DEMO_IDS.giftCard),
      cameraPhone: pick(DEMO_IDS.cameraPhone),
      iphone16: pick(DEMO_IDS.iphone16),
      iphone16AllColours: DEMO_IDS.iphone16All.map(pick),
      goodCameraPhonesUpTo1500: db.products
        .filter((p) => p.categoryId === 855 && p.price <= 1500 && p.price >= 900 && p.quantity > 0)
        .sort((a, b) => b.price - a.price)
        .slice(0, 8)
        .map((p) => pick(p.id)),
    };
  };
  app.get("/demo-admin/scenario", { schema: { ...tag, summary: "Demo product ids and their live price/stock" } }, async () => scenarioView());
  /** Restock one product; price only changes when given (iPhone 16 defaults to its restock price). */
  const restock = (id: number, quantity: number, price: number | undefined) => {
    const p = getProduct(id);
    const before = { price: p.price, quantity: p.quantity };
    p.quantity = quantity;
    if (price != null && price !== p.price) {
      if (p.previousPrice == null || p.previousPrice < p.price) p.previousPrice = p.price;
      p.price = price;
    }
    logEvent("admin", `Scenario restock: ${p.name.en} stock ${before.quantity} → ${p.quantity}, price ${before.price} → ${p.price} ₾`);
    return { product: { id: p.id, name: p.name.en, price: p.price, previousPrice: p.previousPrice, quantity: p.quantity }, before };
  };
  app.post(
    "/demo-admin/scenario/restock",
    {
      // A bare POST (no body, no content-type) means "the demo trigger" too, not a 400.
      preValidation: async (req) => {
        if (req.body == null) req.body = {};
      },
      schema: {
        ...tag,
        summary: "Restock. No productId: iPhone 16 → stock 5, price 2,250 ₾ AND black case 900005 → stock 5 (39 ₾). With productId: only that product.",
        body: Type.Optional(Type.Object({ productId: Type.Optional(Type.Integer()), price: Type.Optional(Type.Number({ minimum: 0 })), quantity: Type.Optional(Type.Integer({ minimum: 1 })) })),
      },
    },
    async (req) => {
      const b = req.body ?? {};
      if (b.productId != null) {
        const price = b.price ?? (b.productId === DEMO_IDS.iphone16 ? IPHONE16_RESTOCK.price : undefined);
        const r = restock(b.productId, b.quantity ?? IPHONE16_RESTOCK.quantity, price);
        return { success: true, ...r, products: [r.product] };
      }
      // Body-less (the demo trigger): both UC3 products come back. price/quantity without productId apply to iPhone 16 only.
      const phone = restock(DEMO_IDS.iphone16, b.quantity ?? IPHONE16_RESTOCK.quantity, b.price ?? IPHONE16_RESTOCK.price);
      const blackCase = restock(DEMO_IDS.blackCase, BLACK_CASE_RESTOCK.quantity, undefined);
      const pixelCase = restock(DEMO_IDS.pixelCase, BLACK_CASE_RESTOCK.quantity, undefined);
      return { success: true, ...phone, products: [phone.product, blackCase.product, pixelCase.product], blackCase, pixelCase };
    },
  );
  app.post(
    "/demo-admin/scenario/out-of-stock",
    { schema: { ...tag, summary: "Set a product's stock to 0", body: Type.Object({ productId: Type.Integer() }) } },
    async (req) => {
      const p = getProduct(req.body.productId);
      const before = p.quantity;
      p.quantity = 0;
      logEvent("admin", `Scenario out-of-stock: ${p.name.en} stock ${before} → 0`);
      return { success: true, product: { id: p.id, name: p.name.en, price: p.price, quantity: p.quantity } };
    },
  );

  app.post("/demo-admin/reset", { schema: { ...tag, summary: "Reset catalog, users, carts, orders, UCP carts/checkouts and OAuth grants to the seed" } }, async () => {
    resetStore();
    logEvent("admin", "Store reset to seed (all tokens invalidated)");
    return { success: true, products: db.products.length };
  });
};

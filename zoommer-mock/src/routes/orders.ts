// [ZOOMMER] Orders: checkout, list, get, cancel, check-cart, return-order (paths/params from zoommer-swagger.json).

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { FastifyRequest } from "fastify";
import { Type } from "typebox";
import { db } from "../data/store.ts";
import { ApiError } from "../lib/errors.ts";
import { logEvent } from "../lib/events.ts";
import { findProduct, getOrderForUser } from "../lib/lookup.ts";
import { cancelUnpaid, checkout, requestReturn } from "../lib/orders.ts";
import { refundOrder } from "../lib/payments.ts";
import { baseUrlOf, langOf } from "../lib/request.ts";
import { full } from "../lib/shape.ts";
import { ok, orderView, productDashboardView } from "../lib/views.ts";
import { authedUser, requireAuth } from "../middleware/auth.ts";
import { OrderRequestModel } from "../schemas/zoommer.ts";
import { LangQuery } from "./catalog.ts";

const secured = { security: [{ bearerAuth: [] }], tags: ["Orders"] };
const OrderQuery = Type.Object({ orderId: Type.Integer(), lang: LangQuery });

export const orderRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook("preHandler", requireAuth);

  app.post(
    "/v1/Orders/checkout",
    {
      schema: {
        ...secured,
        summary: "Create an order from the cart (PENDING_PAYMENT); then POST /v1/Payments/start",
        querystring: Type.Object({ lang: LangQuery }),
        body: Type.Optional(OrderRequestModel),
      },
    },
    async (req) => {
      const b = req.body ?? {};
      const order = checkout(authedUser(req).id, b);
      logEvent("order", `Order ${order.orderNo} created: ${order.lines.map((l) => `${l.quantity}× ${l.name.en}`).join(", ")} — ${order.total} ₾ (${order.deliveryType})`, { userId: order.userId, orderId: order.id });
      return full("OrderCreateResponseModel", {
        ...ok("Order created"),
        orderId: order.id,
        amount: order.total,
        needsRedirection: true,
        payRedirectUrl: null,
        apiPayRedirectUrl: null,
        paymentId: null,
        preOrderHoldExpired: false,
        order: orderView(order, langOf(req), baseUrlOf(req)),
      });
    },
  );

  app.post(
    "/v1/Orders/check-cart",
    {
      schema: {
        ...secured,
        summary: "Which cart items are fully / partly / not available",
        body: Type.Object({
          latitude: Type.Optional(Type.Number()),
          longitude: Type.Optional(Type.Number()),
          cartItems: Type.Optional(Type.Array(Type.Object({ barCode: Type.String(), quantity: Type.Integer() }))),
        }),
      },
    },
    async (req) => {
      const lang = langOf(req);
      const base = baseUrlOf(req);
      const completelyAvailable: unknown[] = [];
      const partlyAvailable: unknown[] = [];
      const notAvailable: unknown[] = [];
      for (const item of req.body.cartItems ?? []) {
        const p = findProduct(item.barCode);
        if (!p || p.quantity <= 0) notAvailable.push(p ? productDashboardView(p, lang, base, item.quantity) : { barCode: item.barCode });
        else if (p.quantity < item.quantity) partlyAvailable.push(productDashboardView(p, lang, base, item.quantity));
        else completelyAvailable.push(productDashboardView(p, lang, base, item.quantity));
      }
      return full("CheckCartProductsResponseModel", { ...ok(), completelyAvailable, partlyAvailable, notAvailable });
    },
  );

  app.get(
    "/v1/Orders",
    {
      schema: {
        ...secured,
        summary: "List the user's orders (newest first)",
        querystring: Type.Object({ Page: Type.Optional(Type.Integer({ minimum: 1 })), Limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })), lang: LangQuery }),
      },
    },
    async (req) => {
      const userId = authedUser(req).id;
      const mine = db.orders.filter((o) => o.userId === userId).sort((a, b) => b.id - a.id);
      const page = req.query.Page ?? 1;
      const limit = req.query.Limit ?? 20;
      const slice = mine.slice((page - 1) * limit, page * limit);
      return full("OrdersListResponseModel", { ...ok(), orders: slice.map((o) => orderView(o, langOf(req), baseUrlOf(req))), ordersCount: mine.length });
    },
  );

  app.get(
    "/v1/Orders/get-order",
    { schema: { ...secured, summary: "One order with status and payment", querystring: OrderQuery } },
    async (req) => orderView(getOrderForUser(req.query.orderId, authedUser(req).id), langOf(req), baseUrlOf(req)),
  );

  // Cancel: unpaid → CANCELLED; paid but not shipped → full Flitt reverse → REFUNDED.
  const cancel = async (req: FastifyRequest<{ Querystring: { orderId: number } }>) => {
    const o = getOrderForUser(req.query.orderId, authedUser(req).id);
    if (o.status === "PAID") await refundOrder(o, "Cancelled by customer", "customer");
    else cancelUnpaid(o);
    logEvent("order", `Order ${o.orderNo} cancelled by customer → ${o.status}`, { userId: o.userId, orderId: o.id });
    return orderView(o, langOf(req), baseUrlOf(req));
  };
  const cancelSchema = { ...secured, summary: "Cancel an order (paid orders are reversed at Flitt)", querystring: OrderQuery };
  app.put("/v1/Orders/cancel", { schema: cancelSchema }, cancel);
  app.post("/v1/Orders/cancel-post", { schema: { ...cancelSchema, summary: "Cancel an order (POST alias)" } }, cancel);

  app.get(
    "/v1/Orders/return-order",
    { schema: { ...secured, summary: "Return form data for an order", querystring: Type.Object({ orderId: Type.Integer() }) } },
    async (req) => {
      const user = authedUser(req);
      const o = getOrderForUser(req.query.orderId, user.id);
      const can = ["PAID", "SHIPPED", "DELIVERED"].includes(o.status);
      return full("OrderReturnInfoResponseModel", {
        ...ok(),
        recipientName: [o.recipient.firstName, o.recipient.lastName].filter(Boolean).join(" ") || o.recipient.companyName,
        userName: `${user.name} ${user.lastName}`.trim(),
        createDate: o.createdAt,
        finishedDate: o.history.find((h) => h.status === "DELIVERED")?.at ?? null,
        address: o.address?.address ?? null,
        formRequestDate: o.returnRequestedAt,
        orderedProducts: o.lines.map((l) =>
          full("OrderedProductsInfoModel", { productId: l.productId, productName: l.name[langOf(req)], productPrice: l.unitPrice, imageUrl: l.imageUrl, orderDetailId: l.id, canReturnProduct: can }),
        ),
      });
    },
  );

  app.post(
    "/v1/Orders/return-order",
    {
      schema: {
        ...secured,
        summary: "Request a return (whole order); Zoommer accepts it in admin, which reverses the payment at Flitt",
        body: Type.Object({
          orderId: Type.Integer(),
          products: Type.Optional(Type.Array(Type.Object({ orderDetailId: Type.Optional(Type.Integer()), productId: Type.Optional(Type.Integer()), quantity: Type.Optional(Type.Integer()) }))),
        }),
      },
    },
    async (req) => {
      const o = getOrderForUser(req.body.orderId, authedUser(req).id);
      const lines = req.body.products ?? [];
      // Assumption: only whole-order returns (Flitt full reverse). A partial list is refused, not silently widened.
      if (lines.length && (lines.length !== o.lines.length || lines.some((x) => { const l = o.lines.find((y) => y.id === x.orderDetailId || y.productId === x.productId); return !l || (x.quantity != null && x.quantity !== l.quantity); }))) {
        throw new ApiError(422, "PARTIAL_RETURN_UNSUPPORTED", "Only whole-order returns are supported");
      }
      requestReturn(o);
      logEvent("order", `Order ${o.orderNo}: return requested by customer`, { userId: o.userId, orderId: o.id });
      return ok("Return requested");
    },
  );
};

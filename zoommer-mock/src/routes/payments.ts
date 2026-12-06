// [ZOOMMER] Payments: /v1/Payments/start → Flitt hosted page; bank returns to /v1/Payments/result/{paymentId}/{success}.
// The {success} flag and anything Flitt posts to the browser are ignored for the outcome: we re-read Flitt status.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { FastifyReply, FastifyRequest } from "fastify";
import { Type } from "typebox";
import { db } from "../data/store.ts";
import { ApiError } from "../lib/errors.ts";
import { logEvent } from "../lib/events.ts";
import { verify } from "../lib/flitt.ts";
import { getOrderForUser } from "../lib/lookup.ts";
import { paymentById, startPayment, syncPayment } from "../lib/payments.ts";
import { baseUrlOf } from "../lib/request.ts";
import { full } from "../lib/shape.ts";
import { ok } from "../lib/views.ts";
import { authedUser, requireAuth } from "../middleware/auth.ts";

const PaymentParams = Type.Object({ paymentId: Type.Integer() });

export const paymentRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.post(
    "/v1/Payments/start",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Payments"],
        security: [{ bearerAuth: [] }],
        summary: "Start paying an order: returns payRedirectUrl (the Flitt payment page)",
        body: Type.Object({
          orderId: Type.Integer(),
          amountOverride: Type.Optional(Type.Any()),
          token: Type.Optional(Type.Any()),
          reviewId: Type.Optional(Type.Any()),
          customerIp: Type.Optional(Type.Any()),
          cardId: Type.Optional(Type.Any()),
          saveCard: Type.Optional(Type.Any()),
          tipAmount: Type.Optional(Type.Any()),
          merchantId: Type.Optional(Type.Any()),
          merchantDiscount: Type.Optional(Type.Any()),
        }),
      },
    },
    async (req) => {
      const o = getOrderForUser(req.body.orderId, authedUser(req).id);
      if (req.body.amountOverride != null) throw new ApiError(400, "AMOUNT_OVERRIDE_REFUSED", "amountOverride is not accepted; the order total is charged");
      const p = await startPayment(o, baseUrlOf(req));
      return full("StartPaymentResponse", { ...ok(), payRedirectUrl: p.checkoutUrl, paymentId: p.id, token: null, amount: p.amountTetri / 100, flittOrderId: p.flittOrderId });
    },
  );

  // Browser lands here from Flitt (Flitt POSTs a form to response_url; GET also works, as in the Swagger).
  const result = async (req: FastifyRequest<{ Params: { paymentId: number } }>, reply: FastifyReply) => {
    const p = paymentById(req.params.paymentId);
    if (!p) throw new ApiError(404, "NOT_FOUND", "Payment not found");
    try {
      await syncPayment(p);
    } catch (e) {
      logEvent("payment", `Flitt status read failed for ${p.flittOrderId}: ${(e as Error).message}`, { ok: false, orderId: p.orderId });
    }
    const o = db.orders.find((x) => x.id === p.orderId);
    const outcome = o?.status === "PAID" ? "success" : o?.status === "PAYMENT_FAILED" ? "failed" : "pending";
    return reply.redirect(`/shop#/order/${p.orderId}?payment=${outcome}`, 303);
  };
  const resultSchema = { tags: ["Payments"], summary: "Bank return URL: re-reads Flitt status, updates the order, redirects to the order page", params: PaymentParams };
  app.get("/v1/Payments/result/:paymentId/:success", { schema: { ...resultSchema, params: Type.Object({ paymentId: Type.Integer(), success: Type.Boolean() }) } }, result);
  app.post("/v1/Payments/result/:paymentId/:success", { schema: { ...resultSchema, hide: true, params: Type.Object({ paymentId: Type.Integer(), success: Type.Boolean() }) } }, result);
  app.get("/v1/Payments/tbcresult/:paymentId", { schema: resultSchema }, result);

  // Flitt server_callback_url (only reachable when PUBLIC_BASE_URL is public). Signature checked, then status re-read anyway.
  app.post("/v1/Payments/callback", { schema: { hide: true } }, async (req) => {
    const body = (req.body ?? {}) as Record<string, string>;
    const p = db.payments.find((x) => x.flittOrderId === body.order_id);
    if (!p || !verify(body)) {
      logEvent("payment", `Flitt callback rejected (${p ? "bad signature" : "unknown order"} ${body.order_id ?? ""})`, { ok: false });
      throw new ApiError(400, "BAD_CALLBACK", "Unknown order or bad signature");
    }
    await syncPayment(p);
    return ok();
  });
};

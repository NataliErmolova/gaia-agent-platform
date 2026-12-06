// [EXTENSION] POST /ext/agent-payments/settlement and /ext/agent-payments/refund (contract §5).
// Gap: Zoommer's own /v1/Payments/start needs a shopper on Flitt's page, so a payment the control plane
// already holds (Flitt preauth / Solana escrow) has no way into Zoommer. These endpoints are that way in:
// signed by the control plane, money re-verified by Zoommer itself, stock taken atomically.

import type { FastifyPluginAsync } from "fastify";
import { db, onReset } from "../data/store.ts";
import { logEvent } from "../lib/events.ts";
import { markPaidByAgent, markRefunded, SETTLED } from "../lib/orders.ts";
import type { Order } from "../types.ts";
import { buildUcpOrder, orderPermalink } from "../ucp/order.ts";
import { appendAdjustment, tetri, ucp } from "../ucp/state.ts";
import { ExtError, money, sendExtError, str, verifyCpSignature } from "./common.ts";
import { verifyFlittPayment, verifyFlittRefund, verifySolanaPayment, verifySolanaRefund, type Verified } from "./verify.ts";
import { sendOrderWebhook } from "./webhooks.ts";
import { markUsed, usedBy as ledgerUsedBy } from "./ledger.ts";

/**
 * PSP references (Flitt order ids, Solana signatures) already used to pay an order.
 * Kept for the whole process lifetime, also across /demo-admin/reset: devnet txs and Flitt orders are
 * permanent, so a reset must not make an old payment spendable again. A restart forgets it (gap: durable ledger).
 */
const inFlight = new Map<string, Promise<unknown>>();
/** Zoommer website payments are `gaia-zm-<orderId>-<paymentId>-<time>` (src/lib/payments.ts); checked by name too, since db.payments resets. */
const WEBSITE_FLITT = /^gaia-zm-\d+-\d+-[0-9a-z]+$/;
const HANDLER_RAIL: Record<string, "flitt" | "solana"> = { flitt_card: "flitt", solana_tgel: "solana" };

/** (order_id|kind|psp_reference) → stored refund/dispute response; cleared with the orders on reset. */
const refundRecords = new Map<string, unknown>();
onReset(() => refundRecords.clear());

function rail(body: Record<string, unknown>): "flitt" | "solana" {
  const r = body.rail;
  if (r !== "flitt" && r !== "solana") throw new ExtError(400, "VALIDATION_ERROR", 'rail must be "flitt" or "solana"');
  return r;
}

function findOrder(id: string | number): Order | undefined {
  return db.orders.find((o) => String(o.id) === String(id));
}

export const settlementRoutes: FastifyPluginAsync = async (app) => {
  app.post("/ext/agent-payments/settlement", { schema: { tags: ["EXTENSION"], summary: "[EXT] Control plane settled an agent payment; Zoommer verifies it and marks the order PAID" } }, async (req, reply) => {
    try {
      await verifyCpSignature(req);
      const body = req.body as Record<string, unknown>;
      const checkoutId = str(body, "checkout_id");
      const r = rail(body);
      const pspRef = str(body, "psp_reference");
      const amt = money(body);
      const transactionId = typeof body.transaction_id === "string" ? body.transaction_id : null;

      const co = ucp.checkouts.get(checkoutId);
      if (!co) throw new ExtError(404, "CHECKOUT_NOT_FOUND", `Checkout ${checkoutId} not found`);
      // A retry of a settlement still being verified waits for it instead of failing (C maps 409 to a refund).
      while (inFlight.has(pspRef)) await inFlight.get(pspRef)!.catch(() => undefined);
      const prior = ucp.settlements.get(checkoutId);
      if (prior) {
        if (prior.pspReference === pspRef && prior.rail === r) return prior.response;
        throw new ExtError(409, "ALREADY_SETTLED", `Checkout ${checkoutId} was already settled with ${prior.rail} ${prior.pspReference}`, { order_id: String(prior.orderId) });
      }
      if (co.status !== "complete_in_progress" || co.zoommerOrderId == null) {
        throw new ExtError(409, "CHECKOUT_NOT_IN_PROGRESS", `Checkout is ${co.status}; settle only after complete_checkout`, { checkout_status: co.status });
      }
      const order = findOrder(co.zoommerOrderId);
      if (!order) throw new ExtError(409, "ORDER_NOT_FOUND", `Zoommer order ${co.zoommerOrderId} not found`);
      const expected = tetri(order.total);
      if (amt.currency !== "GEL" || amt.amount !== expected) {
        throw new ExtError(422, "AMOUNT_MISMATCH", `amount ${amt.amount} ${amt.currency} != order total ${expected} GEL`, { expected: { amount: expected, currency: "GEL" } });
      }
      const handlerRail = HANDLER_RAIL[String(co.instrument?.handler_id ?? "")];
      if (handlerRail && handlerRail !== r) throw new ExtError(422, "RAIL_MISMATCH", `checkout was completed with handler ${String(co.instrument?.handler_id)}, settlement rail is ${r}`);
      const usedBy = ledgerUsedBy(pspRef);
      if (usedBy && usedBy !== checkoutId) throw new ExtError(409, "PSP_REFERENCE_REUSED", `${pspRef} already used (${usedBy})`);
      // A Flitt order of Zoommer's own website checkout is not an agent payment.
      if (r === "flitt" && (WEBSITE_FLITT.test(pspRef) || db.payments.some((p) => p.flittOrderId === pspRef))) throw new ExtError(409, "PSP_REFERENCE_REUSED", `${pspRef} is a Zoommer website payment`);

      let v: Verified;
      // Independent: Zoommer asks Flitt / the chain itself. Nothing from the body is trusted except the reference.
      const verifying = r === "flitt" ? verifyFlittPayment(pspRef, expected) : verifySolanaPayment(pspRef, expected);
      inFlight.set(pspRef, verifying);
      try {
        v = await verifying;
      } finally {
        inFlight.delete(pspRef);
      }

      // ---- synchronous from here: re-check, take stock, mark paid (atomic on Node's single thread) ----
      const again = ucp.settlements.get(checkoutId);
      if (again) {
        if (again.pspReference === pspRef) return again.response;
        markUsed(pspRef, `lost:${checkoutId}`); // verified but did not pay; the control plane releases it
        throw new ExtError(409, "ALREADY_SETTLED", `Checkout ${checkoutId} was already settled`, { order_id: String(again.orderId) });
      }
      if (co.status !== "complete_in_progress") {
        // Cancelled while the payment was being verified: never pay a cancelled order; the hold must be released.
        markUsed(pspRef, `canceled:${checkoutId}`);
        throw new ExtError(409, "CHECKOUT_NOT_IN_PROGRESS", `Checkout became ${co.status} during verification; not paid`, { checkout_status: co.status });
      }
      const usedNow = ledgerUsedBy(pspRef);
      if (usedNow && usedNow !== checkoutId) throw new ExtError(409, "PSP_REFERENCE_REUSED", `${pspRef} already paid checkout ${usedNow}`);
      try {
        markPaidByAgent(order, { rail: r, pspReference: pspRef, amountGel: expected / 100 });
      } catch (e) {
        const ex = e as { code?: string; extra?: Record<string, unknown> };
        if (ex.code === "OUT_OF_STOCK") {
          markUsed(pspRef, `oos:${checkoutId}`); // the control plane releases this hold; it must never pay anything later
          logEvent("settlement", `Order ${order.orderNo}: ${r} payment ${pspRef} verified but OUT OF STOCK — not paid (control plane must release the hold)`, { ok: false, orderId: order.id, userId: order.userId });
          throw new ExtError(409, "OUT_OF_STOCK", "Not enough stock; order not paid", { productId: ex.extra?.productId, available: ex.extra?.available, requested: ex.extra?.requested, order_id: String(order.id) });
        }
        markUsed(pspRef, `notpaid:${checkoutId}`); // verified, but this order can no longer be paid: never reuse the payment
        if (ex.code === "ORDER_NOT_PAYABLE") {
          if (order.status === "CANCELLED") {
            co.status = "canceled";
            co.updatedAt = new Date().toISOString();
          }
          throw new ExtError(409, "CHECKOUT_NOT_IN_PROGRESS", `Zoommer order is ${order.status}; not paid`, { checkout_status: co.status, order_status: order.status });
        }
        throw e;
      }
      const now = new Date().toISOString();
      co.status = "completed";
      co.completedAt = now;
      co.updatedAt = now;
      markUsed(pspRef, checkoutId);
      const response = { order_id: String(order.id), status: "PAID", permalink_url: orderPermalink(order.id) };
      ucp.settlements.set(checkoutId, { checkoutId, orderId: order.id, rail: r, pspReference: pspRef, amountTetri: expected, at: now, response });
      logEvent("settlement", `Order ${order.orderNo} PAID by agent — ${r} ${pspRef} verified independently (${expected / 100} ₾${transactionId ? `, cp tx ${transactionId}` : ""})`, { orderId: order.id, userId: order.userId });
      req.log.info({ checkoutId, orderId: order.id, rail: r, detail: v.detail }, "agent settlement verified");
      return response;
    } catch (e) {
      return sendExtError(reply, e);
    }
  });

  app.post("/ext/agent-payments/refund", { schema: { tags: ["EXTENSION"], summary: "[EXT] Control plane refunded / opened or resolved a dispute; Zoommer verifies and appends a UCP adjustment" } }, async (req, reply) => {
    try {
      await verifyCpSignature(req);
      const body = req.body as Record<string, unknown>;
      const orderId = str(body, "order_id");
      const r = rail(body);
      const pspRef = str(body, "psp_reference");
      const amt = money(body);
      const kind = body.kind;
      if (kind !== "refund" && kind !== "dispute_opened" && kind !== "dispute_resolved") {
        throw new ExtError(400, "VALIDATION_ERROR", 'kind must be "refund", "dispute_opened" or "dispute_resolved"');
      }
      const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : kind;
      const key = `${orderId}|${kind}|${pspRef}`;
      const stored = refundRecords.get(key);
      if (stored) return stored;

      const order = findOrder(orderId);
      if (!order) throw new ExtError(404, "ORDER_NOT_FOUND", `Order ${orderId} not found`);
      if (!ucp.checkoutByOrder.has(order.id) || !order.payment.provider.startsWith("agent-")) {
        throw new ExtError(409, "NOT_AN_AGENT_ORDER", `Order ${orderId} was not paid through agent settlement`);
      }
      if (amt.currency !== "GEL") throw new ExtError(422, "AMOUNT_MISMATCH", "currency must be GEL");
      const paid = tetri(order.payment.paidAmountGel ?? order.total);
      if (amt.amount > paid) throw new ExtError(422, "AMOUNT_MISMATCH", `amount ${amt.amount} exceeds paid ${paid}`);

      if (kind === "refund") {
        if (order.status === "REFUNDED") throw new ExtError(409, "ALREADY_REFUNDED", `Order ${orderId} is already refunded`);
        if (!SETTLED.includes(order.status)) throw new ExtError(409, "NOT_REFUNDABLE", `Order is ${order.status}`);
        if (amt.amount !== paid) throw new ExtError(422, "PARTIAL_REFUND_UNSUPPORTED", `Only full refunds (${paid}) are supported`);
        const paidRail = order.payment.provider === "agent-flitt" ? "flitt" : order.payment.provider === "agent-solana" ? "solana" : null;
        if (paidRail && paidRail !== r) throw new ExtError(422, "RAIL_MISMATCH", `order was paid on ${paidRail}, refund claims ${r}`);
        // Independent check of the money movement.
        const detail =
          r === "flitt"
            ? (() => {
                if (pspRef !== order.payment.agentPspReference) throw new ExtError(422, "PAYMENT_NOT_VERIFIED", "psp_reference is not the Flitt order that paid this order");
                return verifyFlittRefund(pspRef, amt.amount);
              })()
            : verifySolanaRefund(pspRef, amt.amount);
        const refundTag = `refund:${order.id}@${order.createdAt}`; // order ids restart after a reset; createdAt does not repeat
        const refundRefOk = () => {
          if (r !== "solana") return;
          const used = ledgerUsedBy(pspRef);
          if (used && used !== refundTag) throw new ExtError(409, "PSP_REFERENCE_REUSED", `${pspRef} already used (${used})`);
        };
        refundRefOk();
        const d = await detail;
        if (refundRecords.has(key)) return refundRecords.get(key);
        refundRefOk(); // again after the await: a concurrent refund may have claimed this transaction meanwhile
        if (r === "solana") markUsed(pspRef, refundTag);
        if (!SETTLED.includes(order.status as (typeof SETTLED)[number])) throw new ExtError(409, "ALREADY_REFUNDED", `Order ${orderId} is ${order.status}`);
        appendAdjustment(order.id, { type: "refund", status: "completed", description: reason, totals: [{ type: "total", amount: -amt.amount }], "ge.zoommer.psp_reference": pspRef });
        markRefunded(order, amt.amount / 100, reason, "agent-refund"); // status listener sends the order webhook
        logEvent("refund", `Order ${order.orderNo} REFUNDED by control plane — ${r} ${pspRef} verified (${JSON.stringify(d)})`, { orderId: order.id, userId: order.userId });
      } else {
        // Disputes live at the card scheme / bank; the Flitt sandbox exposes no dispute API to check (gap).
        appendAdjustment(order.id, {
          type: "dispute",
          status: kind === "dispute_opened" ? "pending" : "completed",
          description: reason,
          totals: [{ type: "total", amount: -amt.amount }],
          "ge.zoommer.psp_reference": pspRef,
        });
        logEvent("dispute", `Order ${order.orderNo}: dispute ${kind === "dispute_opened" ? "opened" : "resolved"} (${reason})`, { orderId: order.id, userId: order.userId });
        sendOrderWebhook(order.id, `${kind}_${(ucp.adjustments.get(order.id) ?? []).length}`);
      }
      const response = buildUcpOrder(order);
      refundRecords.set(key, response);
      return response;
    } catch (e) {
      return sendExtError(reply, e);
    }
  });
};

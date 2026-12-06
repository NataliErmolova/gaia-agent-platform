// Zoommer's card payments, with Flitt as the gateway (what /v1/Payments/start and /v1/Payments/result do).
// Rule: the browser redirect is never trusted. Every outcome comes from re-reading status/order_id at Flitt.

import { shopPaymentResult } from "./shopFeed.ts";
import { db, nextId } from "../data/store.ts";
import type { Order, Payment } from "../types.ts";
import { ApiError } from "./errors.ts";
import { logEvent } from "./events.ts";
import * as flitt from "./flitt.ts";
import { markFailed, markPaid, markRefunded, SETTLED } from "./orders.ts";

const now = () => new Date().toISOString();
const tetri = (gel: number) => Math.round(gel * 100);

export const paymentById = (id: number) => db.payments.find((p) => p.id === id);
export const latestPayment = (orderId: number) => [...db.payments].reverse().find((p) => p.orderId === orderId);

const starting = new Set<number>();

export async function startPayment(o: Order, baseUrl: string): Promise<Payment> {
  // One checkout per order at a time: two parallel starts would open two Flitt pages.
  if (starting.has(o.id)) throw new ApiError(409, "PAYMENT_STARTING", "Payment is already being started for this order");
  starting.add(o.id);
  try {
    return await startPaymentLocked(o, baseUrl);
  } finally {
    starting.delete(o.id);
  }
}

async function startPaymentLocked(o: Order, baseUrl: string): Promise<Payment> {
  if (o.status !== "PENDING_PAYMENT" && o.status !== "PAYMENT_FAILED") {
    throw new ApiError(409, "INVALID_STATUS", `Order is ${o.status}; nothing to pay`, { orderId: o.id, status: o.status });
  }
  // Reuse an open checkout for the same order instead of opening a second one (double click, back button).
  const open = latestPayment(o.id);
  if (open && o.status === "PENDING_PAYMENT" && open.checkoutUrl && ["created", "processing"].includes(open.flittStatus) && !open.responseCode) {
    return open;
  }
  const id = nextId("paymentId");
  const p: Payment = {
    id,
    orderId: o.id,
    // Time suffix: ids restart after a reset, and Flitt refuses duplicate order_ids on the shared test merchant.
    flittOrderId: `gaia-zm-${o.id}-${id}-${Date.now().toString(36)}`,
    flittPaymentId: null,
    amountTetri: tetri(o.total),
    checkoutUrl: null,
    flittStatus: "created",
    responseCode: null,
    responseDescription: null,
    maskedCard: null,
    reversalAmountTetri: null,
    createdAt: now(),
    updatedAt: now(),
  };
  const r = await flitt.checkoutUrl({
    order_id: p.flittOrderId,
    order_desc: `Zoommer order ${o.orderNo}`,
    amount: p.amountTetri,
    response_url: `${baseUrl}/v1/Payments/result/${id}/true`,
    server_callback_url: process.env.PUBLIC_BASE_URL ? `${process.env.PUBLIC_BASE_URL}/v1/Payments/callback` : undefined,
    lifetime: 1800,
  });
  if (r.response_status !== "success" || typeof r.checkout_url !== "string") {
    logEvent("payment", `Flitt checkout/url failed for order ${o.orderNo}: ${r.error_message ?? JSON.stringify(r)}`, { ok: false, orderId: o.id, userId: o.userId });
    throw new ApiError(502, "GATEWAY_ERROR", `Flitt: ${r.error_message ?? "checkout/url failed"}`, { flittErrorCode: r.error_code ?? null });
  }
  p.checkoutUrl = r.checkout_url;
  p.flittPaymentId = r.payment_id != null ? String(r.payment_id) : null;
  db.payments.push(p);
  o.payment.paymentId = p.id;
  o.payment.flittOrderId = p.flittOrderId;
  o.payment.flittStatus = "created";
  if (o.status === "PAYMENT_FAILED") {
    o.status = "PENDING_PAYMENT";
    o.history.push({ status: "PENDING_PAYMENT", at: now(), by: "customer", note: "Payment retried" });
  }
  logEvent("payment", `Order ${o.orderNo}: Flitt checkout ${p.flittOrderId} opened (${o.total} ₾)`, { orderId: o.id, userId: o.userId });
  return p;
}

/** Read the payment's real status from Flitt and apply it to the order. */
export async function syncPayment(p: Payment): Promise<Payment> {
  const r = await flitt.status(p.flittOrderId);
  const o = db.orders.find((x) => x.id === p.orderId);
  if (r.response_status !== "success") {
    // Flitt answers "Order not found" until the shopper opened the page; nothing to apply.
    p.updatedAt = now();
    return p;
  }
  if (!flitt.verify(r)) {
    logEvent("payment", `Flitt status for ${p.flittOrderId} has a bad signature; ignored`, { ok: false, orderId: p.orderId });
    return p;
  }
  const prev = p.flittStatus;
  p.flittStatus = String(r.order_status ?? p.flittStatus);
  p.responseCode = r.response_code ? String(r.response_code) : null;
  p.responseDescription = r.response_description ? String(r.response_description) : null;
  p.maskedCard = r.masked_card ? String(r.masked_card) : p.maskedCard;
  p.reversalAmountTetri = r.reversal_amount != null ? Number(r.reversal_amount) : p.reversalAmountTetri;
  p.updatedAt = now();
  if (!o) return p;
  if (o.payment.paymentId !== p.id) {
    // An older checkout of this order (e.g. before a retry) was paid after all.
    if (p.flittStatus !== "approved") return p;
    if (o.status === "PENDING_PAYMENT" || o.status === "PAYMENT_FAILED") {
      o.payment.paymentId = p.id; // adopt it: the money is real
      o.payment.flittOrderId = p.flittOrderId;
      if (o.status === "PAYMENT_FAILED") o.status = "PENDING_PAYMENT";
    } else {
      await reverseStray(p, `order ${o.orderNo} is ${o.status}, paid by another checkout`);
      return p;
    }
  }
  o.payment.flittStatus = p.flittStatus;
  o.payment.maskedCard = p.maskedCard;

  const amountOk = Number(r.amount) === p.amountTetri && r.currency === "GEL";
  if (p.flittStatus === "approved" && o.status === "CANCELLED") {
    // Shopper cancelled, then paid on the still-open Flitt tab: give the money back, keep it cancelled.
    await reverseStray(p, `order ${o.orderNo} was cancelled before payment`);
    return p;
  }
  if (p.flittStatus === "approved") {
    if (!amountOk) {
      logEvent("payment", `Order ${o.orderNo}: Flitt approved ${r.amount} ${r.currency}, expected ${p.amountTetri} GEL — NOT marked paid`, { ok: false, orderId: o.id });
      return p;
    }
    if (markPaid(o, p.amountTetri / 100)) {
      logEvent("payment", `Order ${o.orderNo} PAID — Flitt ${p.flittOrderId} approved, card ${p.maskedCard}`, { orderId: o.id, userId: o.userId });
      shopPaymentResult(o.orderNo, "paid", { order_id: o.id, amount: p.amountTetri, card: p.maskedCard, flitt_order_id: p.flittOrderId, verified_by: "Flitt status API (signature checked)" });
    }
  } else if (["declined", "expired"].includes(p.flittStatus) || (p.flittStatus === "processing" && p.responseCode && p.responseCode !== "0")) {
    // Sandbox: a declined card leaves order_status "processing" with a response_code (seen: 1097 "Decline, refer to card issuer").
    const reason = `${p.flittStatus}${p.responseCode ? ` ${p.responseCode}` : ""}${p.responseDescription ? `: ${p.responseDescription}` : ""}`;
    if (markFailed(o, reason)) {
      logEvent("payment", `Order ${o.orderNo} payment FAILED — Flitt ${reason}`, { ok: false, orderId: o.id, userId: o.userId });
      shopPaymentResult(o.orderNo, "failed", { order_id: o.id, amount: p.amountTetri, reason, flitt_order_id: p.flittOrderId });
    }
  } else if (prev !== p.flittStatus) {
    logEvent("payment", `Order ${o.orderNo}: Flitt status ${p.flittStatus}`, { orderId: o.id });
  }
  return p;
}

/** Money arrived on a checkout the order no longer wants: reverse it at Flitt. */
async function reverseStray(p: Payment, why: string): Promise<void> {
  const r = await flitt.reverse(p.flittOrderId, p.amountTetri);
  const ok = r.response_status === "success";
  if (ok) p.flittStatus = "reversed";
  logEvent("refund", `Flitt ${p.flittOrderId} approved but ${why} — ${ok ? "reversed automatically" : `REVERSE FAILED: ${r.error_message ?? ""}, refund by hand`}`, { ok, orderId: p.orderId });
}

/** Full refund through Flitt reverse, then re-read status; REFUNDED only once Flitt says reversed. */
export async function refundOrder(o: Order, reason: string, by: string): Promise<Order> {
  if (o.status === "REFUNDED") return o;
  if (!SETTLED.includes(o.status)) throw new ApiError(409, "INVALID_STATUS", `Order is ${o.status}; only paid orders can be refunded`, { orderId: o.id, status: o.status });
  const p = o.payment.paymentId != null ? paymentById(o.payment.paymentId) : undefined;
  if (!p) throw new ApiError(409, "NO_PAYMENT", "Order has no Flitt payment to reverse", { orderId: o.id });
  const r = await flitt.reverse(p.flittOrderId, p.amountTetri);
  if (r.response_status !== "success") {
    logEvent("refund", `Order ${o.orderNo}: Flitt reverse failed — ${r.error_message ?? JSON.stringify(r)}`, { ok: false, orderId: o.id });
    throw new ApiError(502, "GATEWAY_ERROR", `Flitt reverse: ${r.error_message ?? "failed"}`, { flittErrorCode: r.error_code ?? null });
  }
  await syncPayment(p);
  if (p.flittStatus !== "reversed") {
    logEvent("refund", `Order ${o.orderNo}: reverse accepted but Flitt status is ${p.flittStatus}; not marked refunded`, { ok: false, orderId: o.id });
    throw new ApiError(502, "GATEWAY_PENDING", `Flitt status after reverse is ${p.flittStatus}`);
  }
  markRefunded(o, (p.reversalAmountTetri ?? p.amountTetri) / 100, reason, by);
  logEvent("refund", `Order ${o.orderNo} REFUNDED ${(p.reversalAmountTetri ?? p.amountTetri) / 100} ₾ — Flitt ${p.flittOrderId} reversed (${reason})`, { orderId: o.id, userId: o.userId });
  return o;
}

/** Background: shoppers who close the Flitt tab never come back to /result; poll open payments. */
export function startPaymentPoller(intervalMs = 4_000): NodeJS.Timeout {
  return setInterval(() => {
    // Every checkout that might still be paid (Flitt lifetime 30 min), current or not, whatever the order status.
    const open = db.payments.filter((p) => ["created", "processing"].includes(p.flittStatus) && Date.now() - Date.parse(p.createdAt) < 40 * 60_000);
    for (const p of open) syncPayment(p).catch(() => {});
  }, intervalMs).unref();
}

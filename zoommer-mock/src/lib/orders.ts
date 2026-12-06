// Order lifecycle (Zoommer's own shop logic; Flitt is only the card gateway, see lib/payments.ts).
//
//   PENDING_PAYMENT --Flitt approved--> PAID --admin ship--> SHIPPED --admin deliver--> DELIVERED
//   PENDING_PAYMENT --Flitt declined/expired--> PAYMENT_FAILED --retry /v1/Payments/start--> PENDING_PAYMENT
//   PENDING_PAYMENT | PAYMENT_FAILED --customer cancel--> CANCELLED            (no money moved)
//   PAID --customer cancel--> Flitt reverse --> REFUNDED
//   PAID | SHIPPED | DELIVERED --return-order--> RETURN_REQUESTED --admin accept--> Flitt reverse --> REFUNDED
//   PAID | SHIPPED | DELIVERED | RETURN_REQUESTED --admin refund--> Flitt reverse --> REFUNDED
//
// Stock is checked at add-to-cart and checkout, TAKEN when Flitt approves, given back on refund.
// Every function here is synchronous, so each check-then-write is atomic on Node's single thread.

import { db, nextId } from "../data/store.ts";
import type { Order, OrderStatus, Product, Recipient } from "../types.ts";
import { ApiError } from "./errors.ts";
import { branchById } from "./places.ts";
import { cartOf, deliveryFeeFor, findProduct, getProduct, mainAddress, userAddresses } from "./lookup.ts";
import { gel, sumGel } from "./money.ts";

/** Assumption: the Swagger types paymentType as a free string; "card" is the value this mock accepts. */
export const SUPPORTED_PAYMENT_TYPES = ["card"];
/** Assumption: deliveryType values (Swagger: free string). */
export const DELIVERY_TYPES = ["courier", "pickup"] as const;
export const SETTLED: OrderStatus[] = ["PAID", "SHIPPED", "DELIVERED", "RETURN_REQUESTED"];

/** Assumption: demo promo codes (real ones are not public). discountType values mirror CheckPromoCodeResponseModel. */
export const PROMO_CODES: Record<string, { discountType: "Percent" | "Amount"; discountAmount: number }> = {
  GAIA10: { discountType: "Percent", discountAmount: 10 },
  ZOOMMER20: { discountType: "Amount", discountAmount: 20 },
};
export function promoDiscount(code: string | null, subtotal: number): number {
  const p = code ? PROMO_CODES[code.toUpperCase()] : undefined;
  if (!p) return 0;
  return gel(Math.min(subtotal, p.discountType === "Percent" ? (subtotal * p.discountAmount) / 100 : p.discountAmount));
}

const now = () => new Date().toISOString();

type StatusListener = (o: Order, status: OrderStatus, by: string) => void;
const statusListeners: StatusListener[] = [];
/** [OURS] Observers of order status changes (UCP order webhooks, src/ext/webhooks.ts). Must not throw or block. */
export function onOrderStatus(fn: StatusListener): void {
  statusListeners.push(fn);
}

export function setStatus(o: Order, status: OrderStatus, by: string, note?: string): void {
  if (o.status === status && !note) return;
  const changed = o.status !== status;
  o.status = status;
  o.history.push({ status, at: now(), by, ...(note ? { note } : {}) });
  if (changed) {
    for (const fn of statusListeners) {
      try {
        fn(o, status, by);
      } catch {
        /* observers are best effort */
      }
    }
  }
}

function outOfStock(p: Product, requested: number): ApiError {
  return new ApiError(409, "OUT_OF_STOCK", `Not enough stock for ${p.name.en} (requested ${requested}, available ${p.quantity})`, {
    sku: p.barCode,
    productId: p.id,
    available: p.quantity,
    requested,
  });
}

function assertStock(lines: { productId: number; quantity: number }[]): void {
  for (const l of lines) {
    const p = getProduct(l.productId);
    if (p.quantity < l.quantity) throw outOfStock(p, l.quantity);
  }
}

// ---------- Cart ----------

export function setCartQuantity(userId: number, productRef: number | string, quantity: number) {
  const p = getProduct(productRef);
  const cart = cartOf(userId);
  const existing = cart.items.find((i) => i.productId === p.id);
  if (quantity === 0) {
    cart.items = cart.items.filter((i) => i.productId !== p.id);
    return { cart, product: p };
  }
  if (p.quantity < quantity) throw outOfStock(p, quantity);
  if (existing) existing.quantity = quantity;
  else cart.items.push({ productId: p.id, quantity });
  return { cart, product: p };
}

// ---------- Checkout ----------

export interface CheckoutInput {
  addressId?: number | null;
  branchId?: number | null;
  paymentType?: string | null;
  deliveryType?: string | null;
  comment?: string | null;
  recipientType?: number | null;
  recipientFirstName?: string | null;
  recipientLastName?: string | null;
  recipientPersonalNumber?: string | null;
  recipientPhoneNumber?: string | null;
  recipientCompanyName?: string | null;
  recipientCompanyIdentifier?: string | null;
}

const blank = (s?: string | null) => !s || !s.trim();

export function checkout(userId: number, input: CheckoutInput): Order {
  const cart = cartOf(userId);
  if (cart.items.length === 0) throw new ApiError(400, "CART_EMPTY", "კალათა ცარიელია");

  const paymentType = input.paymentType ?? "card";
  if (!SUPPORTED_PAYMENT_TYPES.includes(paymentType)) {
    throw new ApiError(400, "UNSUPPORTED_PAYMENT_TYPE", `paymentType must be one of ${SUPPORTED_PAYMENT_TYPES.join(", ")}`);
  }
  const deliveryType = input.deliveryType ?? "courier";
  if (!(DELIVERY_TYPES as readonly string[]).includes(deliveryType)) {
    throw new ApiError(400, "UNSUPPORTED_DELIVERY_TYPE", `deliveryType must be one of ${DELIVERY_TYPES.join(", ")}`);
  }

  let address: Order["address"] = null;
  let branchId: number | null = null;
  if (deliveryType === "courier") {
    const a = input.addressId != null ? userAddresses(userId).find((x) => x.id === input.addressId) : mainAddress(userId);
    if (!a) {
      throw input.addressId != null
        ? new ApiError(404, "NOT_FOUND", "Address not found", { addressId: input.addressId })
        : new ApiError(400, "ADDRESS_REQUIRED", "დაამატეთ მისამართი (POST /v1/Address)");
    }
    address = { id: a.id, address: a.address, comment: a.comment, latitude: a.latitude, longitude: a.longitude, city: a.city };
  } else {
    if (input.branchId == null || !branchById(input.branchId)) throw new ApiError(400, "BRANCH_REQUIRED", "აირჩიეთ ფილიალი (GET /v1/Shops/branches)");
    branchId = input.branchId;
  }

  const recipientType = input.recipientType === 1 ? 1 : 0;
  const recipient: Recipient = {
    type: recipientType,
    firstName: input.recipientFirstName?.trim() || null,
    lastName: input.recipientLastName?.trim() || null,
    personalNumber: input.recipientPersonalNumber?.trim() || null,
    phoneNumber: input.recipientPhoneNumber?.trim() || null,
    companyName: input.recipientCompanyName?.trim() || null,
    companyIdentifier: input.recipientCompanyIdentifier?.trim() || null,
  };
  const missing: string[] = [];
  if (recipientType === 0) {
    if (blank(recipient.firstName)) missing.push("recipientFirstName");
    if (blank(recipient.lastName)) missing.push("recipientLastName");
  } else {
    if (blank(recipient.companyName)) missing.push("recipientCompanyName");
    if (blank(recipient.companyIdentifier)) missing.push("recipientCompanyIdentifier");
  }
  if (blank(recipient.phoneNumber)) missing.push("recipientPhoneNumber");
  else if (!/^(\+?995)?5\d{8}$/.test(recipient.phoneNumber!.replace(/[\s-]/g, ""))) missing.push("recipientPhoneNumber (5XXXXXXXX)");
  if (missing.length) throw new ApiError(400, "RECIPIENT_REQUIRED", `შეავსეთ მიმღების ინფორმაცია: ${missing.join(", ")}`, { missing });

  assertStock(cart.items);

  const lines = cart.items.map((i) => {
    const p = getProduct(i.productId);
    return { id: nextId("orderLineId"), productId: p.id, barCode: p.barCode, name: { ...p.name }, imageUrl: p.images[0] ?? "", quantity: i.quantity, unitPrice: p.price };
  });
  const subtotal = sumGel(lines.map((l) => l.unitPrice * l.quantity));
  const discount = promoDiscount(cart.promoCode, subtotal);
  const deliveryFee = deliveryType === "courier" ? deliveryFeeFor(undefined) : 0;
  const id = nextId("orderId");
  const createdAt = now();
  const order: Order = {
    id,
    orderNo: String(id),
    userId,
    status: "PENDING_PAYMENT",
    lines,
    subtotal,
    discount,
    promoCode: discount > 0 ? cart.promoCode : null,
    deliveryFee,
    total: gel(subtotal - discount + deliveryFee),
    currency: "GEL",
    deliveryType,
    branchId,
    address,
    recipient,
    comment: input.comment ?? "",
    payment: {
      method: paymentType,
      provider: "flitt",
      paymentId: null,
      flittOrderId: null,
      flittStatus: null,
      maskedCard: null,
      paidAmountGel: null,
      paidAt: null,
      failureReason: null,
      refundReason: null,
      refundedAmountGel: null,
      refundedAt: null,
    },
    returnRequestedAt: null,
    stockDeducted: false,
    createdAt,
    history: [{ status: "PENDING_PAYMENT", at: createdAt, by: "customer", note: "Order created from cart" }],
  };
  db.orders.push(order);
  cart.items = [];
  cart.promoCode = null;
  return order;
}

// ---------- Payment outcomes (called by lib/payments.ts after reading Flitt) ----------

/** Flitt said approved for the full amount: take stock and mark PAID. Idempotent. */
export function markPaid(o: Order, amountGel: number, by = "flitt"): boolean {
  if (SETTLED.includes(o.status) || o.status === "REFUNDED") return false;
  for (const l of o.lines) {
    const p = findProduct(l.productId);
    // Money is already taken at this point; never refuse it. Oversell shows as negative stock for the admin.
    if (p) p.quantity -= l.quantity;
  }
  o.stockDeducted = true;
  o.payment.paidAmountGel = gel(amountGel);
  o.payment.paidAt = now();
  o.payment.failureReason = null;
  setStatus(o, "PAID", by, `Flitt ${o.payment.flittOrderId} approved`);
  return true;
}

export function markFailed(o: Order, reason: string): boolean {
  if (o.status !== "PENDING_PAYMENT") return false;
  o.payment.failureReason = reason;
  setStatus(o, "PAYMENT_FAILED", "flitt", reason);
  return true;
}

/** After Flitt confirmed the reversal. */
export function markRefunded(o: Order, amountGel: number, reason: string, by: string): void {
  if (o.stockDeducted) {
    for (const l of o.lines) {
      const p = findProduct(l.productId);
      if (p) p.quantity += l.quantity;
    }
    o.stockDeducted = false;
  }
  o.payment.refundReason = reason;
  o.payment.refundedAmountGel = gel(amountGel);
  o.payment.refundedAt = now();
  setStatus(o, "REFUNDED", by, reason);
}

export function cancelUnpaid(o: Order): Order {
  if (o.status === "CANCELLED") return o;
  if (o.status !== "PENDING_PAYMENT" && o.status !== "PAYMENT_FAILED") {
    throw new ApiError(409, "NOT_CANCELLABLE", `Order is ${o.status}`, { orderId: o.id, status: o.status });
  }
  setStatus(o, "CANCELLED", "customer");
  return o;
}

export function requestReturn(o: Order): Order {
  if (o.status === "RETURN_REQUESTED") return o;
  if (!["PAID", "SHIPPED", "DELIVERED"].includes(o.status)) {
    throw new ApiError(409, "NOT_RETURNABLE", `Order is ${o.status}; only paid orders can be returned`, { orderId: o.id, status: o.status });
  }
  o.returnRequestedAt = now();
  setStatus(o, "RETURN_REQUESTED", "customer");
  return o;
}

export function advanceFulfilment(o: Order, status: "SHIPPED" | "DELIVERED"): Order {
  const ok = (status === "SHIPPED" && o.status === "PAID") || (status === "DELIVERED" && o.status === "SHIPPED");
  if (!ok) throw new ApiError(409, "INVALID_TRANSITION", `Cannot move order from ${o.status} to ${status}`, { orderId: o.id, status: o.status });
  setStatus(o, status, "admin");
  return o;
}

// ---------- Agent settlement (extension, contract §5) ----------

export type AgentRail = "flitt" | "solana";

/**
 * [EXTENSION] The control plane's payment for this order was independently verified (src/ext/settlement.ts).
 * Synchronous check-then-take of stock: unlike markPaid (where money is already captured by Zoommer itself and
 * is never refused), an agent payment is still only a hold / escrow, so stock that ran out is refused with
 * 409 OUT_OF_STOCK and the order stays unpaid.
 */
export function markPaidByAgent(o: Order, p: { rail: AgentRail; pspReference: string; amountGel: number }): Order {
  if (o.status !== "PENDING_PAYMENT" && o.status !== "PAYMENT_FAILED") {
    throw new ApiError(409, "ORDER_NOT_PAYABLE", `Order is ${o.status}`, { orderId: o.id, status: o.status });
  }
  for (const l of o.lines) {
    const prod = getProduct(l.productId);
    if (prod.quantity < l.quantity) throw outOfStock(prod, l.quantity);
  }
  for (const l of o.lines) getProduct(l.productId).quantity -= l.quantity;
  o.stockDeducted = true;
  o.payment.provider = p.rail === "flitt" ? "agent-flitt" : "agent-solana";
  o.payment.method = p.rail === "flitt" ? "card" : "spl_token";
  o.payment.agentPspReference = p.pspReference;
  if (p.rail === "flitt") {
    o.payment.flittOrderId = p.pspReference;
    o.payment.flittStatus = "approved";
  }
  o.payment.paidAmountGel = gel(p.amountGel);
  o.payment.paidAt = now();
  o.payment.failureReason = null;
  setStatus(o, "PAID", "agent-settlement", `${p.rail} ${p.pspReference} verified`);
  return o;
}

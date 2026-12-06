// Zoommer order (src/types.ts Order) → UCP Order (shopping/order.json, 2026-08-25).
// fulfillment.events come from Zoommer's status history; adjustments are the append-only UCP list
// kept by the adapter (refund / dispute / cancellation), plus refunds Zoommer made itself (admin Flitt reverse).

import { config } from "../config.ts";
import type { Order, OrderStatus } from "../types.ts";
import { UCP_VERSION, capabilityEntry } from "./profile.ts";
import { ucp, tetri, type UcpAdjustment } from "./state.ts";

const EVENT_TYPE: Partial<Record<OrderStatus, string>> = {
  PAID: "processing",
  SHIPPED: "shipped",
  DELIVERED: "delivered",
  CANCELLED: "canceled",
  REFUNDED: "canceled",
};

export const orderPermalink = (orderId: number) => `${config.publicBase}/shop#/order/${orderId}`;

export function ucpOrderId(o: Order): string {
  return String(o.id);
}

export function lineItemStatus(o: Order): "processing" | "partial" | "fulfilled" | "removed" {
  if (o.status === "DELIVERED" || o.status === "RETURN_REQUESTED") return "fulfilled";
  if (o.status === "CANCELLED" || o.status === "REFUNDED") return "removed";
  return "processing";
}

export function orderAdjustments(o: Order): UcpAdjustment[] {
  const list = [...(ucp.adjustments.get(o.id) ?? [])];
  // Zoommer refunded on its own (admin / customer cancel through Flitt reverse): show it once.
  if (o.status === "REFUNDED" && !list.some((a) => a.type === "refund")) {
    const at = o.payment.refundedAt ?? o.history.at(-1)?.at ?? o.createdAt;
    list.push({
      id: `adj_${o.id}_zoommer_refund`,
      type: "refund",
      occurred_at: at,
      status: "completed",
      description: o.payment.refundReason ?? "Refund",
      totals: [{ type: "total", amount: -tetri(o.payment.refundedAmountGel ?? o.total) }],
    });
  }
  if (o.status === "CANCELLED" && !list.some((a) => a.type === "cancellation")) {
    list.push({ id: `adj_${o.id}_cancellation`, type: "cancellation", occurred_at: o.history.at(-1)?.at ?? o.createdAt, status: "completed", description: "Order cancelled before payment" });
  }
  return list;
}

export function buildUcpOrder(o: Order) {
  const checkoutId = ucp.checkoutByOrder.get(o.id) ?? `zoommer-web-${o.id}`;
  const status = lineItemStatus(o);
  const lines = o.lines.map((l) => {
    const amount = tetri(l.unitPrice) * l.quantity;
    return {
      id: `li_${l.id}`,
      item: { id: String(l.productId), title: l.name.ka, price: tetri(l.unitPrice), ...(l.imageUrl ? { image_url: l.imageUrl.startsWith("/") ? `${config.publicBase}${l.imageUrl}` : l.imageUrl } : {}) },
      quantity: { original: l.quantity, total: l.quantity, fulfilled: status === "fulfilled" ? l.quantity : 0 },
      totals: [
        { type: "subtotal", amount },
        { type: "total", amount },
      ],
      status,
    };
  });
  const allLines = lines.map((l) => ({ id: l.id, quantity: l.quantity.total }));
  const events = o.history
    .filter((h) => EVENT_TYPE[h.status])
    .map((h, i) => ({ id: `evt_${o.id}_${i + 1}`, occurred_at: h.at, type: EVENT_TYPE[h.status]!, line_items: allLines }));
  const destination = o.address
    ? { street_address: o.address.address, address_locality: o.address.city, address_country: "GE", ...(o.recipient.firstName ? { first_name: o.recipient.firstName } : {}), ...(o.recipient.lastName ? { last_name: o.recipient.lastName } : {}), ...(o.recipient.phoneNumber ? { phone_number: o.recipient.phoneNumber } : {}) }
    : { address_locality: "თბილისი", address_country: "GE" };
  const totals = [
    { type: "subtotal", amount: tetri(o.subtotal) },
    ...(o.discount > 0 ? [{ type: "discount", amount: -tetri(o.discount), display_text: `Promo ${o.promoCode ?? ""}`.trim() }] : []),
    { type: "fulfillment", amount: tetri(o.deliveryFee), display_text: o.deliveryType === "pickup" ? "ჩემით წავიღებ" : "მიწოდება" },
    { type: "total", amount: tetri(o.total) },
  ];
  return {
    ucp: { version: UCP_VERSION, status: "success", capabilities: { "dev.ucp.shopping.order": [capabilityEntry("dev.ucp.shopping.order")] } },
    id: ucpOrderId(o),
    label: `Zoommer #${o.orderNo}`,
    checkout_id: checkoutId,
    permalink_url: orderPermalink(o.id),
    line_items: lines,
    fulfillment: {
      expectations: [{ id: `exp_${o.id}`, line_items: allLines, method_type: o.deliveryType === "pickup" ? "pickup" : "shipping", destination }],
      events,
    },
    adjustments: orderAdjustments(o),
    currency: "GEL",
    totals,
    // ours: Zoommer's own status, so the platform can show it verbatim
    "ge.zoommer.order_status": o.status,
  };
}

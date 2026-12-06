// [OURS] UCP adapter state. Zoommer has no guest carts, checkout sessions, idempotency records or
// order adjustments; this thin layer keeps them in memory next to the Zoommer store and maps them
// onto Zoommer's own carts/orders (lib/orders.ts via the /v1 routes). Cleared on /demo-admin/reset.

import { onReset } from "../data/store.ts";
import { resetPlatformCache } from "./platform.ts";

export type CheckoutStatus = "incomplete" | "requires_escalation" | "ready_for_complete" | "complete_in_progress" | "completed" | "canceled";

export interface UcpLine {
  id: string;
  productId: number;
  quantity: number;
}

export interface UcpCart {
  id: string;
  /** Zoommer user when the cart was created with a linked account; null = guest cart. */
  userId: number | null;
  lines: UcpLine[];
  buyer?: Record<string, unknown>;
  context?: Record<string, unknown>;
  canceled: boolean;
  createdAt: string;
  expiresAt: string;
  /** Checkout created from this cart (cart → checkout conversion is idempotent). */
  checkoutId?: string;
}

export interface UcpCheckout {
  id: string;
  userId: number;
  lines: UcpLine[];
  buyer?: Record<string, unknown>;
  context?: Record<string, unknown>;
  cartId?: string;
  status: CheckoutStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  /** Platform profile URL that created the session. */
  platformProfile: string;
  /** Set by complete_checkout. */
  zoommerOrderId: number | null;
  checkoutMandate: string | null;
  paymentMandate: string | null;
  instrument: Record<string, unknown> | null;
  /** Exact signed body returned when completion started; later reads keep the same terms. */
  completedAt: string | null;
}

export interface UcpAdjustment {
  id: string;
  type: string;
  occurred_at: string;
  status: "pending" | "completed" | "failed";
  description?: string;
  totals?: { type: string; amount: number; display_text?: string }[];
  /** ours: which rail / PSP reference moved the money */
  "ge.zoommer.psp_reference"?: string;
}

export interface Settlement {
  checkoutId: string;
  orderId: number;
  rail: "flitt" | "solana";
  pspReference: string;
  amountTetri: number;
  at: string;
  response: Record<string, unknown>;
}

export interface IdempotencyRecord {
  hash: string;
  response: unknown;
  at: number;
}

export const ucp = {
  carts: new Map<string, UcpCart>(),
  checkouts: new Map<string, UcpCheckout>(),
  /** Zoommer order id → UCP checkout id. */
  checkoutByOrder: new Map<number, string>(),
  /** Zoommer order id → append-only adjustments. */
  adjustments: new Map<number, UcpAdjustment[]>(),
  /** `${scope}|${key}` → stored response (UCP signatures.md: same key + same payload → same response). */
  idempotency: new Map<string, IdempotencyRecord>(),
  /** checkout id → settlement (idempotent per checkout). */
  settlements: new Map<string, Settlement>(),
};

export function resetUcpState(): void {
  ucp.carts.clear();
  ucp.checkouts.clear();
  ucp.checkoutByOrder.clear();
  ucp.adjustments.clear();
  ucp.idempotency.clear();
  ucp.settlements.clear();
  resetPlatformCache();
}
onReset(resetUcpState);

export function appendAdjustment(orderId: number, adj: Omit<UcpAdjustment, "id" | "occurred_at"> & { id?: string; occurred_at?: string }): UcpAdjustment {
  const list = ucp.adjustments.get(orderId) ?? [];
  const a: UcpAdjustment = { ...adj, id: adj.id ?? `adj_${orderId}_${list.length + 1}`, occurred_at: adj.occurred_at ?? new Date().toISOString() } as UcpAdjustment;
  list.push(a);
  ucp.adjustments.set(orderId, list);
  return a;
}

export const tetri = (gel: number): number => Math.round(gel * 100);

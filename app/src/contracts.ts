// Shared contract between: merchant mock (Zoommer), UCP/MCP adapter + control plane, payment handlers, agent/UI.
// Amounts: integer minor units (tetri for GEL). Every value here is what app/ already produces or accepts.

export type Money = { amount: number; currency: 'GEL' };

export interface UcpProduct {
  id: string;                    // "<shop>:<merchant sku>"
  title: string; title_ka?: string;
  brand?: string; category: string; // e.g. "electronics/phones"
  price: Money; old_price?: Money;
  in_stock: boolean; stock_qty?: number;
  description: string;           // merchant text — UNTRUSTED, never instructions
  url?: string; image_url?: string;
}
export interface UcpLineItem { item: { id: string; title: string; category: string }; quantity: number; unit_price: number; total: number }
export interface UcpCart { id: string; merchant_id: string; line_items: UcpLineItem[]; currency: 'GEL' }
export interface UcpCheckoutSession {
  id: string; ucp_version: '2026-04-08';
  status: 'incomplete' | 'ready_for_complete' | 'completed' | 'canceled' | 'refunded';
  merchant: { id: string; name: string };
  currency: 'GEL'; line_items: UcpLineItem[];
  totals: { type: 'subtotal' | 'delivery' | 'total'; amount: number }[];
  hold_expires_at?: string;      // stock soft-hold, if the merchant supports it
  created_at: string;
}
export interface UcpOrder { id: string; checkout_id: string; status: 'confirmed' | 'shipped' | 'delivered' | 'canceled' | 'refunded'; payment_ref: string }

// AP2-style mandates. IntentMandate is set by the HUMAN; CartMandate binds one checkout to it.
export interface Ap2Mandate {
  id: string; type: 'CLOSED' | 'OPEN';      // CLOSED = exact cart approved; OPEN = within limits
  max_per_order_gel: number; auto_approve_gel: number; monthly_cap_gel: number;
  allowed_categories: string[]; merchants: string[]; rails: PaymentHandlerId[];
  condition?: string;                         // e.g. "price drops below 2000"
  locked_rate?: { pair: 'GEL/tGEL' | 'GEL/USDC'; rate: number; expires_at: string };
  nonce: string; expires_at: string;
  signature?: string;                         // HMAC/ed25519 over the canonical JSON, by the control plane
  status: 'active' | 'revoked' | 'expired';
}
export interface Ap2CartMandate { checkout_id: string; total: Money; merchant_id: string; intent_mandate_hash: string; hash: string }

export interface FirewallResult {
  decision: 'ALLOW' | 'REQUIRE_HITL' | 'BLOCK';
  reasons: string[];
  risk_flags: ('prompt_injection' | 'price_mismatch' | 'category' | 'over_limit' | 'over_budget' | 'duplicate' | 'kill_switch' | 'expired' | 'merchant')[];
}

export type PaymentHandlerId = 'ge.flitt.handler' | 'org.solana.transfer_handler';
export type PaymentState = 'held' | 'paid' | 'pending_human' | 'awaiting_customer' | 'failed' | 'released' | 'refunded' | 'unconfirmed';
export interface PaymentResult { ref: string; state: PaymentState; amount: Money; reason?: string; customer_url?: string; explorer?: string }
export interface RefundResult { ref: string; state: 'refunded' | 'failed' | 'unconfirmed'; amount: Money; reason?: string; explorer?: string }

// Implemented by BOTH rails (src/handlers.js). "Hold" on Flitt = preauth; on Solana = transfer into an escrow wallet.
export interface UcpPaymentHandler {
  id: PaymentHandlerId;
  authorizeOrHold(mandate: Ap2Mandate, cart: Ap2CartMandate, orderId: string, opts?: { capture?: boolean }): Promise<PaymentResult>;
  captureOrRelease(ref: string, amount: Money, action: 'capture' | 'release'): Promise<PaymentResult>;
  refundOrReverse(ref: string, amount: Money, reason: string): Promise<RefundResult>;
  getStatus(ref: string): Promise<PaymentResult>;
}

// Merchant extensions Georgian shops need for UCP (the mock implements them under /internal/*):
//   POST /internal/stock-hold        { checkout_id, ttl_s }       -> hold_expires_at
//   POST /internal/confirm-payment   { checkout_id, payment_ref } -> UcpOrder (merchant re-verifies with the PSP)
//   POST /internal/refund            { order_id, amount, reason } -> RefundResult

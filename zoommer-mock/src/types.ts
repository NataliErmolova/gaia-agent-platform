// Domain types for the in-memory store. API response shapes (Zoommer contract) live in src/schemas/zoommer.ts.

export type Lang = "ka" | "en";

export interface Localized {
  ka: string;
  en: string;
}

export interface SpecItem {
  name: Localized;
  value: Localized;
}

export interface SpecGroup {
  group: Localized;
  items: SpecItem[];
}

export interface Category {
  id: number;
  name: Localized;
  route: string;
  parentId: number | null;
  orderNo: number;
}

export interface Product {
  id: number;
  barCode: string;
  route: string;
  brand: string;
  name: Localized;
  description: Localized;
  /** Current selling price in GEL (VAT included). */
  price: number;
  /** Struck-through price in GEL when on sale, else null. */
  previousPrice: number | null;
  categoryId: number;
  /** Units in stock. 0 = out of stock. */
  quantity: number;
  images: string[];
  specs: SpecGroup[];
  /** zoommer.ge page this product was scraped from. */
  sourceUrl: string;
  /** "თვეში: X ₾-დან" from the scraped card, GEL/month, or null. */
  monthlyFrom: number | null;
  stockBranches: string[];
  releaseDate: string | null;
}

export interface Address {
  id: number;
  userId: number;
  address: string;
  comment: string;
  type: string;
  latitude: number;
  longitude: number;
  isMain: boolean;
  city: string;
  country: string;
  zip: string;
}

export interface User {
  id: number;
  phone: string;
  name: string;
  lastName: string;
  email: string;
  language: Lang;
  /** Bumped on logout; tokens carrying an older version are rejected. */
  tokenVersion: number;
  createdAt: string;
}

export interface CartItem {
  productId: number;
  quantity: number;
}

export interface Cart {
  id: number;
  userId: number;
  items: CartItem[];
  /** Set by POST /v1/PromoCodes/set, applied at checkout. */
  promoCode: string | null;
}

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAYMENT_FAILED",
  "PAID",
  "SHIPPED",
  "DELIVERED",
  "RETURN_REQUESTED",
  "CANCELLED",
  "REFUNDED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderLine {
  id: number;
  productId: number;
  barCode: string;
  name: Localized;
  imageUrl: string;
  quantity: number;
  /** Unit price frozen at checkout, GEL. */
  unitPrice: number;
}

/** Zoommer's payment record (one per /v1/Payments/start); Flitt is the gateway behind it. */
export interface Payment {
  id: number;
  orderId: number;
  /** Our order_id at Flitt: gaia-zm-<orderId>-<paymentId>-<time36>. */
  flittOrderId: string;
  flittPaymentId: string | null;
  amountTetri: number;
  checkoutUrl: string | null;
  /** Flitt order_status as last read from Flitt (created, processing, approved, declined, expired, reversed). */
  flittStatus: string;
  responseCode: string | null;
  responseDescription: string | null;
  maskedCard: string | null;
  reversalAmountTetri: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderPayment {
  method: string;
  /** "flitt" = Zoommer's own card checkout; agent rails settle via /ext/agent-payments/settlement (ours, extension). */
  provider: "flitt" | "agent-flitt" | "agent-solana";
  /** Agent rails: PSP reference that paid (Flitt order_id of the control plane's hold, or Solana tx signature). */
  agentPspReference?: string | null;
  paymentId: number | null;
  flittOrderId: string | null;
  flittStatus: string | null;
  maskedCard: string | null;
  paidAmountGel: number | null;
  paidAt: string | null;
  failureReason: string | null;
  refundReason: string | null;
  refundedAmountGel: number | null;
  refundedAt: string | null;
}

export interface Recipient {
  /** RecipientType from the Swagger: 0 = physical person, 1 = legal entity (assumption on meaning). */
  type: 0 | 1;
  firstName: string | null;
  lastName: string | null;
  personalNumber: string | null;
  phoneNumber: string | null;
  companyName: string | null;
  companyIdentifier: string | null;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  at: string;
  /** Who moved it: "customer", "flitt", "admin", "system". */
  by: string;
  note?: string;
}

export interface DemoEvent {
  id: number;
  at: string;
  kind: string;
  message: string;
  ok: boolean;
  userId?: number;
  orderId?: number;
}

export interface Order {
  id: number;
  orderNo: string;
  userId: number;
  status: OrderStatus;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  promoCode: string | null;
  deliveryFee: number;
  total: number;
  currency: "GEL";
  /** "courier" (ადგილზე მომიტანეთ) or "pickup" (ჩემით წავიღებ). */
  deliveryType: string;
  branchId: number | null;
  address: Pick<Address, "id" | "address" | "comment" | "latitude" | "longitude" | "city"> | null;
  recipient: Recipient;
  comment: string;
  payment: OrderPayment;
  returnRequestedAt: string | null;
  stockDeducted: boolean;
  createdAt: string;
  history: OrderStatusEvent[];
}

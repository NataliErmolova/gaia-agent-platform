import { db, nextId } from "../data/store.ts";
import { TBILISI_DELIVERY_FEE_GEL } from "../data/seed.ts";
import type { Address, Cart, Order, Product, User } from "../types.ts";
import { ApiError, notFound } from "./errors.ts";

/**
 * Find a product by integer id, or (mock leniency) by barCode / route slug, so a string id still resolves.
 */
export function findProduct(ref: number | string): Product | undefined {
  const s = String(ref).trim();
  if (/^\d+$/.test(s)) {
    const byId = db.products.find((p) => p.id === Number(s));
    if (byId) return byId;
  }
  return db.products.find((p) => p.barCode === s || p.route === s);
}

export function getProduct(ref: number | string): Product {
  const p = findProduct(ref);
  if (!p) throw notFound("Product", { productId: ref });
  return p;
}

export function getUser(id: number): User {
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new ApiError(401, "UNAUTHORIZED", "User no longer exists");
  return u;
}

export function userAddresses(userId: number): Address[] {
  return db.addresses.filter((a) => a.userId === userId);
}

export function mainAddress(userId: number): Address | undefined {
  const list = userAddresses(userId);
  return list.find((a) => a.isMain) ?? list[0];
}

/** Mock delivery rule: flat Tbilisi courier fee for every address. */
export function deliveryFeeFor(_address: Address | undefined): number {
  return TBILISI_DELIVERY_FEE_GEL;
}

export function cartOf(userId: number): Cart {
  let cart = db.carts.find((c) => c.userId === userId);
  if (!cart) {
    cart = { id: nextId("cartId"), userId, items: [], promoCode: null };
    db.carts.push(cart);
  }
  return cart;
}

export function getOrderForUser(orderId: number, userId: number): Order {
  const o = db.orders.find((x) => x.id === orderId && x.userId === userId);
  if (!o) throw notFound("Order", { orderId });
  return o;
}

export function getOrder(orderId: number): Order {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o) throw notFound("Order", { orderId });
  return o;
}

/** Accepts "+995555123456", "995555123456", "555123456", "555 12 34 56". Returns +995XXXXXXXXX or null. */
export function normalizeGeorgianPhone(input: string): string | null {
  const digits = input.replace(/[^\d]/g, "");
  const local = digits.startsWith("995") ? digits.slice(3) : digits;
  return /^5\d{8}$/.test(local) ? `+995${local}` : null;
}

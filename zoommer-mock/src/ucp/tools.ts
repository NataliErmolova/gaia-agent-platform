// UCP shopping tools (2026-08-25 mcp.openrpc.json) as a thin adapter over Zoommer's /v1 routes.
// Catalog → /v1/Products/search + /v1/Products/details. Cart → adapter state (ours) priced from /v1/Products/details.
// Checkout → adapter session (ours) priced from Zoommer; complete → the user's Zoommer cart + /v1/Orders/checkout.
// Order → /v1/Orders/get-order (ownership) + the Zoommer order record mapped to a UCP Order.

import { createHash, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { config } from "../config.ts";
import { db } from "../data/store.ts";
import { logEvent } from "../lib/events.ts";
import { jcs } from "./jcs.ts";
import { merchantAuthorization } from "./keys.ts";
import { buildUcpOrder, orderPermalink } from "./order.ts";
import { capabilityEntry, paymentHandlers, SCOPES, UCP_VERSION } from "./profile.ts";
import { ucp, tetri, type CheckoutStatus, type UcpCart, type UcpCheckout, type UcpLine } from "./state.ts";
import { withUserLock, Zoommer, type ZProduct } from "./zoommer.ts";

export const MERCHANT = { id: "zoommer", name: "Zoommer", website: "https://zoommer.ge" };
const CHECKOUT_TTL_MS = 6 * 60 * 60_000;
const CART_TTL_MS = 24 * 60 * 60_000;

/** JSON-RPC protocol error (not a business outcome). */
export class ProtocolError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface ToolCtx {
  app: FastifyInstance;
  userId: number | null;
  scopes: string[];
  lang: "ka" | "en";
  profileUrl: string;
  /** Capability names active for this platform (intersection), or null when its profile could not be read. */
  platformCaps: Set<string> | null;
}

type Json = Record<string, unknown>;
type Message = Json & { type: "error" | "warning" | "info"; content: string };

// ---------------------------------------------------------------- envelopes

function ucpMeta(caps: string[], ctx: ToolCtx, extra: Json = {}) {
  const active = caps.filter((c, i) => i === 0 || !ctx.platformCaps || ctx.platformCaps.has(c));
  return { version: UCP_VERSION, status: "success", capabilities: Object.fromEntries(active.map((c) => [c, [capabilityEntry(c)]])), ...extra };
}

export function errorResponse(code: string, content: string, severity = "unrecoverable", extra: Json = {}) {
  return { ucp: { version: UCP_VERSION, status: "error" }, messages: [{ type: "error", code, content, severity, ...extra }] };
}

const policyLinks = () => [
  { type: "privacy_policy", url: `${config.publicBase}/ui/policies.html#privacy`, title: "კონფიდენციალურობის პოლიტიკა" },
  { type: "terms_of_service", url: `${config.publicBase}/ui/policies.html#terms`, title: "წესები და პირობები" },
  { type: "refund_policy", url: `${config.publicBase}/ui/policies.html#refund`, title: "დაბრუნების პოლიტიკა" },
  { type: "shipping_policy", url: `${config.publicBase}/ui/policies.html#shipping`, title: "მიწოდების პირობები" },
];

// ---------------------------------------------------------------- catalog

const IMPORTANT_SPEC = /camera|კამერ|screen size|chipset|internal memory|^ram|operational memory|battery|5g|refresh rate|compatib|თავსებად|^colou?r$|^ფერი$/i;

function productUrl(id: number | string) {
  return `${config.publicBase}/shop#/product/${id}`;
}

function toUcpProduct(p: ZProduct, inputs?: { id: string; match: string }[]) {
  const price = { amount: tetri(p.price), currency: "GEL" };
  const list = p.previousPrice != null && p.previousPrice > p.price ? { amount: tetri(p.previousPrice), currency: "GEL" } : null;
  const specs = (p.specificationGroup ?? []).flatMap((g) => g.specifications).filter((s) => IMPORTANT_SPEC.test(s.specificationName) && s.specificationMeaning && s.specificationMeaning !== "-");
  const descText = [p.description && p.description !== p.name ? p.description : p.name, ...specs.map((s) => `${s.specificationName}: ${s.specificationMeaning}`)].join("\n");
  const media = (p.images?.length ? p.images : p.imageUrl ? [p.imageUrl] : []).filter((u) => /^https?:\/\//.test(u)).map((url) => ({ type: "image", url, alt_text: p.name }));
  const categories = [p.parentCategoryName, p.categoryName].filter((c): c is string => !!c).map((value) => ({ value, taxonomy: "merchant" }));
  const available = p.isInStock && p.quantity > 0;
  const variant = {
    id: String(p.id),
    sku: p.barCode,
    title: p.name,
    description: { plain: descText },
    url: productUrl(p.id),
    price,
    ...(list ? { list_price: list } : {}),
    availability: { available, status: available ? "in_stock" : "out_of_stock" },
    ...(media.length ? { media } : {}),
    ...(inputs ? { inputs } : {}),
    seller: { name: "Zoommer" },
  };
  return {
    id: String(p.id),
    handle: p.route,
    title: p.name,
    description: { plain: descText },
    url: productUrl(p.id),
    ...(categories.length ? { categories } : {}),
    price_range: { min: price, max: price },
    ...(list ? { list_price_range: { min: list, max: list } } : {}),
    ...(media.length ? { media } : {}),
    variants: [variant],
    tags: [p.brandName].filter(Boolean),
    // ours: Zoommer stock count, so the platform need not scrape it (verified-stock extension gives a paid, signed check)
    metadata: { "ge.zoommer.quantity": p.quantity, "ge.zoommer.brand": p.brandName },
  };
}

async function searchCatalog(args: Json, ctx: ToolCtx) {
  const req = (args.catalog ?? {}) as { query?: string; filters?: { categories?: string[]; price?: { min?: number; max?: number } }; pagination?: { cursor?: string; limit?: number }; context?: { language?: string } };
  const limit = Math.min(Math.max(req.pagination?.limit ?? 10, 1), 50);
  const page = Math.max(Number.parseInt(req.pagination?.cursor ?? "1", 10) || 1, 1);
  const qs = new URLSearchParams({ Page: String(page), Limit: String(limit) });
  if (req.query?.trim()) qs.set("Text", req.query.trim());
  if (req.filters?.price?.min != null) qs.set("MinPrice", String(req.filters.price.min / 100));
  if (req.filters?.price?.max != null) qs.set("MaxPrice", String(req.filters.price.max / 100));
  const cats = (req.filters?.categories ?? []).map((c) => categoryIdFor(c)).filter((x): x is number => x != null);
  if (cats.length) qs.set("Categories", cats.join(","));
  const z = new Zoommer(ctx.app, ctx.userId, ctx.lang);
  const r = await z.call<{ products: ZProduct[]; hasNextPage: boolean; totalProductsCount: number }>("GET", `/v1/Products/search?${qs}`);
  if (r.status !== 200) return { ucp: ucpMeta(["dev.ucp.shopping.catalog.search"], ctx), products: [], messages: [{ type: "warning", code: "search_failed", content: r.json.userMessage ?? `Zoommer search HTTP ${r.status}` }] };
  const details = await Promise.all(r.json.products.map((p) => z.productDetails(String(p.id))));
  const products = details.flatMap((d) => (d.json.product ? [toUcpProduct(d.json.product)] : []));
  return {
    ucp: ucpMeta(["dev.ucp.shopping.catalog.search"], ctx),
    products,
    pagination: { has_next_page: r.json.hasNextPage, ...(r.json.hasNextPage ? { cursor: String(page + 1) } : {}), total_count: r.json.totalProductsCount },
  };
}

function categoryIdFor(c: string): number | undefined {
  if (/^\d+$/.test(c)) return Number(c);
  const k = c.trim().toLowerCase();
  return db.categories.find((x) => x.name.ka.toLowerCase() === k || x.name.en.toLowerCase() === k || x.route === k)?.id;
}

async function lookupCatalog(args: Json, ctx: ToolCtx) {
  const ids = [...new Set((((args.catalog ?? {}) as Json).ids as string[] | undefined) ?? [])].map(String);
  if (!ids.length) throw new ProtocolError(-32602, "catalog.ids is required (at least one id)");
  const z = new Zoommer(ctx.app, ctx.userId, ctx.lang);
  const found = await Promise.all(ids.map(async (id) => ({ id, r: await z.productDetails(id) })));
  const byProduct = new Map<string, { p: ZProduct; inputs: { id: string; match: string }[] }>();
  const messages: Message[] = [];
  for (const { id, r } of found) {
    const p = r.json.product;
    if (r.status !== 200 || !p) {
      messages.push({ type: "info", code: "not_found", content: `No product with id ${id}`, path: `$.ids[${ids.indexOf(id)}]` });
      continue;
    }
    const e = byProduct.get(String(p.id)) ?? { p, inputs: [] };
    e.inputs.push({ id, match: String(p.id) === id ? "exact" : "featured" });
    byProduct.set(String(p.id), e);
  }
  return {
    ucp: ucpMeta(["dev.ucp.shopping.catalog.lookup"], ctx),
    products: [...byProduct.values()].map(({ p, inputs }) => toUcpProduct(p, inputs)),
    ...(messages.length ? { messages } : {}),
  };
}

async function getProduct(args: Json, ctx: ToolCtx) {
  const id = String(((args.catalog ?? {}) as Json).id ?? "");
  if (!id) throw new ProtocolError(-32602, "catalog.id is required");
  const r = await new Zoommer(ctx.app, ctx.userId, ctx.lang).productDetails(id);
  if (r.status !== 200 || !r.json.product) return errorResponse("not_found", `No product with id ${id}`, "unrecoverable");
  return { ucp: ucpMeta(["dev.ucp.shopping.catalog.lookup"], ctx), product: toUcpProduct(r.json.product) };
}

// ---------------------------------------------------------------- priced lines (cart + checkout)

interface PricedLine {
  line: UcpLine;
  product: ZProduct | null;
}

type LineInput = { id?: string; item?: { id?: string }; quantity?: number };

function linesFromInput(input: unknown, prefix: string): UcpLine[] {
  if (!Array.isArray(input) || input.length === 0) throw new ProtocolError(-32602, "line_items must be a non-empty array");
  return (input as LineInput[]).map((l, i) => {
    const pid = String(l?.item?.id ?? "").trim();
    const qty = Number(l?.quantity);
    if (!pid) throw new ProtocolError(-32602, `line_items[${i}].item.id is required`);
    if (!Number.isInteger(qty) || qty < 1) throw new ProtocolError(-32602, `line_items[${i}].quantity must be an integer ≥ 1`);
    return { id: l.id && /^[\w-]{1,64}$/.test(l.id) ? l.id : `${prefix}${i + 1}`, productId: Number.isFinite(Number(pid)) ? Number(pid) : (pid as unknown as number), quantity: qty };
  });
}

async function priceLines(lines: UcpLine[], z: Zoommer): Promise<PricedLine[]> {
  return Promise.all(
    lines.map(async (line) => {
      const product = (await z.productDetails(String(line.productId))).json.product ?? null;
      if (product) line.productId = product.id; // a barcode/route reference resolves to Zoommer's numeric id
      return { line, product };
    }),
  );
}

function lineMessages(priced: PricedLine[]): Message[] {
  const out: Message[] = [];
  priced.forEach(({ line, product }, i) => {
    if (!product) out.push({ type: "error", code: "item_unavailable", content: `Product ${line.productId} does not exist at Zoommer`, severity: "recoverable", path: `$.line_items[${i}]` });
    else if (!product.isInStock || product.quantity < line.quantity)
      out.push({
        type: "error",
        code: "out_of_stock",
        content: product.quantity > 0 ? `${product.name}: only ${product.quantity} in stock (requested ${line.quantity})` : `${product.name} is out of stock`,
        severity: "recoverable",
        path: `$.line_items[${i}]`,
      });
  });
  return out;
}

function ucpLineItems(priced: PricedLine[]) {
  return priced.map(({ line, product }) => {
    const unit = product ? tetri(product.price) : 0;
    return {
      id: line.id,
      item: { id: String(line.productId), title: product?.name ?? `Unknown product ${line.productId}`, price: unit, ...(product?.imageUrl && /^https?:/.test(product.imageUrl) ? { image_url: product.imageUrl } : {}) },
      quantity: line.quantity,
      totals: [
        { type: "subtotal", amount: unit * line.quantity },
        { type: "total", amount: unit * line.quantity },
      ],
    };
  });
}

const subtotalOf = (items: ReturnType<typeof ucpLineItems>) => items.reduce((n, l) => n + l.item.price * l.quantity, 0);

// ---------------------------------------------------------------- carts (ours)

function cartFor(id: unknown, ctx: ToolCtx): UcpCart | null {
  const c = typeof id === "string" ? ucp.carts.get(id) : undefined;
  if (!c || c.canceled) return null;
  if (c.userId != null && c.userId !== ctx.userId) return null; // a linked user's cart is theirs only
  return c;
}

async function cartResponse(c: UcpCart, ctx: ToolCtx, extraMessages: Message[] = []) {
  const priced = await priceLines(c.lines, new Zoommer(ctx.app, ctx.userId, ctx.lang));
  const items = ucpLineItems(priced);
  const sub = subtotalOf(items);
  const messages = [...lineMessages(priced), ...extraMessages];
  return {
    ucp: ucpMeta(["dev.ucp.shopping.cart"], ctx),
    id: c.id,
    line_items: items,
    ...(c.buyer ? { buyer: c.buyer } : {}),
    ...(c.context ? { context: c.context } : {}),
    currency: "GEL",
    totals: [
      { type: "subtotal", amount: sub },
      { type: "total", amount: sub },
    ],
    links: policyLinks(),
    ...(messages.length ? { messages } : {}),
    continue_url: `${config.publicBase}/shop#/cart`,
    expires_at: c.expiresAt,
  };
}

async function createCart(args: Json, ctx: ToolCtx) {
  const body = (args.cart ?? {}) as Json;
  const now = new Date();
  const c: UcpCart = {
    id: `cart_${randomUUID()}`,
    userId: ctx.userId,
    lines: linesFromInput(body.line_items, "li_"),
    ...(body.buyer && typeof body.buyer === "object" ? { buyer: body.buyer as Json } : {}),
    ...(body.context && typeof body.context === "object" ? { context: body.context as Json } : {}),
    canceled: false,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + CART_TTL_MS).toISOString(),
  };
  ucp.carts.set(c.id, c);
  return cartResponse(c, ctx);
}

async function getCart(args: Json, ctx: ToolCtx) {
  const c = cartFor(args.id, ctx);
  return c ? cartResponse(c, ctx) : errorResponse("not_found", `Cart ${String(args.id)} not found`);
}

async function updateCart(args: Json, ctx: ToolCtx) {
  const c = cartFor(args.id, ctx);
  if (!c) return errorResponse("not_found", `Cart ${String(args.id)} not found`);
  const body = (args.cart ?? {}) as Json;
  c.lines = linesFromInput(body.line_items, "li_"); // full replacement
  if (body.buyer && typeof body.buyer === "object") c.buyer = body.buyer as Json;
  else delete c.buyer;
  if (body.context && typeof body.context === "object") c.context = body.context as Json;
  return cartResponse(c, ctx);
}

async function cancelCart(args: Json, ctx: ToolCtx) {
  const c = cartFor(args.id, ctx);
  if (!c) return errorResponse("not_found", `Cart ${String(args.id)} not found`);
  const res = await cartResponse(c, ctx, [{ type: "info", code: "canceled", content: "Cart canceled" }]);
  c.canceled = true;
  return res;
}

// ---------------------------------------------------------------- checkout

interface BuyerInfo {
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  email?: string;
}

interface AddressInfo {
  id: number;
  address: string;
  city: string | null;
  comment?: string;
}

async function accountOf(z: Zoommer): Promise<{ buyer: BuyerInfo; address: AddressInfo | null }> {
  const r = await z.call<{ name?: string; lastName?: string; phone?: string; email?: string | null; zip?: string | null; addresses?: (AddressInfo & { isMain?: boolean })[] }>("GET", "/v1/Users/profile");
  const p = r.json;
  const main = p.addresses?.find((a) => a.isMain) ?? p.addresses?.[0] ?? null;
  return {
    buyer: { ...(p.name ? { first_name: p.name } : {}), ...(p.lastName ? { last_name: p.lastName } : {}), ...(p.phone ? { phone_number: p.phone } : {}), ...(p.email ? { email: p.email } : {}) },
    address: main ? { id: main.id, address: main.address, city: main.city, comment: main.comment } : null,
  };
}

function checkoutFor(id: unknown, ctx: ToolCtx): UcpCheckout | null {
  if (ctx.userId == null) return null; // checkouts always belong to a linked user
  const c = typeof id === "string" ? ucp.checkouts.get(id) : undefined;
  return c && c.userId === ctx.userId ? c : null;
}

/** Serialises every state-changing operation on one checkout (update / complete / cancel), so a cancel or a second
 *  complete (any idempotency key) arriving mid-completion waits and then sees the real status. */
const checkoutLocks = new Map<string, Promise<unknown>>();
function withCheckoutLock<T>(id: unknown, fn: () => Promise<T>): Promise<T> {
  const key = String(id);
  const prev = checkoutLocks.get(key) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  checkoutLocks.set(key, tail);
  void tail.then(() => {
    if (checkoutLocks.get(key) === tail) checkoutLocks.delete(key);
  });
  return run;
}

interface Snapshot {
  priced: PricedLine[];
  buyer: BuyerInfo;
  address: AddressInfo | null;
}
/** Terms frozen when completion starts (complete_in_progress / completed keep the exact terms that were signed). */
const frozen = new Map<string, Snapshot>();

async function snapshotOf(c: UcpCheckout, ctx: ToolCtx): Promise<Snapshot> {
  const f = frozen.get(c.id);
  if (f && (c.status === "complete_in_progress" || c.status === "completed" || c.status === "canceled")) return f;
  const z = new Zoommer(ctx.app, ctx.userId, ctx.lang);
  const [priced, acct] = await Promise.all([priceLines(c.lines, z), accountOf(z)]);
  const buyer = { ...acct.buyer, ...(c.buyer as BuyerInfo | undefined) };
  return { priced, buyer, address: acct.address };
}

function evaluate(snap: Snapshot): { status: CheckoutStatus; messages: Message[] } {
  const messages = lineMessages(snap.priced);
  if (!snap.buyer.first_name || !snap.buyer.last_name)
    messages.push({ type: "error", code: "missing_buyer_name", content: "მიმღების სახელი და გვარი აკლია (buyer.first_name, buyer.last_name)", severity: "requires_buyer_input", path: "$.buyer" });
  if (!snap.address)
    messages.push({ type: "error", code: "address_undeliverable", content: "Zoommer ანგარიშზე მისამართი არ არის. დაამატეთ zoommer.ge-ზე.", severity: "requires_buyer_input", path: "$.fulfillment" });
  return { status: messages.some((m) => m.type === "error") ? "incomplete" : "ready_for_complete", messages };
}

async function checkoutResponse(c: UcpCheckout, ctx: ToolCtx, extra: Message[] = []) {
  const snap = await snapshotOf(c, ctx);
  if (c.status === "incomplete" || c.status === "ready_for_complete") {
    const ev = evaluate(snap);
    c.status = ev.status;
    extra = [...ev.messages, ...extra];
  }
  const items = ucpLineItems(snap.priced);
  const sub = subtotalOf(items);
  const lineIds = items.map((l) => l.id);
  const dest = snap.address
    ? {
        type: "shipping_address",
        id: `addr_${snap.address.id}`,
        street_address: snap.address.address,
        ...(snap.address.city ? { address_locality: snap.address.city } : {}),
        address_country: "GE",
        ...(snap.buyer.first_name ? { first_name: snap.buyer.first_name } : {}),
        ...(snap.buyer.last_name ? { last_name: snap.buyer.last_name } : {}),
        ...(snap.buyer.phone_number ? { phone_number: snap.buyer.phone_number } : {}),
      }
    : null;
  const terminal = c.status === "completed" || c.status === "canceled";
  const body: Json = {
    ucp: ucpMeta(["dev.ucp.shopping.checkout", "dev.ucp.shopping.fulfillment", "dev.ucp.common.payment.ap2_mandate"], ctx, { payment_handlers: paymentHandlers() }),
    id: c.id,
    merchant: MERCHANT,
    status: c.status,
    buyer: snap.buyer,
    line_items: items,
    currency: "GEL",
    totals: [
      { type: "subtotal", amount: sub },
      { type: "fulfillment", amount: 0, display_text: "მიწოდება (კურიერი, თბილისი)" },
      { type: "total", amount: sub },
    ],
    // dev.ucp.shopping.fulfillment only when negotiated (or the platform profile could not be read)
    ...(!ctx.platformCaps || ctx.platformCaps.has("dev.ucp.shopping.fulfillment") ? { fulfillment: {
      methods: [
        {
          id: "ship_1",
          type: "shipping",
          line_item_ids: lineIds,
          ...(dest ? { destinations: [dest], selected_destination_id: dest.id } : {}),
          groups: [
            {
              id: "grp_1",
              line_item_ids: lineIds,
              selected_option_id: "courier",
              options: [{ id: "courier", title: "ადგილზე მომიტანეთ (კურიერი)", description: { plain: "Zoommer-ის კურიერი, თბილისი, 1–3 სამუშაო დღე" }, totals: [{ type: "total", amount: 0 }] }],
            },
          ],
        },
      ],
    } } : {}),
    links: policyLinks(),
    ...(extra.length ? { messages: extra } : {}),
    expires_at: c.expiresAt,
    ...(terminal ? {} : { continue_url: `${config.publicBase}/shop#/cart` }),
    ...(c.instrument ? { payment: { instruments: [{ ...publicInstrument(c.instrument), selected: true }] } } : {}),
    ...(c.status === "completed" && c.zoommerOrderId != null ? { order: { id: String(c.zoommerOrderId), label: `Zoommer #${c.zoommerOrderId}`, permalink_url: orderPermalink(c.zoommerOrderId) } } : {}),
  };
  body.ap2 = { merchant_authorization: merchantAuthorization(body) };
  return body;
}

function publicInstrument(i: Record<string, unknown>) {
  const { credential, ...rest } = i;
  const type = (credential as Json | undefined)?.type;
  return { ...rest, ...(type ? { credential: { type } } : {}) };
}

async function createCheckout(args: Json, ctx: ToolCtx) {
  const body = (args.checkout ?? {}) as Json;
  if (ctx.userId == null) return errorResponse("identity_required", "Link your Zoommer account to create a checkout.", "requires_buyer_review");
  const userId = ctx.userId;
  let lines: UcpLine[];
  let cartId: string | undefined;
  if (typeof body.cart_id === "string") {
    const cart = cartFor(body.cart_id, ctx);
    if (!cart) return errorResponse("not_found", `Cart ${body.cart_id} not found`, "unrecoverable", { path: "$.cart_id" });
    // Cart → checkout conversion is idempotent: the same cart returns its active checkout.
    const existing = cart.checkoutId ? ucp.checkouts.get(cart.checkoutId) : undefined;
    if (existing && existing.userId === userId && existing.status !== "canceled") return checkoutResponse(existing, ctx);
    lines = cart.lines.map((l) => ({ ...l }));
    cartId = cart.id;
  } else {
    lines = linesFromInput(body.line_items, "li_");
  }
  const now = new Date();
  const c: UcpCheckout = {
    id: `chk_${randomUUID()}`,
    userId,
    lines,
    ...(body.buyer && typeof body.buyer === "object" ? { buyer: pickBuyer(body.buyer as Json) } : {}),
    ...(body.context && typeof body.context === "object" ? { context: body.context as Json } : {}),
    ...(cartId ? { cartId } : {}),
    status: "incomplete",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + CHECKOUT_TTL_MS).toISOString(),
    platformProfile: ctx.profileUrl,
    zoommerOrderId: null,
    checkoutMandate: null,
    paymentMandate: null,
    instrument: null,
    completedAt: null,
  };
  ucp.checkouts.set(c.id, c);
  if (cartId) ucp.carts.get(cartId)!.checkoutId = c.id;
  logEvent("ucp", `UCP checkout ${c.id} created for user ${userId}: ${lines.map((l) => `${l.quantity}× ${l.productId}`).join(", ")}`, { userId });
  return checkoutResponse(c, ctx);
}

function pickBuyer(b: Json): Record<string, unknown> {
  const out: Json = {};
  for (const k of ["first_name", "last_name", "email"]) if (typeof b[k] === "string" && (b[k] as string).trim()) out[k] = (b[k] as string).trim();
  return out; // phone_number stays the account's (it is the OTP-verified identity)
}

async function getCheckout(args: Json, ctx: ToolCtx) {
  const c = checkoutFor(args.id, ctx);
  return c ? checkoutResponse(c, ctx) : errorResponse("not_found", `Checkout ${String(args.id)} not found`);
}

async function updateCheckout(args: Json, ctx: ToolCtx) {
  const c = checkoutFor(args.id, ctx);
  if (!c) return errorResponse("not_found", `Checkout ${String(args.id)} not found`);
  if (!["incomplete", "ready_for_complete", "requires_escalation"].includes(c.status)) {
    return checkoutResponse(c, ctx, [{ type: "error", code: "invalid_state", content: `Checkout is ${c.status}; it can no longer be updated`, severity: "unrecoverable" }]);
  }
  const body = (args.checkout ?? {}) as Json;
  c.lines = linesFromInput(body.line_items, "li_"); // full replacement
  if (body.buyer && typeof body.buyer === "object") c.buyer = pickBuyer(body.buyer as Json);
  else delete c.buyer;
  if (body.context && typeof body.context === "object") c.context = body.context as Json;
  c.updatedAt = new Date().toISOString();
  if (c.status === "requires_escalation") c.status = "incomplete";
  return checkoutResponse(c, ctx);
}

const HANDLER_IDS = () =>
  new Set(
    Object.values(paymentHandlers())
      .flat()
      .map((h) => h.id),
  );

async function completeCheckout(args: Json, ctx: ToolCtx) {
  const c = checkoutFor(args.id, ctx);
  if (!c) return errorResponse("not_found", `Checkout ${String(args.id)} not found`);
  if (c.status === "complete_in_progress" || c.status === "completed") {
    return checkoutResponse(c, ctx, [{ type: "error", code: "invalid_state", content: `Checkout is already ${c.status} (retry with the same idempotency-key to get the original response)`, severity: "unrecoverable" }]);
  }
  if (c.status === "canceled") return checkoutResponse(c, ctx, [{ type: "error", code: "invalid_state", content: "Checkout is canceled", severity: "unrecoverable" }]);

  const body = (args.checkout ?? {}) as Json;
  const ap2 = (body.ap2 ?? {}) as Json;
  const instruments = (((body.payment ?? {}) as Json).instruments ?? []) as Json[];
  const fail = (code: string, content: string, path: string, severity = "recoverable") => checkoutResponse(c, ctx, [{ type: "error", code, content, severity, path }]);
  // AP2 extension: no checkout_mandate → refuse (session is security-locked). The SD-JWT chain is NOT verified here (GAPS-zoommer.md).
  if (typeof ap2.checkout_mandate !== "string" || !ap2.checkout_mandate.trim()) return fail("mandate_required", "ap2.checkout_mandate is required", "$.ap2.checkout_mandate");
  if (instruments.length !== 1) return fail("payment_failed", "Exactly one payment instrument is required", "$.payment.instruments");
  const inst = instruments[0]!;
  const token = ((inst.credential ?? {}) as Json).token;
  if (typeof token !== "string" || !token.trim()) return fail("mandate_required", "payment.instruments[0].credential.token must carry the AP2 payment mandate", "$.payment.instruments[0].credential.token");
  if (typeof inst.handler_id !== "string" || !HANDLER_IDS().has(inst.handler_id)) return fail("payment_failed", `Unknown handler_id; use one of: ${[...HANDLER_IDS()].join(", ")}`, "$.payment.instruments[0].handler_id");

  const snap = await snapshotOf(c, ctx);
  const ev = evaluate(snap);
  if (ev.status !== "ready_for_complete") {
    c.status = ev.status;
    return checkoutResponse(c, ctx);
  }
  const expectedTotal = subtotalOf(ucpLineItems(snap.priced));

  // Create the Zoommer order through Zoommer's own routes, using the user's Zoommer cart; the cart is restored after.
  const z = new Zoommer(ctx.app, c.userId, ctx.lang);
  const created = await withUserLock(c.userId, async () => {
    const before = await z.call<{ items: { productId: number; quantity: number }[]; promoCode: string | null }>("GET", "/v1/Cart");
    const saved = before.json.items ?? [];
    const savedPromo = before.json.promoCode;
    try {
      await z.call("DELETE", "/v1/Cart");
      if (savedPromo) await z.call("POST", "/v1/PromoCodes/set?code=");
      for (const l of c.lines) {
        const r = await z.call("POST", "/v1/Cart", { productId: l.productId, quantity: l.quantity });
        if (r.status !== 200) return { error: r.json.error ?? `HTTP ${r.status}`, message: r.json.userMessage ?? "" };
      }
      const o = await z.call<{ orderId: number; amount: number }>("POST", "/v1/Orders/checkout", {
        deliveryType: "courier",
        addressId: snap.address!.id,
        paymentType: "card",
        recipientType: 0,
        recipientFirstName: snap.buyer.first_name,
        recipientLastName: snap.buyer.last_name,
        recipientPhoneNumber: snap.buyer.phone_number,
        comment: `UCP checkout ${c.id}`,
      });
      if (o.status !== 200) return { error: o.json.error ?? `HTTP ${o.status}`, message: o.json.userMessage ?? "" };
      if (tetri(o.json.amount) !== expectedTotal) {
        await z.call("PUT", `/v1/Orders/cancel?orderId=${o.json.orderId}`);
        return { error: "PRICE_CHANGED", message: `Zoommer order total ${o.json.amount} ₾ differs from the checkout total` };
      }
      return { orderId: o.json.orderId };
    } finally {
      await z.call("DELETE", "/v1/Cart");
      for (const i of saved) await z.call("POST", "/v1/Cart", { productId: i.productId, quantity: i.quantity });
      if (savedPromo) await z.call("POST", `/v1/PromoCodes/set?code=${encodeURIComponent(savedPromo)}`);
    }
  });
  if ("error" in created) {
    const code = created.error === "OUT_OF_STOCK" ? "out_of_stock" : created.error === "PRICE_CHANGED" ? "price_changed" : "payment_failed";
    if (code !== "payment_failed") c.status = "incomplete";
    return checkoutResponse(c, ctx, [{ type: "error", code, content: `Zoommer: ${created.error} ${created.message}`.trim(), severity: "recoverable" }]);
  }

  c.zoommerOrderId = created.orderId;
  c.checkoutMandate = ap2.checkout_mandate;
  c.paymentMandate = token;
  c.instrument = inst;
  c.status = "complete_in_progress";
  c.updatedAt = new Date().toISOString();
  frozen.set(c.id, snap);
  ucp.checkoutByOrder.set(created.orderId, c.id);
  logEvent("ucp", `UCP checkout ${c.id} → Zoommer order ${created.orderId} (PENDING_PAYMENT, ${expectedTotal / 100} ₾, handler ${inst.handler_id}); waiting for signed settlement`, { userId: c.userId, orderId: created.orderId });
  return checkoutResponse(c, ctx);
}

async function cancelCheckout(args: Json, ctx: ToolCtx) {
  const c = checkoutFor(args.id, ctx);
  if (!c) return errorResponse("not_found", `Checkout ${String(args.id)} not found`);
  if (c.status === "completed") return checkoutResponse(c, ctx, [{ type: "error", code: "invalid_state", content: "Checkout is completed; cancel the order instead", severity: "unrecoverable" }]);
  if (c.status !== "canceled") {
    if (!frozen.has(c.id)) frozen.set(c.id, await snapshotOf(c, ctx));
    if (c.zoommerOrderId != null) await new Zoommer(ctx.app, c.userId, ctx.lang).call("PUT", `/v1/Orders/cancel?orderId=${c.zoommerOrderId}`);
    c.status = "canceled";
    c.updatedAt = new Date().toISOString();
    logEvent("ucp", `UCP checkout ${c.id} canceled${c.zoommerOrderId != null ? ` (Zoommer order ${c.zoommerOrderId} cancelled)` : ""}`, { userId: c.userId });
  }
  return checkoutResponse(c, ctx);
}

// ---------------------------------------------------------------- order

async function getOrder(args: Json, ctx: ToolCtx) {
  const id = Number(String(args.id ?? "").replace(/^order_/, ""));
  if (!Number.isInteger(id)) return errorResponse("not_found", `Order ${String(args.id)} not found`);
  const r = await new Zoommer(ctx.app, ctx.userId, ctx.lang).call("GET", `/v1/Orders/get-order?orderId=${id}`);
  const o = db.orders.find((x) => x.id === id);
  if (r.status !== 200 || !o) return errorResponse("not_found", `Order ${String(args.id)} not found`);
  return buildUcpOrder(o);
}

// ---------------------------------------------------------------- registry

export interface ToolDef {
  name: string;
  /** Scope required (checkout/order tools); undefined = anonymous OK. */
  scope?: string;
  idempotent?: boolean;
  run: (args: Json, ctx: ToolCtx) => Promise<unknown>;
}

export const TOOLS: ToolDef[] = [
  { name: "search_catalog", run: searchCatalog },
  { name: "lookup_catalog", run: lookupCatalog },
  { name: "get_product", run: getProduct },
  { name: "create_cart", run: createCart },
  { name: "get_cart", run: getCart },
  { name: "update_cart", run: updateCart },
  { name: "cancel_cart", run: cancelCart, idempotent: true },
  { name: "create_checkout", run: createCheckout, scope: SCOPES.checkout },
  { name: "get_checkout", run: getCheckout, scope: SCOPES.checkout },
  { name: "update_checkout", run: (a, c) => withCheckoutLock(a.id, () => updateCheckout(a, c)), scope: SCOPES.checkout },
  { name: "complete_checkout", run: (a, c) => withCheckoutLock(a.id, () => completeCheckout(a, c)), scope: SCOPES.checkout, idempotent: true },
  { name: "cancel_checkout", run: (a, c) => withCheckoutLock(a.id, () => cancelCheckout(a, c)), scope: SCOPES.checkout, idempotent: true },
  { name: "get_order", run: getOrder, scope: SCOPES.orderRead },
];

/** Idempotency per UCP signatures.md: same key + same payload → stored response; different payload → conflict. */
export async function withIdempotency(tool: ToolDef, args: Json, ctx: ToolCtx, run: () => Promise<unknown>): Promise<unknown> {
  if (!tool.idempotent) return run();
  const key = ((args.meta ?? {}) as Json)["idempotency-key"];
  if (typeof key !== "string" || key.length < 16) throw new ProtocolError(-32602, `${tool.name} requires meta["idempotency-key"] (UUID)`);
  const { meta: _m, ...payload } = args;
  const hash = createHash("sha256").update(jcs(payload)).digest("hex");
  const slot = `${tool.name}|${ctx.userId ?? "anon"}|${key}`;
  const hit = ucp.idempotency.get(slot);
  if (hit) {
    if (hit.hash !== hash) throw new ProtocolError(-32000, "Idempotency key reused with a different payload", { code: "idempotency_conflict", http_status: 409 });
    return hit.response;
  }
  const running = inFlight.get(slot);
  if (running) {
    if (running.hash !== hash) throw new ProtocolError(-32000, "Idempotency key reused with a different payload", { code: "idempotency_conflict", http_status: 409 });
    return running.promise;
  }
  const promise = run();
  inFlight.set(slot, { hash, promise });
  try {
    const response = await promise;
    ucp.idempotency.set(slot, { hash, response, at: Date.now() });
    return response;
  } finally {
    inFlight.delete(slot);
  }
}
const inFlight = new Map<string, { hash: string; promise: Promise<unknown> }>();

export function resetToolState(): void {
  frozen.clear();
}

// Map store records to Zoommer-shaped response objects (see src/schemas/zoommer.ts).

import { db } from "../data/store.ts";
import { TBILISI_DELIVERY_MINUTES } from "../data/seed.ts";
import type { Address, Cart, Category, Lang, Order, Product } from "../types.ts";
import { BRANCHES } from "./places.ts";
import { promoDiscount } from "./orders.ts";
import { full } from "./shape.ts";
import { deliveryFeeFor, findProduct } from "./lookup.ts";
import { gel, sumGel } from "./money.ts";

export const ok = (userMessage: string | null = null) => ({
  httpStatusCode: 200,
  userMessage,
  developerMessage: null,
  success: true,
  errors: [] as string[],
});

const absolute = (base: string, path: string) => (path.startsWith("http") ? path : `${base}${path}`);

function category(id: number): Category | undefined {
  return db.categories.find((c) => c.id === id);
}

/** The category plus all its descendants. */
export function categoryAndChildren(id: number): number[] {
  const out = [id];
  for (const c of db.categories) if (c.parentId === id) out.push(...categoryAndChildren(c.id));
  return out;
}

function productCore(p: Product, lang: Lang, base: string, cartQty: number) {
  const cat = category(p.categoryId);
  const parent = cat?.parentId != null ? category(cat.parentId) : undefined;
  const discount = p.previousPrice != null && p.previousPrice > p.price ? gel(p.previousPrice - p.price) : 0;
  return full("ProductModel", {
    id: p.id,
    name: p.name[lang],
    barCode: p.barCode,
    price: p.price,
    previousPrice: p.previousPrice,
    hasDiscount: discount > 0,
    discountAmount: discount,
    discountPercent: discount > 0 && p.previousPrice ? Math.round((discount / p.previousPrice) * 100) : 0,
    imageUrl: absolute(base, p.images[0] ?? ""),
    categoryId: p.categoryId,
    categoryIds: parent ? [parent.id, p.categoryId] : [p.categoryId],
    categoryName: cat?.name[lang] ?? "",
    parentCategoryName: parent?.name[lang] ?? null,
    subCategoryId: parent ? p.categoryId : 0,
    onSale: discount > 0,
    brandName: p.brand,
    route: p.route,
    isInStock: p.quantity > 0,
    disableBuyButton: p.quantity <= 0,
    requestedQuantity: cartQty,
    isInCart: cartQty > 0,
    quantity: p.quantity,
    currency: "GEL" as const,
    sellType: "Piece",
    shopId: null,
    shopName: "Zoommer",
    images: p.images,
    releaseDate: p.releaseDate,
    categoryRoute: cat?.route ?? null,
    routeGe: p.route,
    routeEn: p.route,
    shareRoute: p.sourceUrl,
    h1: p.name[lang],
    metaTitle: p.name[lang],
    discountType: discount > 0 ? "Amount" : null,
    badges: discount > 0 ? [{ name: "BEST PRICE", imageUrl: null, description: null }] : [],
    labelText: discount > 0 ? "BEST PRICE" : null,
    priceDisplay: null,
    isTradeInEnabled: false,
    isFavorite: false,
    isPurchased: false,
    isKyosk: false,
    preOrder: null,
    breadcrumbs: [cat?.parentId != null ? category(cat.parentId)?.name[lang] : null, cat?.name[lang]].filter(Boolean),
    monthlyFrom: p.monthlyFrom,
    sourceUrl: p.sourceUrl,
  });
}

export function cartQtyLookup(userId: number | undefined): (productId: number) => number {
  const cart = userId != null ? db.carts.find((c) => c.userId === userId) : undefined;
  return (productId) => cart?.items.find((i) => i.productId === productId)?.quantity ?? 0;
}

export function productDashboardView(p: Product, lang: Lang, base: string, cartQty = 0) {
  return productCore(p, lang, base, cartQty);
}

export function productView(p: Product, lang: Lang, base: string, cartQty = 0) {
  let specId = 1;
  const specificationGroup = p.specs.map((g, gi) => ({
    id: gi + 1,
    groupName: g.group[lang],
    orderNo: gi + 1,
    specifications: g.items.map((s, si) => ({
      id: specId++,
      specificationGroupId: gi + 1,
      specificationName: s.name[lang],
      specificationMeaning: s.value[lang],
      orderNo: si + 1,
      isColor: s.name.en === "Color",
      isInProductPage: true,
      isMainSpecification: si < 3,
    })),
  }));
  const mainSpecification = specificationGroup
    .flatMap((g) => g.specifications)
    .filter((s) => s.isMainSpecification)
    .map((s) => ({ id: s.id, specificationName: s.specificationName, specificationMeaning: s.specificationMeaning, orderNo: s.orderNo }));
  const onSale = p.previousPrice != null && p.previousPrice > p.price;
  return {
    ...productCore(p, lang, base, cartQty),
    description: p.description[lang],
    images: p.images.map((i) => absolute(base, i)),
    specificationGroup,
    mainSpecification,
    salePrice: onSale ? p.price : null,
    translations: {
      ka: { name: p.name.ka, description: p.description.ka },
      en: { name: p.name.en, description: p.description.en },
      specs: p.specs,
    },
  };
}

export function categoryView(c: Category, lang: Lang) {
  return full("CategoryModel", categoryCore(c, lang));
}
function categoryCore(c: Category, lang: Lang) {
  const parent = c.parentId != null ? category(c.parentId) : undefined;
  const children = db.categories.filter((x) => x.parentId === c.id);
  const ids = new Set(categoryAndChildren(c.id));
  return {
    id: c.id,
    orderNo: c.orderNo,
    name: c.name[lang],
    parentCategoryId: c.parentId,
    parentCategoryName: parent?.name[lang] ?? null,
    isParentCategory: c.parentId == null,
    subCategoryIds: children.map((x) => x.id),
    route: c.route,
    productsCount: db.products.filter((p) => ids.has(p.categoryId)).length,
  };
}

export function addressView(a: Address) {
  return {
    id: a.id,
    address: a.address,
    comment: a.comment,
    type: a.type,
    latitude: a.latitude,
    longitude: a.longitude,
    isMain: a.isMain,
    city: a.city,
    deliveryMinutes: TBILISI_DELIVERY_MINUTES,
    deliveryFee: deliveryFeeFor(a),
  };
}

export function cartView(cart: Cart, lang: Lang, base: string) {
  const items = cart.items.flatMap((i) => {
    const p = findProduct(i.productId);
    if (!p) return [];
    return [
      full("CartResponseItemModel", {
        productId: p.id,
        productName: p.name[lang],
        barCode: p.barCode,
        quantity: i.quantity,
        price: p.price,
        previousPrice: p.previousPrice,
        lineTotal: gel(p.price * i.quantity),
        imageUrl: absolute(base, p.images[0] ?? ""),
        inStock: p.quantity >= i.quantity,
        availableQuantity: p.quantity,
        isFullPayment: true,
        amountDueNow: gel(p.price * i.quantity),
        amountDueLater: 0,
        gifts: [],
      }),
    ];
  });
  const subtotal = sumGel(items.map((i) => i.lineTotal));
  const discount = promoDiscount(cart.promoCode, subtotal);
  return full("CartResponseModel", {
    ...ok(),
    cartId: cart.id,
    items,
    bundles: [],
    hasPreOrder: false,
    totalCount: items.reduce((n, i) => n + i.quantity, 0),
    totalPrice: subtotal,
    totalPreviousPrice: sumGel(items.map((i) => (i.previousPrice ?? i.price) * i.quantity)),
    amountDueNow: gel(subtotal - discount),
    amountDueLater: 0,
    promoCode: discount > 0 ? cart.promoCode : null,
    discount,
    currency: "GEL" as const,
  });
}

const LINE_STATUS: Record<Order["status"], string> = {
  PENDING_PAYMENT: "PENDING",
  PAYMENT_FAILED: "PENDING",
  PAID: "CONFIRMED",
  SHIPPED: "CONFIRMED",
  DELIVERED: "DELIVERED",
  RETURN_REQUESTED: "RETURN_REQUESTED",
  CANCELLED: "CANCELLED",
  REFUNDED: "RETURNED",
};

export function orderView(o: Order, lang: Lang, base: string) {
  const refunded = o.payment.refundedAmountGel ?? 0;
  const branch = o.branchId != null ? BRANCHES.find((b) => b.id === o.branchId) : undefined;
  const fee = { name: lang === "en" ? "Delivery" : "მიწოდება", amount: o.deliveryFee, description: null };
  return full("OrderResponseModel", {
    ...ok(),
    id: o.id,
    userId: o.userId,
    orderNo: o.orderNo,
    orderStatus: o.status,
    price: o.subtotal,
    deliveryPrice: o.deliveryFee,
    discount: o.discount,
    totalPrice: o.total,
    payedPrice: o.payment.paidAmountGel ?? 0,
    hasReturnedAmount: refunded > 0,
    returnedAmount: refunded,
    paymentType: o.payment.method,
    payedBy: o.payment.paidAt ? "flitt" : null,
    cardNumber: o.payment.maskedCard,
    cardType: o.payment.maskedCard ? "card" : null,
    shop: branch?.name ?? null,
    shopId: branch?.id ?? null,
    address: o.address?.address ?? branch?.name ?? null,
    addressComment: o.address?.comment ?? null,
    toLatitude: o.address?.latitude ?? null,
    toLongitude: o.address?.longitude ?? null,
    comment: o.comment,
    orderDetails: o.lines.map((l) =>
      full("OrderDetailModel", {
        id: l.id,
        productId: l.productId,
        product: l.name[lang],
        productImageUrl: absolute(base, l.imageUrl),
        barCode: l.barCode,
        quantity: l.quantity,
        price: l.unitPrice,
        fullPrice: gel(l.unitPrice * l.quantity),
        sellType: "Piece",
        status: LINE_STATUS[o.status],
        createDate: o.createdAt,
        canReturnProduct: ["PAID", "SHIPPED", "DELIVERED"].includes(o.status),
        isPreOrderItem: false,
      }),
    ),
    fees: [fee],
    createDate: o.createdAt,
    deliveryMin: TBILISI_DELIVERY_MINUTES,
    canCancelOrder: ["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID"].includes(o.status),
    canReturnOrder: ["PAID", "SHIPPED", "DELIVERED"].includes(o.status),
    isPreOrder: false,
    isAdditionalOrder: false,
    // [EXT] fields below are mock extensions (not in the Swagger model).
    currency: o.currency,
    deliveryType: o.deliveryType,
    branchId: o.branchId,
    promoCode: o.promoCode,
    recipient: o.recipient,
    payment: o.payment,
    statusHistory: o.history,
  });
}

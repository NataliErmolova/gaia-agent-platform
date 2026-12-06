// [ZOOMMER] Products & Categories — paths and params from zoommer-swagger.json.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import { db } from "../data/store.ts";
import { optionalAuth } from "../middleware/auth.ts";
import { ApiError } from "../lib/errors.ts";
import { findProduct } from "../lib/lookup.ts";
import { baseUrlOf, langOf } from "../lib/request.ts";
import { cartQtyLookup, categoryAndChildren, categoryView, ok, productDashboardView, productView } from "../lib/views.ts";
import { errorResponses } from "../schemas/zoommer.ts";
import { full } from "../lib/shape.ts";
import type { Lang, Product } from "../types.ts";

export const LangQuery = Type.Optional(
  Type.Union([Type.Literal("ka"), Type.Literal("en")], { description: "[EXT] not in Zoommer's Swagger (mock convenience): response language, or use Accept-Language. Default ka." }),
);

interface Filter {
  text?: string;
  categoryIds?: number[];
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  productIds?: number[];
}

const csvInts = (s?: string) =>
  s
    ?.split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

function matchesText(p: Product, text: string): boolean {
  const cat = db.categories.find((c) => c.id === p.categoryId);
  const hay = [p.name.ka, p.name.en, p.brand, p.barCode, p.route, cat?.name.ka, cat?.name.en].join(" ").toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function filterProducts(f: Filter): Product[] {
  const cats = f.categoryIds?.length ? new Set(f.categoryIds.flatMap(categoryAndChildren)) : undefined;
  return db.products.filter(
    (p) =>
      (!f.text || matchesText(p, f.text)) &&
      (!cats || cats.has(p.categoryId)) &&
      (f.minPrice == null || p.price >= f.minPrice) &&
      (f.maxPrice == null || p.price <= f.maxPrice) &&
      (f.inStock == null || (p.quantity > 0) === f.inStock) &&
      (!f.productIds?.length || f.productIds.includes(p.id)),
  );
}

function paginate<T>(items: T[], page = 1, limit = 20) {
  const start = (Math.max(1, page) - 1) * limit;
  return { slice: items.slice(start, start + limit), hasNextPage: start + limit < items.length };
}

function categoriesOf(products: Product[], lang: Lang) {
  const ids = [...new Set(products.map((p) => p.categoryId))];
  return ids.flatMap((id) => {
    const c = db.categories.find((x) => x.id === id);
    return c ? [{ id: c.id, name: c.name[lang], route: c.route }] : [];
  });
}

const InStockQuery = Type.Optional(Type.Boolean({ description: "[EXT] true = only in stock, false = only out of stock" }));

export const catalogRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook("preHandler", optionalAuth);

  app.get(
    "/v1/Products/v3",
    {
      schema: {
        tags: ["Products"],
        summary: "List / filter products",
        description: "Zoommer `GET /v1/Products/v3`. Supported: Name, CategoryId, Categories, MinPrice, MaxPrice, ProductIds, PriceAsc, NameAsc, Page, Limit; plus [EXT] InStock.",
        querystring: Type.Object({
          Name: Type.Optional(Type.String()),
          CategoryId: Type.Optional(Type.Integer()),
          Categories: Type.Optional(Type.String({ description: "Comma-separated category ids" })),
          MinPrice: Type.Optional(Type.Number()),
          MaxPrice: Type.Optional(Type.Number()),
          ProductIds: Type.Optional(Type.String({ description: "Comma-separated product ids" })),
          PriceAsc: Type.Optional(Type.Boolean()),
          NameAsc: Type.Optional(Type.Boolean()),
          Page: Type.Optional(Type.Integer({ minimum: 1 })),
          Limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          InStock: InStockQuery,
          lang: LangQuery,
        }),
        response: { 200: Type.Ref("SearchResponseModel"), ...errorResponses(400) },
      },
    },
    async (req) => {
      const q = req.query;
      const lang = langOf(req);
      let list = filterProducts({
        text: q.Name,
        categoryIds: [...(q.CategoryId ? [q.CategoryId] : []), ...(csvInts(q.Categories) ?? [])],
        minPrice: q.MinPrice,
        maxPrice: q.MaxPrice,
        inStock: q.InStock,
        productIds: csvInts(q.ProductIds),
      });
      if (q.PriceAsc != null) list = [...list].sort((a, b) => (q.PriceAsc ? a.price - b.price : b.price - a.price));
      else if (q.NameAsc != null) list = [...list].sort((a, b) => (q.NameAsc ? 1 : -1) * a.name[lang].localeCompare(b.name[lang]));
      const { slice } = paginate(list, q.Page, q.Limit);
      const qty = cartQtyLookup(req.userId);
      const cat = q.CategoryId ? db.categories.find((c) => c.id === q.CategoryId) : undefined;
      return full("SearchResponseModel", {
        products: slice.map((p) => productView(p, lang, baseUrlOf(req), qty(p.id))),
        categories: categoriesOf(list, lang).map((c) => ({ categoryId: c.id, name: c.name, route: c.route })),
        popularSearches: [],
        productsCount: list.length,
        categoryName: cat?.name[lang] ?? null,
        h1: cat?.name[lang] ?? null,
      });
    },
  );

  app.get(
    "/v1/Products/search",
    {
      schema: {
        tags: ["Products"],
        summary: "Full-text product search",
        description: "Zoommer `GET /v1/Products/search`. Text matches Georgian/English name, brand, barcode and category. [EXT] MinPrice, MaxPrice, CategoryId, InStock filters.",
        querystring: Type.Object({
          Text: Type.Optional(Type.String()),
          Categories: Type.Optional(Type.String({ description: "Comma-separated category ids" })),
          Page: Type.Optional(Type.Integer({ minimum: 1 })),
          Limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          CategoryId: Type.Optional(Type.Integer({ description: "[EXT]" })),
          MinPrice: Type.Optional(Type.Number({ description: "[EXT]" })),
          MaxPrice: Type.Optional(Type.Number({ description: "[EXT]" })),
          InStock: InStockQuery,
          lang: LangQuery,
        }),
        response: { 200: Type.Ref("ProductSearchResponseModel"), ...errorResponses(400) },
      },
    },
    async (req) => {
      const q = req.query;
      const lang = langOf(req);
      const list = filterProducts({
        text: q.Text,
        categoryIds: [...(q.CategoryId ? [q.CategoryId] : []), ...(csvInts(q.Categories) ?? [])],
        minPrice: q.MinPrice,
        maxPrice: q.MaxPrice,
        inStock: q.InStock,
      });
      const { slice, hasNextPage } = paginate(list, q.Page, q.Limit);
      const qty = cartQtyLookup(req.userId);
      return {
        ...ok(),
        products: slice.map((p) => productDashboardView(p, lang, baseUrlOf(req), qty(p.id))),
        categories: categoriesOf(list, lang).map(({ id, name }) => ({ id, name })),
        hasNextPage,
        totalProductsCount: list.length,
      };
    },
  );

  app.get(
    "/v1/Products/details",
    {
      schema: {
        tags: ["Products"],
        summary: "Product details",
        description: "Zoommer `GET /v1/Products/details?productId=` (or `?url=<route>`). [EXT] productId may also be a barCode/route string.",
        querystring: Type.Object({
          productId: Type.Optional(Type.Union([Type.Integer(), Type.String()])),
          url: Type.Optional(Type.String()),
          lang: LangQuery,
        }),
        response: { 200: Type.Ref("ProductResponseModel"), ...errorResponses(400, 404) },
      },
    },
    async (req) => {
      const ref = req.query.productId ?? req.query.url?.split("/").filter(Boolean).pop();
      if (ref == null || ref === "") throw new ApiError(400, "VALIDATION_ERROR", "productId or url is required");
      const p = findProduct(ref);
      if (!p) throw new ApiError(404, "NOT_FOUND", "Product not found", { productId: ref });
      return full("ProductResponseModel", {
        ...ok(),
        product: productView(p, langOf(req), baseUrlOf(req), cartQtyLookup(req.userId)(p.id)),
        // Branch names are real (scraped stock_branches); the stock model is ours.
        availabilityInStores: p.stockBranches.map((name) => ({ name, isAvailable: true })),
      });
    },
  );

  app.get(
    "/v1/Categories",
    {
      schema: {
        tags: ["Categories"],
        summary: "Flat category list",
        description: "Zoommer `GET /v1/Categories`. ShopId/ForMain/BrandId/geo params are accepted and ignored.",
        querystring: Type.Object({ lang: LangQuery }, { additionalProperties: true }),
        response: { 200: Type.Ref("CategoriesResponseModel") },
      },
    },
    async (req) => {
      const lang = langOf(req);
      const sorted = [...db.categories].sort((a, b) => (a.parentId ?? 0) - (b.parentId ?? 0) || a.orderNo - b.orderNo);
      return { categories: sorted.map((c) => categoryView(c, lang)) };
    },
  );

  app.get(
    "/v1/Categories/all-categories",
    {
      schema: {
        tags: ["Categories"],
        summary: "Category tree",
        description: "Zoommer `GET /v1/Categories/all-categories`: parents with childCategories.",
        querystring: Type.Object({ lang: LangQuery }),
        response: { 200: Type.Array(Type.Ref("GetAllParentCategoryResponseModel")) },
      },
    },
    async (req) => {
      const lang = langOf(req);
      const node = (c: (typeof db.categories)[number]) => ({ id: c.id, name: c.name[lang], orderNo: c.orderNo, url: c.route });
      return db.categories
        .filter((c) => c.parentId == null)
        .sort((a, b) => a.orderNo - b.orderNo)
        .map((c) => ({
          ...node(c),
          childCategories: db.categories.filter((x) => x.parentId === c.id).sort((a, b) => a.orderNo - b.orderNo).map(node),
        }));
    },
  );
};

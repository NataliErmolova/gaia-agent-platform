// [ZOOMMER] What the checkout page needs: Deliveries, Shops/branches, Shops/cities, Content/cities,
// PromoCodes check/set, Products/check-availability. Shapes from zoommer-swagger.json; values are assumptions.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import { ApiError } from "../lib/errors.ts";
import { cartOf, findProduct, getOrderForUser } from "../lib/lookup.ts";
import { PROMO_CODES } from "../lib/orders.ts";
import { BRANCHES, CITIES } from "../lib/places.ts";
import { baseUrlOf, langOf } from "../lib/request.ts";
import { full } from "../lib/shape.ts";
import { ok, productDashboardView } from "../lib/views.ts";
import { TBILISI_DELIVERY_FEE_GEL } from "../data/seed.ts";
import { authedUser, requireAuth } from "../middleware/auth.ts";

export const checkoutInfoRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.get("/v1/Deliveries", { schema: { tags: ["Deliveries"], summary: "Delivery options with time slots" } }, async () => [
    full("DeliveryModel", {
      id: 1,
      feeAmount: TBILISI_DELIVERY_FEE_GEL,
      orderNo: 1,
      type: "courier",
      title: "ადგილზე მომიტანეთ",
      description: "კურიერი მისამართზე",
      cityId: 1,
      scheduledTimeSlotModel: [
        full("ScheduledTimeSlotModel", { id: 1, timeString: "დღესვე 12:00 - 16:00", price: 0 }),
        full("ScheduledTimeSlotModel", { id: 2, timeString: "დღესვე 16:00 - 20:00", price: 0 }),
        full("ScheduledTimeSlotModel", { id: 3, timeString: "ხვალ 10:00 - 14:00", price: 0 }),
      ],
    }),
    full("DeliveryModel", { id: 2, feeAmount: 0, orderNo: 2, type: "pickup", title: "ჩემით წავიღებ", description: "ფილიალიდან გატანა", cityId: null, scheduledTimeSlotModel: [] }),
  ]);

  app.get(
    "/v1/Shops/branches",
    { schema: { tags: ["Shops"], summary: "Pickup branches", querystring: Type.Object({ Name: Type.Optional(Type.String()), City: Type.Optional(Type.String()) }) } },
    async (req) => {
      const { Name, City } = req.query;
      const branches = BRANCHES.filter((b) => (!Name || b.name.includes(Name)) && (!City || b.city === City)).map((b) =>
        full("BranchModel", { ...b, workingHours: b.workingHours.map((w) => full("WorkingHour", w)) }),
      );
      return full("BranchesResponseModel", { ...ok(), branches });
    },
  );

  app.get("/v1/Shops/cities", { schema: { tags: ["Shops"], summary: "Cities that have a branch" } }, async () =>
    full("BranchCitiesResponseModel", { ...ok(), cities: [...new Set(BRANCHES.map((b) => b.city))] }),
  );

  app.get("/v1/Content/cities", { schema: { tags: ["Content"], summary: "Delivery cities" } }, async () =>
    full("CitiesInfoResponseModel", { ...ok(), cities: CITIES.map((c) => full("CityInfoResponseModel", { ...c })) }),
  );

  app.get(
    "/v1/PromoCodes/check",
    { schema: { tags: ["PromoCodes"], summary: "Check a promo code", querystring: Type.Object({ code: Type.String(), orderId: Type.Optional(Type.Integer()) }) } },
    async (req) => {
      const p = PROMO_CODES[req.query.code.trim().toUpperCase()];
      if (!p) throw new ApiError(404, "PROMO_NOT_FOUND", "პრომო კოდი არ მოიძებნა");
      return full("CheckPromoCodeResponseModel", { ...ok(), ...p });
    },
  );

  app.post(
    "/v1/PromoCodes/set",
    { preHandler: requireAuth, schema: { tags: ["PromoCodes"], security: [{ bearerAuth: [] }], summary: "Apply a promo code to the cart (empty code removes it)", querystring: Type.Object({ code: Type.Optional(Type.String()) }) } },
    async (req) => {
      const code = (req.query.code ?? "").trim().toUpperCase();
      const cart = cartOf(authedUser(req).id);
      if (!code) {
        cart.promoCode = null;
        return full("BaseResponseModel", ok("Promo code removed"));
      }
      if (!PROMO_CODES[code]) throw new ApiError(404, "PROMO_NOT_FOUND", "პრომო კოდი არ მოიძებნა");
      cart.promoCode = code;
      return full("BaseResponseModel", ok("პრომო კოდი გააქტიურდა"));
    },
  );

  app.get(
    "/v1/Products/check-availability",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Products"],
        security: [{ bearerAuth: [] }],
        summary: "Are an order's products still available",
        querystring: Type.Object({ OrderId: Type.Integer(), Latitude: Type.Optional(Type.Number()), Longitude: Type.Optional(Type.Number()) }),
      },
    },
    async (req) => {
      const o = getOrderForUser(req.query.OrderId, authedUser(req).id);
      const lang = langOf(req);
      const base = baseUrlOf(req);
      const notAvailableOldProducts: number[] = [];
      const availableNewProducts: unknown[] = [];
      const partlyAvailableNewProducts: unknown[] = [];
      for (const l of o.lines) {
        const p = findProduct(l.productId);
        if (!p || p.quantity <= 0) notAvailableOldProducts.push(l.productId);
        else if (p.quantity < l.quantity) partlyAvailableNewProducts.push(productDashboardView(p, lang, base, l.quantity));
        else availableNewProducts.push(productDashboardView(p, lang, base, l.quantity));
      }
      return full("CheckProductsAvailabilityResponse", { ...ok(), availableShopId: null, notAvailableOldProducts, partlyAvailableNewProducts, availableNewProducts });
    },
  );
};

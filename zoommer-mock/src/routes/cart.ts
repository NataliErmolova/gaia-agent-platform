// [ZOOMMER] Cart. One cart per user (JWT). Zoommer has no separate update/remove endpoint:
// POST /v1/Cart sets the line to `quantity`, and quantity 0 removes it.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import type { FastifyRequest } from "fastify";
import { Type } from "typebox";
import { cartOf } from "../lib/lookup.ts";
import { setCartQuantity } from "../lib/orders.ts";
import { baseUrlOf, langOf } from "../lib/request.ts";
import { cartView, ok } from "../lib/views.ts";
import { authedUser, requireAuth } from "../middleware/auth.ts";
import { AddCartItemRequestModel, errorResponses } from "../schemas/zoommer.ts";
import { LangQuery } from "./catalog.ts";

const secured = { security: [{ bearerAuth: [] }], tags: ["Cart"] };
const CartQuery = Type.Object({ cartId: Type.Optional(Type.Integer({ description: "Ignored: the cart is taken from the JWT" })), lang: LangQuery });

export const cartRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook("preHandler", requireAuth);

  app.get(
    "/v1/Cart",
    {
      schema: {
        ...secured,
        summary: "Current cart with subtotal, delivery fee and total (GEL)",
        querystring: CartQuery,
        response: { 200: Type.Ref("CartResponseModel"), ...errorResponses(401) },
      },
    },
    async (req) => cartView(cartOf(authedUser(req).id), langOf(req), baseUrlOf(req)),
  );

  app.post(
    "/v1/Cart",
    {
      schema: {
        ...secured,
        summary: "Add / update / remove a cart line",
        description:
          "Zoommer `POST /v1/Cart`. Sets the product's quantity in the cart (0 removes it). Returns 409 OUT_OF_STOCK if stock is lower than the requested quantity.",
        querystring: Type.Object({ lang: LangQuery }),
        body: AddCartItemRequestModel,
        response: { 200: Type.Ref("AddCartItemResponseModel"), ...errorResponses(400, 401, 404, 409) },
      },
    },
    async (req) => {
      const { cart, product } = setCartQuantity(authedUser(req).id, req.body.productId, req.body.quantity);
      const view = cartView(cart, langOf(req), baseUrlOf(req));
      return { ...ok(req.body.quantity === 0 ? "Removed from cart" : "Cart updated"), cartId: cart.id, isInCart: cart.items.some((i) => i.productId === product.id), cart: view };
    },
  );

  const clear = {
    schema: {
      ...secured,
      summary: "Clear the cart",
      querystring: CartQuery,
      response: { 200: Type.Ref("CartResponseModel"), ...errorResponses(401) },
    },
  };
  const clearHandler = async (req: FastifyRequest) => {
    const cart = cartOf(authedUser(req).id);
    cart.items = [];
    return cartView(cart, langOf(req), baseUrlOf(req));
  };
  app.delete("/v1/Cart", clear, clearHandler);
  app.post("/v1/Cart/delete-post", { schema: { ...clear.schema, summary: "Clear the cart (POST alias)" } }, clearHandler);
};

// Health check, placeholder product images (so the mock needs no external CDN), and / -> /docs.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import { db } from "../data/store.ts";

const startedAt = Date.now();
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const systemRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.get("/", { schema: { hide: true } }, async (_req, reply) => reply.redirect("/shop"));

  app.get(
    "/health",
    {
      schema: {
        tags: ["System"],
        summary: "Liveness + store counts",
        response: {
          200: Type.Object({
            status: Type.Literal("ok"),
            uptimeSeconds: Type.Integer(),
            products: Type.Integer(),
            users: Type.Integer(),
            orders: Type.Integer(),
          }),
        },
      },
    },
    async () => ({
      status: "ok" as const,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      products: db.products.length,
      users: db.users.length,
      orders: db.orders.length,
    }),
  );

};

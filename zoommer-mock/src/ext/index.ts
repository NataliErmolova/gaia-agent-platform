// [EXTENSION] Gaps Zoommer would have to add for agent payments (contract §5, §6; GAPS-zoommer.md):
// signed settlement / refund sync from the control plane, order webhooks to the platform, x402 verified stock.
import type { FastifyPluginAsync } from "fastify";
import { settlementRoutes } from "./settlement.ts";
import { x402Routes } from "./x402.ts";
import "./webhooks.ts"; // registers the order-status listener

export const extRoutes: FastifyPluginAsync = async (app) => {
  await app.register(settlementRoutes);
  await app.register(x402Routes);
};

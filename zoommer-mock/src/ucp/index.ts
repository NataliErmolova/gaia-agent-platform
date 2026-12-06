// UCP business layer: profile + ge.zoommer extension schemas, and the MCP endpoint.
import type { FastifyPluginAsync } from "fastify";
import { mcpRoutes } from "./mcp.ts";
import { profileRoutes } from "./profile.ts";

export const ucpRoutes: FastifyPluginAsync = async (app) => {
  await app.register(profileRoutes);
  await app.register(mcpRoutes);
};

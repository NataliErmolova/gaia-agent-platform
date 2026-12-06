// POST /ucp/mcp — UCP shopping service over MCP streamable HTTP, stateless, JSON responses (no SSE).
// Low-level MCP Server so the raw UCP schemas (bundled from the pinned 2026-08-25 sources) are the tools'
// inputSchema/outputSchema. Identity: OAuth bearer from /oauth/token (src/oauth). Checkout + order tools
// require it (HTTP 401 + WWW-Authenticate before MCP is even parsed); catalog + cart are anonymous OK.

import { readFileSync } from "node:fs";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { config } from "../config.ts";
import { onReset } from "../data/store.ts";
import { verifyAccessToken } from "../oauth/index.ts";
import { getPlatformProfile, profileOriginAllowed } from "./platform.ts";
import { UCP_VERSION } from "./profile.ts";
import { errorResponse, ProtocolError, resetToolState, TOOLS, withIdempotency, type ToolCtx } from "./tools.ts";

onReset(resetToolState);

const S = JSON.parse(readFileSync(new URL("./tool-schemas.json", import.meta.url), "utf8")) as Record<string, Record<string, unknown>>;
const meta = (needsKey: boolean) => (needsKey ? { ...S.meta, required: ["ucp-agent", "idempotency-key"] } : S.meta);
const out = (schema: string) => ({ type: "object" as const, anyOf: [S[schema], S.error_response] });
const input = (props: Record<string, unknown>, required: string[]) => ({ type: "object" as const, properties: props, required });
const ID = { type: "string" };

const TOOL_LIST = [
  { name: "search_catalog", description: "Search Zoommer's catalog (UCP dev.ucp.shopping.catalog.search). Prices in tetri (GEL minor units).", inputSchema: input({ meta: meta(false), catalog: S.search_request }, ["meta", "catalog"]), outputSchema: out("search_response") },
  { name: "lookup_catalog", description: "Look up Zoommer products by id (UCP catalog.lookup).", inputSchema: input({ meta: meta(false), catalog: S.lookup_request }, ["meta", "catalog"]), outputSchema: out("lookup_response") },
  { name: "get_product", description: "One Zoommer product with full detail (UCP catalog.lookup).", inputSchema: input({ meta: meta(false), catalog: S.get_product_request }, ["meta", "catalog"]), outputSchema: out("get_product_response") },
  { name: "create_cart", description: "Create a cart (anonymous guest cart, or the linked user's).", inputSchema: input({ meta: meta(false), cart: S.cart_create }, ["meta", "cart"]), outputSchema: out("cart_response") },
  { name: "get_cart", description: "Get a cart.", inputSchema: input({ meta: meta(false), id: ID }, ["meta", "id"]), outputSchema: out("cart_response") },
  { name: "update_cart", description: "Replace a cart's contents (full replacement).", inputSchema: input({ meta: meta(false), id: ID, cart: S.cart_update }, ["meta", "id", "cart"]), outputSchema: out("cart_response") },
  { name: "cancel_cart", description: "Cancel a cart.", inputSchema: input({ meta: meta(true), id: ID }, ["meta", "id"]), outputSchema: out("cart_response") },
  { name: "create_checkout", description: "Create a checkout from line_items or cart_id. Requires a linked Zoommer account (scope dev.ucp.shopping.checkout:manage). Buyer and delivery address come from the account.", inputSchema: input({ meta: meta(false), checkout: S.checkout_create }, ["meta", "checkout"]), outputSchema: out("checkout_response") },
  { name: "get_checkout", description: "Get a checkout session.", inputSchema: input({ meta: meta(false), id: ID }, ["meta", "id"]), outputSchema: out("checkout_response") },
  { name: "update_checkout", description: "Update a checkout (full replacement of line_items/buyer).", inputSchema: input({ meta: meta(false), id: ID, checkout: S.checkout_update }, ["meta", "id", "checkout"]), outputSchema: out("checkout_response") },
  { name: "complete_checkout", description: "Place the order: needs ap2.checkout_mandate and one payment instrument whose credential.token is the AP2 payment mandate. Returns complete_in_progress; the order is paid by the signed settlement.", inputSchema: input({ meta: meta(true), id: ID, checkout: S.checkout_complete }, ["meta", "id", "checkout"]), outputSchema: out("checkout_response") },
  { name: "cancel_checkout", description: "Cancel a checkout session.", inputSchema: input({ meta: meta(true), id: ID }, ["meta", "id"]), outputSchema: out("checkout_response") },
  { name: "get_order", description: "Full UCP Order snapshot (scope dev.ucp.shopping.order:read).", inputSchema: input({ meta: meta(false), id: { type: "string", description: "The unique identifier of the order." } }, ["meta", "id"]), outputSchema: out("order_response") },
];

interface Auth {
  userId: number | null;
  scopes: string[];
  tokenSent: boolean;
  tokenValid: boolean;
}

function readAuth(header: string | undefined): Auth {
  const token = header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return { userId: null, scopes: [], tokenSent: false, tokenValid: false };
  const r = verifyAccessToken(token);
  return r.ok ? { userId: r.userId, scopes: r.scopes, tokenSent: true, tokenValid: true } : { userId: null, scopes: [], tokenSent: true, tokenValid: false };
}

const challenge = (extra = "") => `Bearer realm="${config.publicBase}"${extra}, resource_metadata="${config.publicBase}/.well-known/oauth-protected-resource"`;

function deny(reply: FastifyReply, auth: Auth, scope: string) {
  if (!auth.tokenValid) {
    reply.code(401).header("WWW-Authenticate", challenge(auth.tokenSent ? `, error="invalid_token", error_description="The access token is invalid, expired or revoked"` : ""));
    return errorResponse("identity_required", "შედით Zoommer ანგარიშით / Link your Zoommer account to use checkout and orders.", "requires_buyer_review");
  }
  reply.code(403).header("WWW-Authenticate", challenge(`, error="insufficient_scope", scope="${scope}"`));
  return errorResponse("insufficient_scope", `This operation requires scopes: ${scope}`, "requires_buyer_review");
}

async function negotiate(profileUrl: string, log: FastifyInstance["log"]): Promise<Set<string> | null> {
  if (!profileOriginAllowed(profileUrl)) {
    log.warn({ profileUrl }, "UCP: platform profile origin not in allowlist; not fetched, no negotiation");
    return null;
  }
  const p = await getPlatformProfile(profileUrl);
  if (!p.profile) {
    log.warn({ profileUrl, error: p.error }, "UCP: platform profile unreachable; continuing without negotiation");
    return null;
  }
  const v = p.profile.ucp?.version;
  if (v && v !== UCP_VERSION) throw new ProtocolError(-32001, `Platform UCP version ${v} not supported (business supports ${UCP_VERSION})`, { code: "version_unsupported" });
  return new Set(Object.keys(p.profile.ucp?.capabilities ?? {}));
}

function makeServer(app: FastifyInstance, auth: Auth, lang: "ka" | "en") {
  const server = new Server({ name: "zoommer-ucp", version: "0.2.0" }, { capabilities: { tools: {} }, instructions: `Zoommer (zoommer.ge mock) UCP ${UCP_VERSION} shopping service. Every call needs arguments.meta["ucp-agent"].profile.` });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOL_LIST }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = TOOLS.find((t) => t.name === req.params.name);
    if (!tool) throw new McpError(ErrorCode.MethodNotFound, `Unknown tool ${req.params.name}`);
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;
    // Authorization is enforced here, per call, as well as in the HTTP pre-check (which only sees single requests).
    if (tool.scope && !(auth.tokenValid && auth.scopes.includes(tool.scope))) {
      const why = auth.tokenValid ? `insufficient_scope: requires ${tool.scope}` : "identity_required: link a Zoommer account (OAuth bearer token)";
      throw new McpError(-32001, why, { code: auth.tokenValid ? "insufficient_scope" : "identity_required" });
    }
    try {
      const m = (args.meta ?? {}) as Record<string, unknown>;
      const profile = ((m["ucp-agent"] ?? {}) as Record<string, unknown>).profile;
      if (typeof profile !== "string" || !/^https?:\/\//.test(profile)) {
        throw new ProtocolError(-32001, 'meta["ucp-agent"].profile (platform profile URL) is required', { code: "invalid_profile_url" });
      }
      if (args.id !== undefined && typeof args.id !== "string") throw new ProtocolError(-32602, "id must be a string");
      for (const k of ["checkout", "cart"]) if (args[k] && typeof args[k] === "object" && "id" in (args[k] as object)) throw new ProtocolError(-32602, `${k} payload MUST NOT contain id (use top-level id)`);
      const ctx: ToolCtx = { app, userId: auth.userId, scopes: auth.scopes, lang, profileUrl: profile, platformCaps: await negotiate(profile, app.log) };
      const result = await withIdempotency(tool, args, ctx, () => tool.run(args, ctx));
      return { structuredContent: result as Record<string, unknown>, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (e) {
      if (e instanceof ProtocolError) throw new McpError(e.code, e.message, e.data);
      app.log.error(e, `UCP tool ${tool.name} failed`);
      throw new McpError(-32000, `Internal error in ${tool.name}: ${(e as Error).message}`);
    }
  });
  return server;
}

export const mcpRoutes: FastifyPluginAsync = async (app) => {
  app.post("/ucp/mcp", { schema: { hide: true } }, async (req, reply) => {
    const body = req.body as { method?: string; id?: unknown; params?: { name?: string } } | undefined;
    const auth = readAuth(req.headers.authorization);
    if (Array.isArray(req.body)) {
      return reply.code(400).send({ jsonrpc: "2.0", error: { code: -32600, message: "JSON-RPC batch requests are not supported; send one request per POST" }, id: null });
    }
    if (body?.method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === body.params?.name);
      if (tool?.scope && !(auth.tokenValid && auth.scopes.includes(tool.scope))) return deny(reply, auth, tool.scope);
    }
    const lang = String(req.headers["accept-language"] ?? "").toLowerCase().startsWith("en") ? "en" : "ka";
    const server = makeServer(app, auth, lang);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack();
    reply.raw.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });
  const notAllowed = async (_req: unknown, reply: FastifyReply) => reply.code(405).header("Allow", "POST").send({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server: POST only)" }, id: null });
  app.get("/ucp/mcp", { schema: { hide: true } }, notAllowed);
  app.delete("/ucp/mcp", { schema: { hide: true } }, notAllowed);
};

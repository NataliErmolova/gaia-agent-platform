// Builds the Fastify app (no listening), so the server and the smoke test share one setup.

import { registerShopFeed } from "./lib/shopFeed.ts";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify, { type FastifyError } from "fastify";
import { config } from "./config.ts";
import { ApiError, errorBody } from "./lib/errors.ts";
import { logEvent } from "./lib/events.ts";
import { authRoutes } from "./routes/auth.ts";
import { cartRoutes } from "./routes/cart.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { demoAdminRoutes } from "./routes/demoAdmin.ts";
import { checkoutInfoRoutes } from "./routes/checkoutInfo.ts";
import { paymentRoutes } from "./routes/payments.ts";
import { orderRoutes } from "./routes/orders.ts";
import { systemRoutes } from "./routes/system.ts";
import { userRoutes } from "./routes/users.ts";
import { sharedSchemas } from "./schemas/zoommer.ts";
import { ucpRoutes } from "./ucp/index.ts";
import { oauthRoutes } from "./oauth/index.ts";
import { extRoutes } from "./ext/index.ts";

export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: config.logLevel,
            // Human-readable logs in a terminal; JSON when piped (containers, log shippers).
            ...(process.stdout.isTTY ? { transport: { target: "pino-pretty", options: { ignore: "pid,hostname", translateTime: "HH:MM:ss" } } } : {}),
          },
    routerOptions: { caseSensitive: false, ignoreTrailingSlash: true },
    ajv: { customOptions: { removeAdditional: false, coerceTypes: true, useDefaults: true } },
  }).withTypeProvider<TypeBoxTypeProvider>();

  // Responses carry the full Zoommer Swagger field sets (lib/shape.ts); don't let response schemas strip them.
  app.addHook("onRoute", (r) => {
    if (r.schema) delete (r.schema as { response?: unknown }).response;
  });
  // Flitt posts the shopper back to response_url as an HTML form.
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => {
    const text = (Buffer.isBuffer(body) ? body : Buffer.from(body)).toString("utf8").replace(/^\uFEFF/, "");
    if (text.trim() === "") return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new ApiError(400, "INVALID_JSON", "Request body is not valid JSON"), undefined);
    }
  });

  // ASP.NET binds query parameters case-insensitively (?name= works like ?Name=); do the same.
  app.addHook("preValidation", async (req) => {
    const props = (req.routeOptions.schema?.querystring as { properties?: Record<string, unknown> } | undefined)?.properties;
    const q = req.query as Record<string, unknown> | undefined;
    if (!props || !q) return;
    const canonical = new Map(Object.keys(props).map((k) => [k.toLowerCase(), k]));
    for (const key of Object.keys(q)) {
      const target = canonical.get(key.toLowerCase());
      if (target && target !== key && !(target in q)) {
        q[target] = q[key];
        delete q[key];
      }
    }
  });

  registerShopFeed(app);

  // Every state-changing shop/settlement call goes to the admin activity log (reads are skipped: the UIs poll).
  app.addHook("onResponse", async (req, reply) => {
    const path = req.url.split("?")[0] ?? "";
    if (req.method === "GET" || req.method === "OPTIONS" || !/^\/(v1|demo-admin)\//i.test(path)) return;
    const who = req.userId != null ? `user ${req.userId}` : path.startsWith("/demo-admin") ? "admin" : "anonymous";
    const status = reply.statusCode;
    const err = status >= 400 ? (reply as unknown as { errorCode?: string }).errorCode : undefined;
    logEvent("api", `${req.method} ${req.url} → ${status}${err ? ` ${err}` : ""} (${who})`, { ok: status < 400, ...(req.userId != null ? { userId: req.userId } : {}) });
  });

  app.setErrorHandler((err: FastifyError | ApiError, req, reply) => {
    if (err instanceof ApiError) (reply as unknown as { errorCode?: string }).errorCode = err.code;
    if (err instanceof ApiError) return reply.status(err.statusCode).send(errorBody(err.statusCode, err.code, err.message, err.extra));
    if ((err as FastifyError).validation) return reply.status(400).send(errorBody(400, "VALIDATION_ERROR", err.message));
    const status = (err as FastifyError).statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.status(status).send(errorBody(status, status >= 500 ? "INTERNAL_ERROR" : (err as FastifyError).code ?? "BAD_REQUEST", err.message));
  });
  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send(errorBody(404, "ROUTE_NOT_FOUND", `No route ${req.method} ${req.url} (see /docs)`)),
  );

  await app.register(cors, { origin: "*", exposedHeaders: ["Idempotent-Replay"] });

  for (const s of sharedSchemas) app.addSchema(s);

  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: {
        title: "Zoommer Mock API",
        version: "0.1.0",
        description: [
          "Mock of Zoommer's e-commerce API (paths, params and field names from the real Swagger, zoommer-swagger.json). Data is simulated except the catalog (scraped zoommer.ge phones).",
          "",
          "Payments are real Flitt sandbox payments: `POST /v1/Payments/start` returns payRedirectUrl (Flitt page); the bank returns to `/v1/Payments/result/{paymentId}/{success}`, which re-reads Flitt status.",
          "",
          "Login: `POST /v1/Users/generate-and-send-otp {address:\"+995555123456\"}` (random 6-digit OTP, sent as SMS through the mock gateway; the website login response also returns it as [MOCK] `demoOtp`) then `POST /v1/Account/login {username:\"+995555123456\", code:\"<otp>\"}`; use the accessToken as Bearer.",
          "",
          "Agent layer (ours, not in the Zoommer Swagger): UCP business profile `/.well-known/ucp`, UCP MCP endpoint `POST /ucp/mcp`, OAuth 2.0 AS `/.well-known/oauth-authorization-server` (identity linking over the phone OTP), extensions `/ext/*`.",
        ].join("\n"),
      },
      components: {
        securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
      },
      tags: [
        { name: "Account", description: "[ZOOMMER] OTP login and tokens" },
        { name: "Users", description: "[ZOOMMER] Profile" },
        { name: "Address", description: "[ZOOMMER] Delivery addresses" },
        { name: "Products", description: "[ZOOMMER] Catalog" },
        { name: "Categories", description: "[ZOOMMER] Categories" },
        { name: "Cart", description: "[ZOOMMER] Cart (JWT)" },
        { name: "Orders", description: "[ZOOMMER] Orders (JWT)" },
        { name: "Payments", description: "[ZOOMMER] Card payments via Flitt" },
        { name: "Deliveries", description: "[ZOOMMER] Delivery options" },
        { name: "Shops", description: "[ZOOMMER] Branches" },
        { name: "Content", description: "[ZOOMMER] Cities" },
        { name: "PromoCodes", description: "[ZOOMMER] Promo codes" },
        { name: "ADMIN", description: "Demo back-office (not in the Zoommer Swagger)" },
        { name: "System", description: "Health" },
      ],
    },
    refResolver: { buildLocalReference: (json, _base, _frag, i) => (typeof json.$id === "string" ? json.$id : `def-${i}`) },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  // Browser UIs: /shop (storefront) and /admin (demo control panel). Plain HTML + JS, no build step.
  await app.register(fastifyStatic, { root: fileURLToPath(new URL("../public", import.meta.url)), prefix: "/ui/" });
  app.get("/shop", { schema: { hide: true } }, (_req, reply) => reply.sendFile("shop.html"));
  // Assistant modal config for the shop: only a port and an optional public URL, never a control-plane token.
  app.get("/shop/assistant-config.json", { schema: { hide: true } }, (_req, reply) =>
    reply.header("cache-control", "no-store").send({ cpPort: config.cpPort, cpPublicUrl: config.cpPublicUrl, path: "/w/assistant" }),
  );
  app.get("/admin", { schema: { hide: true } }, (_req, reply) => reply.sendFile("admin.html"));

  await app.register(systemRoutes);
  await app.register(catalogRoutes);
  await app.register(authRoutes);
  await app.register(userRoutes);
  await app.register(cartRoutes);
  await app.register(orderRoutes);
  await app.register(paymentRoutes);
  await app.register(checkoutInfoRoutes);
  await app.register(demoAdminRoutes);
  // Agent layer: UCP business profile + MCP endpoint (ours, thin adapter), OAuth AS over Zoommer OTP, extensions (/ext/*).
  await app.register(ucpRoutes);
  await app.register(oauthRoutes);
  await app.register(extRoutes);

  return app;
}

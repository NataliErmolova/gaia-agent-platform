// UCP business profile (/.well-known/ucp), capability metadata and our own ge.zoommer.* extension schemas.

import { readFileSync } from "node:fs";
import type { FastifyPluginAsync } from "fastify";
import { config } from "../config.ts";
import { publicJwk } from "./keys.ts";

export const UCP_VERSION = "2026-08-25";
const SPEC = `https://ucp.dev/${UCP_VERSION}/specification`;
const SCHEMAS = `https://ucp.dev/${UCP_VERSION}/schemas`;
/** Our extensions' own version (they are not released by ucp.dev). */
export const ZOOMMER_EXT_VERSION = "2026-12-05";

/** Solana devnet constants from app/docs/CONTRACT.md §5. */
export const SOLANA = {
  network: "solana-devnet",
  mint: process.env.SOLANA_MINT || "9WUQzaBF7nebQ71GVwcCZMJfPpt9dXuXhyv4WVZgUuGn",
  decimals: 2,
  merchant: process.env.SOLANA_MERCHANT || "CqZnJkXS75RYVQTNqDAoP6rN7xCWdF5MQ9FRCSqeDU7F",
  escrow: process.env.SOLANA_ESCROW || "J4mygxeK67wMDQELy9L8ssJsaDySnTm9Q92gDVvi1hnR",   // override only for the isolated e2e stack
};

const CAPS: Record<string, { spec: string; schema: string; extends?: string }> = {
  "dev.ucp.shopping.catalog.search": { spec: `${SPEC}/shopping/catalog/search`, schema: `${SCHEMAS}/shopping/catalog_search.json` },
  "dev.ucp.shopping.catalog.lookup": { spec: `${SPEC}/shopping/catalog/lookup`, schema: `${SCHEMAS}/shopping/catalog_lookup.json` },
  "dev.ucp.shopping.cart": { spec: `${SPEC}/shopping/cart`, schema: `${SCHEMAS}/shopping/cart.json` },
  "dev.ucp.shopping.checkout": { spec: `${SPEC}/shopping/checkout`, schema: `${SCHEMAS}/shopping/checkout.json` },
  "dev.ucp.shopping.fulfillment": { spec: `${SPEC}/shopping/extensions/fulfillment`, schema: `${SCHEMAS}/shopping/fulfillment.json`, extends: "dev.ucp.shopping.checkout" },
  "dev.ucp.shopping.order": { spec: `${SPEC}/shopping/order`, schema: `${SCHEMAS}/shopping/order.json` },
  "dev.ucp.common.identity_linking": { spec: `${SPEC}/common/identity-linking`, schema: `${SCHEMAS}/common/identity_linking.json` },
  "dev.ucp.common.payment.ap2_mandate": { spec: `${SPEC}/payment/extensions/ap2-mandates`, schema: `${SCHEMAS}/common/payment_ap2_mandate.json`, extends: "dev.ucp.shopping.checkout" },
};

/** Capability entry as echoed in responses (version + spec + schema so payloads are self-describing). */
export function capabilityEntry(name: keyof typeof CAPS | string) {
  const c = CAPS[name];
  return { version: UCP_VERSION, ...(c ? { spec: c.spec, schema: c.schema, ...(c.extends ? { extends: c.extends } : {}) } : {}) };
}

/** UCP scopes (identity-linking 2026-08-25: checkout/index.md#scopes, order/index.md#scopes). */
export const SCOPES = {
  checkout: "dev.ucp.shopping.checkout:manage",
  orderRead: "dev.ucp.shopping.order:read",
} as const;
export const SCOPES_SUPPORTED = [SCOPES.checkout, SCOPES.orderRead];

/**
 * Namespace authority binding (UCP overview "Authority Binding"): a `ge.zoommer.*` schema/spec URL MUST be https on
 * zoommer.ge. Those are the canonical URLs we advertise; this mock cannot serve zoommer.ge, so it serves identical
 * copies at <publicBase>/ucp/schemas/<name>.json and <publicBase>/ucp/specs/<name> (DECISIONS-zoommer.md).
 */
export const SCHEMA_AUTHORITY = (process.env.ZOOMMER_SCHEMA_AUTHORITY ?? "https://zoommer.ge").replace(/\/$/, "");
const extSchemaUrl = (name: string) => `${SCHEMA_AUTHORITY}/ucp/schemas/${name}.json`;
const extSpecUrl = (name: string) => `${SCHEMA_AUTHORITY}/ucp/specs/${name}`;
const fill = (raw: string) => raw.replaceAll("{{BASE}}/ucp/schemas/", `${SCHEMA_AUTHORITY}/ucp/schemas/`).replaceAll("{{BASE}}", config.publicBase);

export function paymentHandlers() {
  return {
    "ge.zoommer.payment.flitt_card": [
      {
        id: "flitt_card",
        version: ZOOMMER_EXT_VERSION,
        spec: extSpecUrl("ge.zoommer.payment.flitt_card"),
        schema: extSchemaUrl("ge.zoommer.payment.flitt_card"),
        available_instruments: [{ type: "card" }],
        config: {
          psp: "flitt",
          environment: "sandbox",
          merchant_id: "1549901",
          currency: "GEL",
          flow: "control_plane_preauth_then_settlement",
          settlement_endpoint: `${config.publicBase}/ext/agent-payments/settlement`,
        },
      },
    ],
    "ge.zoommer.payment.solana_tgel": [
      {
        id: "solana_tgel",
        version: ZOOMMER_EXT_VERSION,
        spec: extSpecUrl("ge.zoommer.payment.solana_tgel"),
        schema: extSchemaUrl("ge.zoommer.payment.solana_tgel"),
        available_instruments: [{ type: "spl_token_transfer" }],
        config: {
          network: SOLANA.network,
          mint: SOLANA.mint,
          decimals: SOLANA.decimals,
          pay_to: SOLANA.merchant,
          escrow: SOLANA.escrow,
          settlement_endpoint: `${config.publicBase}/ext/agent-payments/settlement`,
        },
      },
    ],
  };
}

export function businessProfile() {
  const cap = (name: string, extra: Record<string, unknown> = {}) => [{ ...capabilityEntry(name), ...extra }];
  return {
    ucp: {
      version: UCP_VERSION,
      services: {
        "dev.ucp.shopping": [
          {
            version: UCP_VERSION,
            spec: `${SPEC}/overview`,
            transport: "mcp",
            schema: `https://ucp.dev/${UCP_VERSION}/services/shopping/mcp.openrpc.json`,
            endpoint: `${config.publicBase}/ucp/mcp`,
          },
        ],
      },
      capabilities: {
        "dev.ucp.shopping.catalog.search": cap("dev.ucp.shopping.catalog.search"),
        "dev.ucp.shopping.catalog.lookup": cap("dev.ucp.shopping.catalog.lookup"),
        "dev.ucp.shopping.cart": cap("dev.ucp.shopping.cart"),
        "dev.ucp.shopping.checkout": cap("dev.ucp.shopping.checkout"),
        "dev.ucp.shopping.fulfillment": cap("dev.ucp.shopping.fulfillment"),
        "dev.ucp.shopping.order": cap("dev.ucp.shopping.order"),
        "dev.ucp.common.identity_linking": cap("dev.ucp.common.identity_linking", {
          config: {
            scopes: {
              [SCOPES.checkout]: { description: { plain: "შეკვეთის გაფორმება თქვენი Zoommer ანგარიშით / Place orders with your Zoommer account" } },
              [SCOPES.orderRead]: { description: { plain: "შეკვეთების ნახვა / View your Zoommer orders" } },
            },
          },
        }),
        "dev.ucp.common.payment.ap2_mandate": cap("dev.ucp.common.payment.ap2_mandate", { config: { vp_formats_supported: { "dc+sd-jwt": {} } } }),
        // [EXTENSION] gaps Zoommer would have to add (GAPS-zoommer.md). Schemas are served by this server.
        "ge.zoommer.agent_payments": [
          {
            version: ZOOMMER_EXT_VERSION,
            spec: extSpecUrl("ge.zoommer.agent_payments"),
            schema: extSchemaUrl("ge.zoommer.agent_payments"),
            extends: "dev.ucp.shopping.order",
            config: {
              settlement_endpoint: `${config.publicBase}/ext/agent-payments/settlement`,
              refund_endpoint: `${config.publicBase}/ext/agent-payments/refund`,
              signature_header: "X-CP-Signature",
            },
          },
        ],
        "ge.zoommer.x402_verified_stock": [
          {
            version: ZOOMMER_EXT_VERSION,
            spec: extSpecUrl("ge.zoommer.x402_verified_stock"),
            schema: extSchemaUrl("ge.zoommer.x402_verified_stock"),
            config: { endpoint: `${config.publicBase}/ext/x402/verified-stock/{productId}`, network: SOLANA.network, asset: SOLANA.mint, pay_to: SOLANA.merchant, amount: "1" },
          },
        ],
      },
      payment_handlers: paymentHandlers(),
    },
    keys: [publicJwk()],
  };
}

const EXT_SCHEMA_DIR = new URL("./ext-schemas/", import.meta.url);
const EXT_NAMES = ["ge.zoommer.agent_payments", "ge.zoommer.x402_verified_stock", "ge.zoommer.payment.flitt_card", "ge.zoommer.payment.solana_tgel"];

export const profileRoutes: FastifyPluginAsync = async (app) => {
  app.get("/.well-known/ucp", { schema: { hide: true } }, async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    reply.header("Access-Control-Allow-Origin", "*");
    return businessProfile();
  });
  for (const name of EXT_NAMES) {
    app.get(`/ucp/schemas/${name}.json`, { schema: { hide: true } }, async (_req, reply) => {
      const raw = readFileSync(new URL(`${name}.json`, EXT_SCHEMA_DIR), "utf8");
      reply.header("Cache-Control", "public, max-age=300").type("application/schema+json");
      return fill(raw);
    });
    app.get(`/ucp/specs/${name}`, { schema: { hide: true } }, async (_req, reply) => {
      reply.type("text/markdown; charset=utf-8");
      return fill(readFileSync(new URL(`${name}.md`, EXT_SCHEMA_DIR), "utf8"));
    });
  }
};

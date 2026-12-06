import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { db } from "./data/store.ts";
import { DEMO_PHONE } from "./data/seed.ts";
import { FLITT_MERCHANT } from "./lib/flitt.ts";
import { startPaymentPoller } from "./lib/payments.ts";

const app = await buildApp();
await app.listen({ port: config.port, host: config.host });

const shown = config.host === "0.0.0.0" ? "localhost" : config.host;
const url = `http://${shown}:${config.port}`;
startPaymentPoller();

console.log([
  "",
  "──────────────── Zoommer Mock (DEMO — not zoommer.ge) ────────────────",
  `  Shop        ${url}/shop      Admin ${url}/admin      Swagger ${url}/docs`,
  `  Catalog     ${db.products.length} products (scraped zoommer.ge phones + 3 demo items)`,
  `  Payments    Flitt sandbox, merchant ${FLITT_MERCHANT} (order ids gaia-zm-*)`,
  `  Demo login  phone ${DEMO_PHONE}   OTP: random 6 digits, sent as SMS via ${config.smsGatewayUrl}`,
  `  UCP         ${config.publicBase}/.well-known/ucp   MCP ${config.publicBase}/ucp/mcp   OAuth ${config.publicBase}/.well-known/oauth-authorization-server`,
  `  Demo admin  requires X-Demo-Admin-Token${config.demoAdminTokenFromEnv ? "" : " (DEMO_ADMIN_TOKEN unset: random token, admin locked)"}`,
  "──────────────────────────────────────────────────────────────────────",
  "",
].join("\n"));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => void app.close().then(() => process.exit(0)));
}

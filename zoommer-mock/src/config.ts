import { randomBytes } from "node:crypto";
// Runtime configuration. Every value has a dev default so `npm start` works with zero setup.

const DEV_JWT_SECRET = "dev-only-jwt-secret-change-me";

const port = Number(process.env.PORT ?? 4300);
const host = process.env.HOST ?? "127.0.0.1";
const shownHost = host === "0.0.0.0" ? "127.0.0.1" : host;

/** Control plane + assistant (the UCP platform, "C" in app/docs/CONTRACT.md). */
const cpBase = (process.env.CP_BASE_URL ?? "http://100.80.255.1:8880").replace(/\/$/, "");
/** Port of the control plane, for the shop's assistant iframe (same hostname as the shop page, this port). */
function portOf(u: string): number {
  try {
    const x = new URL(u);
    return Number(x.port || (x.protocol === "https:" ? 443 : 80));
  } catch {
    return 8880;
  }
}

export const config = {
  port,
  host,
  jwtSecret: process.env.JWT_SECRET ?? DEV_JWT_SECRET,
  accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 12 * 60 * 60),
  refreshTokenTtlSeconds: Number(process.env.REFRESH_TOKEN_TTL_SECONDS ?? 30 * 24 * 60 * 60),
  /** When set, /demo-admin/* requires header `X-Demo-Admin-Token: <value>`. Unset = open (local demo). */
  // Fail closed: without DEMO_ADMIN_TOKEN a random token nobody knows locks /demo-admin (run.sh always sets it).
  demoAdminToken: process.env.DEMO_ADMIN_TOKEN || randomBytes(24).toString("hex"),
  demoAdminTokenFromEnv: !!process.env.DEMO_ADMIN_TOKEN,
  logLevel: process.env.LOG_LEVEL ?? "info",

  /** Public origin of this server (UCP endpoints, OAuth issuer, schema URLs). Byte-exact: it is the OAuth `iss`. */
  publicBase: (process.env.PUBLIC_UCP_BASE ?? `http://${shownHost}:${port}`).replace(/\/$/, ""),
  /** Control plane origin (platform). */
  cpBase,
  /** Shop assistant modal: iframe = `${location.protocol}//${location.hostname}:${cpPort}/w/assistant`. */
  cpPort: portOf(cpBase),
  /** Full assistant URL used instead when the shop is served over https (e.g. behind a tunnel). Optional. */
  cpPublicUrl: /^https?:\/\//i.test((process.env.CP_PUBLIC_URL ?? "").trim()) ? (process.env.CP_PUBLIC_URL ?? "").trim() : null,
  /** Platform profile whose keys may sign C → Z calls (X-CP-Signature). Tests point this at a stub. */
  cpProfileUrl: process.env.PLATFORM_PROFILE_OVERRIDE_URL ?? `${cpBase}/.well-known/ucp`,
  /** Origins Z is willing to fetch a platform profile from (SSRF guard for meta["ucp-agent"].profile). */
  allowedProfileOrigins: (process.env.UCP_ALLOWED_PROFILE_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** Mock Georgian SMS gateway (hosted by C, contract §4). */
  smsGatewayUrl: process.env.SMS_GATEWAY_URL ?? `${cpBase}/sms-gateway/send`,
  smsGatewayKey: process.env.SMS_GATEWAY_KEY || randomBytes(24).toString("hex"),   // fail closed, like the admin token
  /** Order webhooks to the platform (contract §5, SHOULD). Taken from the platform profile when it declares one. */
  orderWebhookUrl: process.env.ORDER_WEBHOOK_URL ?? `${cpBase}/ucp/webhooks/order`,
  /** Solana devnet RPC for independent verification. */
  solanaRpcUrl: process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
} as const;

export const usingDevSecrets = {
  jwt: config.jwtSecret === DEV_JWT_SECRET,
};

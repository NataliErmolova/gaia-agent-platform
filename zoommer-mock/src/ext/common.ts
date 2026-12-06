// [EXTENSION] Shared bits for /ext/* (gaps Zoommer would have to add; see GAPS-zoommer.md).
// Error shape for extension endpoints: { code, message, ...extra } (contract §5: 409 {code:"OUT_OF_STOCK"}).

import type { FastifyReply, FastifyRequest } from "fastify";
import { ApiError } from "../lib/errors.ts";
import { parseDetachedHeader, verifyDetached } from "../ucp/keys.ts";
import { controlPlaneKey } from "../ucp/platform.ts";

export class ExtError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function sendExtError(reply: FastifyReply, e: unknown) {
  if (e instanceof ExtError) return reply.status(e.statusCode).send({ code: e.code, message: e.message, ...e.extra });
  if (e instanceof ApiError) {
    const { sku: _sku, ...extra } = e.extra;
    return reply.status(e.statusCode).send({ code: e.code, message: e.message, ...extra });
  }
  throw e;
}

/**
 * X-CP-Signature: detached JWS (ES256, kid) over JCS(request body), key from the control plane's
 * UCP profile keys[] (cached; one refetch on an unknown kid). Throws 401 on anything else.
 */
export async function verifyCpSignature(req: FastifyRequest): Promise<{ kid: string }> {
  const raw = req.headers["x-cp-signature"];
  const sig = Array.isArray(raw) ? raw[0] : raw;
  if (!sig) throw new ExtError(401, "signature_missing", "X-CP-Signature header is required");
  const header = parseDetachedHeader(sig);
  if (!header || typeof header.kid !== "string") throw new ExtError(401, "signature_invalid", "X-CP-Signature is not a detached JWS with a kid");
  if (header.alg !== "ES256") throw new ExtError(401, "signature_invalid", `Unsupported alg ${String(header.alg)}`);
  const jwk = await controlPlaneKey(header.kid);
  if (!jwk) throw new ExtError(401, "key_not_found", `No key ${header.kid} in the control plane profile`);
  if (req.body === undefined || req.body === null || typeof req.body !== "object") throw new ExtError(401, "signature_invalid", "Signed JSON body required");
  const v = verifyDetached(sig, req.body, jwk);
  if (!v.ok) throw new ExtError(401, "signature_invalid", `X-CP-Signature does not verify: ${v.reason ?? "mismatch"}`);
  return { kid: header.kid };
}

export function str(body: Record<string, unknown>, key: string): string {
  const v = body[key];
  if (typeof v !== "string" || !v.trim()) throw new ExtError(400, "VALIDATION_ERROR", `${key} (string) is required`);
  return v.trim();
}

export function money(body: Record<string, unknown>): { amount: number; currency: string } {
  const a = body.amount as { amount?: unknown; currency?: unknown } | undefined;
  if (!a || typeof a !== "object" || !Number.isInteger(a.amount) || (a.amount as number) < 0 || typeof a.currency !== "string") {
    throw new ExtError(400, "VALIDATION_ERROR", "amount must be {amount: integer minor units, currency}");
  }
  return { amount: a.amount as number, currency: a.currency };
}

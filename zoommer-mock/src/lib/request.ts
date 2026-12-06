import type { FastifyRequest } from "fastify";
import type { Lang } from "../types.ts";

/** Language from `?lang=` or `Accept-Language`; Georgian by default, like zoommer.ge. */
export function langOf(req: FastifyRequest): Lang {
  const q = (req.query as Record<string, unknown> | undefined)?.lang;
  const raw = (typeof q === "string" ? q : req.headers["accept-language"] ?? "").toLowerCase();
  return raw.startsWith("en") ? "en" : "ka";
}

/** Absolute base URL of this server as the caller reached it (used for image URLs). */
export function baseUrlOf(req: FastifyRequest): string {
  return `${req.protocol}://${req.host}`;
}

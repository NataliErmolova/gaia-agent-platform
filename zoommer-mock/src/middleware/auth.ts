// Bearer-JWT auth, as on Zoommer (`Authorization: Bearer <accessToken>`).

import type { FastifyReply, FastifyRequest } from "fastify";
import jwt from "jsonwebtoken";
import { config } from "../config.ts";
import { ApiError } from "../lib/errors.ts";
import { getUser } from "../lib/lookup.ts";
import { db } from "../data/store.ts";
import type { User } from "../types.ts";

declare module "fastify" {
  interface FastifyRequest {
    userId?: number;
  }
}

type TokenType = "access" | "refresh";
interface Claims {
  sub: string;
  typ: TokenType;
  ver: number;
  ep: string;
  phone: string;
}

const ISSUER = "zoommer-mock";

function sign(user: User, typ: TokenType, ttl: number): string {
  const claims: Omit<Claims, "sub"> = { typ, ver: user.tokenVersion, ep: db.epoch, phone: user.phone };
  return jwt.sign(claims, config.jwtSecret, { subject: String(user.id), expiresIn: ttl, issuer: ISSUER, algorithm: "HS256" });
}

export function issueTokens(user: User) {
  return {
    accessToken: sign(user, "access", config.accessTokenTtlSeconds),
    refreshToken: sign(user, "refresh", config.refreshTokenTtlSeconds),
    expiresIn: config.accessTokenTtlSeconds,
  };
}

/** Verifies a token of the given type and returns its user, or throws 401. */
export function verifyToken(token: string, typ: TokenType): User {
  let claims: Claims;
  try {
    claims = jwt.verify(token, config.jwtSecret, { issuer: ISSUER, algorithms: ["HS256"] }) as Claims;
  } catch (e) {
    throw new ApiError(401, "UNAUTHORIZED", `Invalid or expired token: ${(e as Error).message}`);
  }
  if (claims.typ !== typ) throw new ApiError(401, "UNAUTHORIZED", `Expected a ${typ} token`);
  if (claims.ep !== db.epoch) throw new ApiError(401, "UNAUTHORIZED", "Token issued before the last demo reset; log in again");
  const user = db.users.find((u) => u.id === Number(claims.sub));
  if (!user || user.tokenVersion !== claims.ver) throw new ApiError(401, "UNAUTHORIZED", "Token revoked (logged out)");
  return user;
}

export function bearerToken(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  return h?.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}

/** preHandler: requires a valid access token and sets req.userId. */
export async function requireAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = bearerToken(req);
  if (!token) throw new ApiError(401, "UNAUTHORIZED", "Missing Authorization: Bearer <accessToken>");
  req.userId = verifyToken(token, "access").id;
}

/** preHandler: like requireAuth but anonymous callers pass (used by catalog routes for isInCart). */
export async function optionalAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = bearerToken(req);
  if (!token) return;
  try {
    req.userId = verifyToken(token, "access").id;
  } catch {
    /* anonymous */
  }
}

/** The authenticated user id inside a requireAuth route. */
export function authedUser(req: FastifyRequest): User {
  if (req.userId == null) throw new ApiError(401, "UNAUTHORIZED", "Not authenticated");
  return getUser(req.userId);
}

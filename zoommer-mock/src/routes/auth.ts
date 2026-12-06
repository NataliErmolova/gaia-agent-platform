// [ZOOMMER] Phone + OTP login. A random 6-digit code goes out as SMS through the mock gateway (contract §4).
// Mock leniency for the human website only: purpose "login" also returns the code as demoOtp.

import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { Type } from "typebox";
import { db, nextId } from "../data/store.ts";
import { ApiError } from "../lib/errors.ts";
import { normalizeGeorgianPhone } from "../lib/lookup.ts";
import { ok } from "../lib/views.ts";
import { logEvent } from "../lib/events.ts";
import { bearerToken, issueTokens, requireAuth, authedUser, verifyToken } from "../middleware/auth.ts";
import { errorResponses, LoginRequestModel, RefreshRequest } from "../schemas/zoommer.ts";
import { sendSms } from "../lib/sms.ts";
import { checkOtp, issueOtp, otpSmsText, type OtpCheck } from "../oauth/otp.ts";
import type { User } from "../types.ts";

function phoneOrThrow(raw: string): string {
  const phone = normalizeGeorgianPhone(raw);
  if (!phone) throw new ApiError(400, "INVALID_PHONE", "Expected a Georgian mobile number, e.g. +995555123456");
  return phone;
}

const SendOtpBody = Type.Object(
  {
    address: Type.String({ description: "Phone number, e.g. +995555123456 or 555123456", examples: ["+995555123456"] }),
    userId: Type.Optional(Type.Union([Type.Integer(), Type.Null()])),
    purpose: Type.Optional(Type.Union([Type.Literal("login"), Type.Literal("oauth")], { description: '[EXT] "login" (website, default) or "oauth" (account linking page; the code is never returned)' })),
  },
  { title: "SendOtpRequestModel" },
);

export function otpError(result: OtpCheck): ApiError {
  const msg = result === "expired" ? "კოდს ვადა გაუვიდა, მოითხოვეთ ახალი" : result === "locked" ? "ძალიან ბევრი მცდელობა, მოითხოვეთ ახალი კოდი" : result === "missing" ? "ჯერ მოითხოვეთ კოდი" : "არასწორი კოდი";
  return new ApiError(401, "INVALID_OTP", msg, { reason: result });
}

export function findOrCreateUser(phone: string): User {
  let user = db.users.find((u) => u.phone === phone);
  if (!user) {
    user = { id: nextId("userId"), phone, name: "", lastName: "", email: "", language: "ka", tokenVersion: 0, createdAt: new Date().toISOString() };
    db.users.push(user);
  }
  return user;
}

export const authRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.post(
    "/v1/Users/generate-and-send-otp",
    {
      schema: {
        tags: ["Account"],
        summary: "Send a random 6-digit OTP by SMS",
        description:
          "Zoommer `POST /v1/Users/generate-and-send-otp` with `{ address: <phone> }`. The code (5 min, 5 attempts, single use) is sent as a Georgian SMS through the mock SMS gateway. " +
          "[MOCK] For `purpose: \"login\"` (default, human website) the code is also returned as `demoOtp` so the demo works without a phone; for `purpose: \"oauth\"` (account linking) it is never returned.",
        body: SendOtpBody,
      },
    },
    async (req) => {
      const phone = phoneOrThrow(req.body.address);
      const purpose = req.body.purpose ?? "login";
      const code = issueOtp(phone, purpose);
      const sent = await sendSms(phone, otpSmsText(code));
      logEvent("otp", `OTP (${purpose}) issued for ${phone}; SMS ${sent ? "sent" : "NOT sent"}`, { ok: sent });
      return {
        ...ok("OTP sent"),
        codeAlreadySent: false,
        retryAfterSeconds: 60,
        sent,
        ...(purpose === "login" ? { demoOtp: code } : {}),
      };
    },
  );

  app.post(
    "/v1/Account/login",
    {
      schema: {
        tags: ["Account"],
        summary: "Verify OTP and log in",
        description: "Zoommer `POST /v1/Account/login` with `{ username: <phone>, code: <otp> }`. Unknown phones are registered on first login.",
        body: LoginRequestModel,
        response: { 200: Type.Ref("LoginResponseModel"), ...errorResponses(400, 401) },
      },
    },
    async (req) => {
      const phone = phoneOrThrow(req.body.username);
      const result = checkOtp(phone, "login", req.body.code);
      if (result !== "ok") throw otpError(result);
      const user = findOrCreateUser(phone);
      return { ...ok(), ...issueTokens(user), userId: user.id };
    },
  );

  app.post(
    "/v1/Account/login-refresh",
    {
      schema: {
        tags: ["Account"],
        summary: "Exchange a refresh token for new tokens",
        description: "Zoommer `POST /v1/Account/login-refresh`. Send the refresh token as `{ refreshToken }` or as `Authorization: Bearer <refreshToken>`.",
        body: Type.Optional(RefreshRequest),
        response: { 200: Type.Ref("LoginResponseModel"), ...errorResponses(401) },
      },
    },
    async (req) => {
      const token = req.body?.refreshToken ?? bearerToken(req);
      if (!token) throw new ApiError(401, "UNAUTHORIZED", "Missing refresh token");
      const user = verifyToken(token, "refresh");
      return { ...ok(), ...issueTokens(user), userId: user.id };
    },
  );

  app.post(
    "/v1/Account/logout",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Account"],
        summary: "Log out (revokes all of this user's tokens)",
        security: [{ bearerAuth: [] }],
        response: { 200: Type.Ref("BaseResponseModel"), ...errorResponses(401) },
      },
    },
    async (req) => {
      authedUser(req).tokenVersion++;
      return ok("Logged out");
    },
  );
};

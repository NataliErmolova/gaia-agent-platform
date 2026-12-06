// [MOCK of Zoommer] One-time codes for phone login. Random 6 digits per (phone, purpose), 5 min TTL,
// at most 5 wrong attempts, single use. Purpose "login" = the human website (mock returns the code as
// demoOtp); purpose "oauth" = the account-linking page (the code only ever leaves by SMS).

import { randomInt } from "node:crypto";
import { onReset } from "../data/store.ts";

export type OtpPurpose = "login" | "oauth";
const TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;

interface OtpRecord {
  code: string;
  expiresAt: number;
  attempts: number;
}

const codes = new Map<string, OtpRecord>();
onReset(() => codes.clear());

const key = (phone: string, purpose: OtpPurpose) => `${phone}|${purpose}`;

export function issueOtp(phone: string, purpose: OtpPurpose): string {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  codes.set(key(phone, purpose), { code, expiresAt: Date.now() + TTL_MS, attempts: 0 });
  return code;
}

export type OtpCheck = "ok" | "missing" | "expired" | "wrong" | "locked";

/** Checks and consumes the code (single use). */
export function checkOtp(phone: string, purpose: OtpPurpose, code: string): OtpCheck {
  const k = key(phone, purpose);
  const r = codes.get(k);
  if (!r) return "missing";
  if (Date.now() > r.expiresAt) {
    codes.delete(k);
    return "expired";
  }
  if (r.attempts >= MAX_ATTEMPTS) {
    codes.delete(k);
    return "locked";
  }
  if (code.trim() !== r.code) {
    r.attempts++;
    if (r.attempts >= MAX_ATTEMPTS) codes.delete(k);
    return "wrong";
  }
  codes.delete(k);
  return "ok";
}

export const otpSmsText = (code: string) => `Zoommer: თქვენი ერთჯერადი კოდია ${code}. არავის გაუზიაროთ.`;

// Platform (control plane) profile: fetch + cache, key lookup by kid, refetch once on unknown kid.
// Used for (a) meta["ucp-agent"].profile on every MCP call (negotiation), (b) X-CP-Signature on C → Z calls.

import { config } from "../config.ts";
import type { webcrypto } from "node:crypto";
type JsonWebKey = webcrypto.JsonWebKey;

export interface PlatformProfile {
  ucp?: { version?: string; capabilities?: Record<string, { version?: string; config?: Record<string, unknown> }[]>; [k: string]: unknown };
  keys?: (JsonWebKey & { kid?: string })[];
  [k: string]: unknown;
}

interface CacheEntry {
  at: number;
  profile: PlatformProfile | null;
  error: string | null;
}

const TTL_MS = 5 * 60_000;
const FAIL_TTL_MS = 15_000;
const MAX_BYTES = 256 * 1024;
const cache = new Map<string, CacheEntry>();

export function resetPlatformCache(): void {
  cache.clear();
}

export function profileOriginAllowed(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const allowed = new Set([new URL(config.cpBase).origin, new URL(config.cpProfileUrl).origin, ...config.allowedProfileOrigins.map((o) => new URL(o).origin)]);
  return allowed.has(u.origin);
}

async function fetchProfile(url: string): Promise<CacheEntry> {
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(4000), headers: { accept: "application/json" } });
    if (!r.ok) return { at: Date.now(), profile: null, error: `HTTP ${r.status}` };
    const text = await r.text();
    if (text.length > MAX_BYTES) return { at: Date.now(), profile: null, error: "profile too large" };
    const profile = JSON.parse(text) as PlatformProfile;
    if (!profile || typeof profile !== "object" || !profile.ucp) return { at: Date.now(), profile: null, error: "profile_malformed: no ucp member" };
    return { at: Date.now(), profile, error: null };
  } catch (e) {
    return { at: Date.now(), profile: null, error: (e as Error).message };
  }
}

/** Cached profile (or the fetch error). Never throws. */
export async function getPlatformProfile(url: string, opts: { force?: boolean } = {}): Promise<CacheEntry> {
  const hit = cache.get(url);
  if (hit && !opts.force && Date.now() - hit.at < (hit.profile ? TTL_MS : FAIL_TTL_MS)) return hit;
  const e = await fetchProfile(url);
  cache.set(url, e);
  return e;
}

/** Public key with this kid from the trusted control-plane profile; refetches once when the kid is unknown. */
export async function controlPlaneKey(kid: string): Promise<JsonWebKey | null> {
  for (const force of [false, true]) {
    const { profile } = await getPlatformProfile(config.cpProfileUrl, { force });
    const k = profile?.keys?.find((x) => x.kid === kid);
    if (k) return k;
  }
  return null;
}

// [OURS] How the UCP adapter talks to Zoommer: in-process HTTP (app.inject) against Zoommer's own /v1 routes,
// so the real Swagger routes run for every UCP operation. A linked user's calls carry a Zoommer access token
// minted for that user (the OAuth access token itself is never passed to /v1).

import type { FastifyInstance } from "fastify";
import { config } from "../config.ts";
import { getUser } from "../lib/lookup.ts";
import { issueTokens } from "../middleware/auth.ts";

export interface ZResult<T = Record<string, unknown>> {
  status: number;
  json: T & { error?: string; userMessage?: string };
}

export class Zoommer {
  private token: string | null = null;
  constructor(
    private readonly app: FastifyInstance,
    readonly userId: number | null,
    readonly lang: "ka" | "en" = "ka",
  ) {}

  private auth(): Record<string, string> {
    if (this.userId == null) return {};
    this.token ??= issueTokens(getUser(this.userId)).accessToken;
    return { authorization: `Bearer ${this.token}` };
  }

  async call<T = Record<string, unknown>>(method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown): Promise<ZResult<T>> {
    const sep = url.includes("?") ? "&" : "?";
    const r = await this.app.inject({
      method,
      url: `${url}${sep}lang=${this.lang}`,
      // Host = our public origin, so URLs Zoommer builds from the request (image URLs) are absolute and reachable.
      headers: { host: new URL(config.publicBase).host, ...this.auth(), "x-zoommer-client": "ucp-adapter", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(body !== undefined ? { payload: JSON.stringify(body) } : {}),
    });
    let json: unknown = null;
    try {
      json = r.json();
    } catch {
      json = { raw: r.body };
    }
    return { status: r.statusCode, json: json as ZResult<T>["json"] };
  }

  productDetails(id: string) {
    return this.call<{ product?: ZProduct }>("GET", `/v1/Products/details?productId=${encodeURIComponent(id)}`);
  }
}

/** Subset of the Zoommer ProductModel/product details fields the adapter reads. */
export interface ZProduct {
  id: number;
  name: string;
  description?: string | null;
  barCode: string;
  price: number;
  previousPrice: number | null;
  imageUrl: string;
  images?: string[];
  quantity: number;
  isInStock: boolean;
  categoryName: string;
  parentCategoryName: string | null;
  brandName: string;
  route: string;
  shareRoute?: string;
  specificationGroup?: { specifications: { specificationName: string; specificationMeaning: string }[] }[];
}

/** One lock per Zoommer user: complete_checkout drives that user's Zoommer cart through several calls. */
const locks = new Map<number, Promise<unknown>>();
export async function withUserLock<T>(userId: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(userId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(
    userId,
    run.catch(() => undefined),
  );
  return run;
}

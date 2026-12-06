// Flitt payment gateway client (real sandbox: public test merchant 1549901 / secret "test").
// Same calls as ../app/src/flitt.js, which is proven against the sandbox (../app/GATES.md). Docs: docs.flitt.com
import crypto from "node:crypto";

const BASE = process.env.FLITT_BASE ?? "https://pay.flitt.com/api";
export const FLITT_MERCHANT = process.env.FLITT_MERCHANT ?? "1549901";
const SECRET = process.env.FLITT_SECRET ?? "test";

type Params = Record<string, string | number | null | undefined>;
export type FlittResponse = Record<string, string | number | null | undefined> & { response_status?: string; order_status?: string };

export function sign(params: Params): string {
  const vals = Object.keys(params)
    .filter((k) => k !== "signature" && k !== "response_signature_string" && params[k] !== "" && params[k] != null)
    .sort()
    .map((k) => String(params[k]));
  return crypto.createHash("sha1").update([SECRET, ...vals].join("|")).digest("hex");
}
export const verify = (p: Params) => typeof p.signature === "string" && p.signature === sign(p);

async function post(path: string, req: Params): Promise<FlittResponse> {
  const body: Params = { merchant_id: FLITT_MERCHANT, ...req };
  body.signature = sign(body);
  const r = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request: body }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await r.json()) as { response: FlittResponse };
  return json.response;
}

export const checkoutUrl = (o: Params) => post("checkout/url", { currency: "GEL", version: "1.0", ...o });
export const status = (order_id: string) => post("status/order_id", { order_id, version: "1.0" });
export const reverse = (order_id: string, amount: number) => post("reverse/order_id", { order_id, amount, currency: "GEL", version: "1.0" });

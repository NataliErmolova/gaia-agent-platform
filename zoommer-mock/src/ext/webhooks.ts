// [EXTENSION/SHOULD] Z → C order webhooks (contract §5, UCP order/index.md "webhooks").
// Full UCP order to the platform's order capability config.webhook_url, Standard-Webhooks headers
// (Webhook-Id stable across retries, Webhook-Timestamp) and X-Merchant-Signature = detached JWS (Zoommer key)
// over JCS(body). Best effort: async, 3 attempts, never blocks or fails the request that caused it.
// Deviation: UCP asks for RFC 9421 HTTP message signatures; the contract uses a detached JWS header instead.

import { config } from "../config.ts";
import { db } from "../data/store.ts";
import { logEvent } from "../lib/events.ts";
import { onOrderStatus } from "../lib/orders.ts";
import type { OrderStatus } from "../types.ts";
import { signDetached } from "../ucp/keys.ts";
import { buildUcpOrder } from "../ucp/order.ts";
import { getPlatformProfile } from "../ucp/platform.ts";
import { ucp } from "../ucp/state.ts";

const NOTIFY: OrderStatus[] = ["PAID", "SHIPPED", "DELIVERED", "REFUNDED", "CANCELLED"];
const BACKOFF_MS = [0, 1000, 4000];

async function webhookUrl(): Promise<string> {
  const { profile } = await getPlatformProfile(config.cpProfileUrl);
  const caps = profile?.ucp?.capabilities?.["dev.ucp.shopping.order"];
  const url = caps?.map((c) => c.config?.webhook_url).find((u): u is string => typeof u === "string");
  return url ?? config.orderWebhookUrl;
}

/** Send the order's current UCP snapshot. `eventKey` makes Webhook-Id stable for this event across retries. */
export function sendOrderWebhook(orderId: number, eventKey: string): void {
  if (!ucp.checkoutByOrder.has(orderId)) return; // only orders a platform created through UCP
  const webhookId = `wh_${orderId}_${eventKey}`;
  // Built on the next tick so adjustments appended in the same synchronous step are included.
  setTimeout(() => void deliver(orderId, webhookId), 0);
}

async function deliver(orderId: number, webhookId: string): Promise<void> {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o) return;
  const body = buildUcpOrder(o);
  const text = JSON.stringify(body);
  const sig = signDetached(body);
  let url: string;
  try {
    url = await webhookUrl();
  } catch {
    url = config.orderWebhookUrl;
  }
  let last = "";
  for (const wait of BACKOFF_MS) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Webhook-Id": webhookId,
          "Webhook-Timestamp": String(Math.floor(Date.now() / 1000)),
          "X-Merchant-Signature": sig,
        },
        body: text,
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        logEvent("webhook", `Order ${o.orderNo} → platform webhook ${webhookId} delivered (${r.status})`, { orderId });
        return;
      }
      last = `HTTP ${r.status}`;
    } catch (e) {
      last = (e as Error).message;
    }
  }
  logEvent("webhook", `Order ${o.orderNo} → platform webhook ${webhookId} NOT delivered (${last}) to ${url}`, { ok: false, orderId });
}

onOrderStatus((o, status) => {
  if (NOTIFY.includes(status)) sendOrderWebhook(o.id, `${status.toLowerCase()}_${o.history.length}`);
});

// Activity log for the admin panel: what shoppers, the admin and Flitt did, in order.

import { db, nextId } from "../data/store.ts";
import type { DemoEvent } from "../types.ts";

const MAX_EVENTS = 500;

export function logEvent(kind: string, message: string, extra: Partial<Pick<DemoEvent, "ok" | "userId" | "orderId">> = {}): void {
  db.events.push({ id: nextId("eventId"), at: new Date().toISOString(), kind, message, ok: extra.ok ?? true, ...extra });
  if (db.events.length > MAX_EVENTS) db.events.splice(0, db.events.length - MAX_EVENTS);
}

// In-memory store. Node runs request handlers on one thread, so a synchronous read-check-write
// on this object (no await in between) is atomic with respect to other requests.

import { createSeed, type State } from "./seed.ts";

export const db: State = createSeed();

const resetHooks: (() => void)[] = [];
/** Adapter layers (UCP carts/checkouts, OAuth grants, x402 replay set) register their own state reset here. */
export function onReset(fn: () => void): void {
  resetHooks.push(fn);
}

/** Back to the seed. The activity log survives so the admin panel keeps its history across resets. */
export function resetStore(): void {
  const { events } = db;
  const eventId = db.counters.eventId;
  Object.assign(db, createSeed());
  db.events = events;
  db.counters.eventId = eventId;
  for (const fn of resetHooks) fn();
}

export function nextId(key: keyof State["counters"]): number {
  const id = db.counters[key];
  db.counters[key] = id + 1;
  return id;
}

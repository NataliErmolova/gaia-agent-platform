// Used payment references (Flitt order ids, Solana tx signatures) for settlement, refunds and x402, shared so one
// payment can never be counted twice anywhere. Persisted to data/used-psp-refs.json (PSP_LEDGER_FILE) so a restart
// does not make an old devnet tx / Flitt order spendable again; NOT cleared by /demo-admin/reset.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = process.env.PSP_LEDGER_FILE ?? fileURLToPath(new URL("../../data/used-psp-refs.json", import.meta.url));

function load(): Map<string, string> {
  if (!existsSync(FILE)) return new Map();
  // Fail closed: an unreadable ledger must stop the server, not silently make every used payment spendable again.
  return new Map(Object.entries(JSON.parse(readFileSync(FILE, "utf8")) as Record<string, string>));
}
const used = load();

/** What used this reference (`<checkout id>`, `oos:|lost:|notpaid:|canceled:<checkout id>`, `refund:<order id>@<created>`; x402 keys are `x402:<sig>` → product id), if anything. */
export const usedBy = (ref: string): string | undefined => used.get(ref);

export function markUsed(ref: string, by: string): void {
  used.set(ref, by);
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(used)));
    renameSync(tmp, FILE); // atomic replace: a crash never leaves half a file
  } catch (e) {
    // the in-memory copy still guards this process; say so loudly
    console.error(`[ledger] could not persist ${FILE}: ${(e as Error).message}`);
  }
}

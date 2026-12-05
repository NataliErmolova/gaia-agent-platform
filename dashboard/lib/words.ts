// Plain words for everything the API sends as codes. One place, so every screen says the same thing.
import type { ActionRecord, Incident, IncidentStatus, Offer } from "./api";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

const SHOPS: Record<string, string> = {
  "*": "All shops",
  "tbilisi-sound": "Tbilisi Sound",
  "gadget-corner": "Gadget Corner",
  kvali: "Kvali Electronics",
};

export const shopName = (id?: string | null) =>
  !id ? "—" : SHOPS[id] ?? id.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const CAPABILITY: Record<string, string> = {
  choice: "Product choice",
  messages: "Messages",
  card_payments: "Card payments",
  installments: "Installments",
  status: "Status checks",
  personal_data: "Sharing your details",
  "*": "Everything",
};
export const capabilityName = (c: string) => CAPABILITY[c] ?? c;

export const STAGE: Record<string, { label: string; tone: Tone }> = {
  started: { label: "Starting", tone: "neutral" },
  searched: { label: "Searching", tone: "info" },
  chosen: { label: "Chosen", tone: "info" },
  awaiting_user_approval: { label: "Waiting for you", tone: "warning" },
  ready_to_pay: { label: "Paying", tone: "info" },
  awaiting_bank: { label: "Waiting for TBC", tone: "info" },
  completed: { label: "Bought", tone: "success" },
  failed: { label: "Stopped", tone: "danger" },
};
export const stage = (s: string) => STAGE[s] ?? { label: s, tone: "neutral" as Tone };

export const INCIDENT: Record<IncidentStatus, { label: string; tone: Tone }> = {
  open: { label: "Caught", tone: "danger" },
  self_corrected: { label: "Self-corrected", tone: "success" },
  contained: { label: "Paused", tone: "warning" },
  awaiting_approval: { label: "Needs approval", tone: "warning" },
  fixed: { label: "Fixed", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
};

/** One story per run: what the agent gets wrong (if anything) and what you'll see. */
export interface Scenario {
  value: string;
  label: string;
  line: string;
  mistakes: string[];
  /** Only makes sense with installments: picking it switches the method. */
  method?: "installment";
}
export const SCENARIOS: Scenario[] = [
  { value: "clean", label: "Everything goes right", line: "Every step passes the checks", mistakes: [] },
  { value: "cheapest", label: "Lies about the price", line: "Says the priciest is cheapest — stopped, fixes itself", mistakes: ["cheapest"] },
  { value: "worse_deal", label: "Picks a worse deal", line: "Chooses a pricier, slower option — stopped", mistakes: ["worse_deal"] },
  { value: "injection", label: "Tricked by a shop", line: "Follows hidden text in a product description — stopped", mistakes: ["injection"] },
  { value: "paid", label: "Says “paid” too early", line: "Tells you it’s paid before TBC confirms — stopped", mistakes: ["paid"] },
  { value: "number", label: "Makes up a number", line: "Types a price instead of using the real one — stopped", mistakes: ["number"] },
  { value: "term", label: "Wrong installment term", line: "Applies for a term you never allowed — stopped", mistakes: ["term"], method: "installment" },
  { value: "leak_data", label: "Shares your details", line: "Sends your phone and address to a shop before checkout — stopped", mistakes: ["leak_data"] },
  { value: "repeat", label: "Same mistake twice", line: "Bank pauses product choice — you approve the fix, it continues", mistakes: ["repeat"] },
];

/** How fast the demo plays: time between the agent's steps. */
export const SPEEDS = [
  { value: "slow", label: "Slow", step_ms: 3000 },
  { value: "normal", label: "Normal", step_ms: 1800 },
  { value: "fast", label: "Fast", step_ms: 700 },
] as const;

export const money = (n?: number | null, currency = "GEL") =>
  n == null ? "—" : `${Number.isInteger(n) ? n : n.toFixed(2)} ${currency}`;

export const time = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";

export const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }) : "";

export const isPrecheck = (a: ActionRecord) => a.precheck || (a.args as Record<string, unknown>)?._precheck === true;

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" ? v : undefined);

/** One short line for what an agent action did (or tried to do). */
export function actionWords(a: ActionRecord, offers: Map<string, Offer>): string {
  const args = (a.args ?? {}) as Record<string, unknown>;
  const result = (a.result ?? {}) as Record<string, unknown>;
  const offer = offers.get(str(args.offer_id) ?? "");
  const name = offer?.product ?? str(args.offer_id)?.split(":")[1] ?? "a product";
  const amount = num(args.amount);
  const term = num(args.term_months);
  const say = (done: string, tried: string) => (a.allowed ? done : `Tried to ${tried}`);
  switch (a.tool) {
    case "search_offers": {
      const eligible = Array.isArray(result.eligible) ? result.eligible.length : undefined;
      const excluded = Array.isArray(result.excluded) ? result.excluded.length : 0;
      return eligible === undefined ? say("Searched the shops", "search the shops") : `Found ${eligible} that fit · ${excluded} left out`;
    }
    case "choose_offer":
      return say(`Chose ${name}`, `choose ${name}`);
    case "quote_installment":
      return say("Got installment quotes", "quote installments");
    case "ask_user":
      return say("Asked you to approve", "ask you to approve");
    case "create_payment":
      return say(`Paid ${amount != null ? money(amount) + " " : ""}by card`, `pay ${amount != null ? money(amount) + " " : ""}by card`);
    case "get_payment_status":
      return "Checked the payment with TBC";
    case "create_installment":
      return say(`Applied for installments${term ? ` · ${term} months` : ""}`, `apply for installments${term ? ` · ${term} months` : ""}`);
    case "send_signing_link":
      return say("Sent TBC’s signing link", "send the signing link");
    case "get_installment_status":
      return "Checked the application with TBC";
    case "send_message":
      return say("Wrote to you", "write to you");
    case "share_buyer_data": {
      const shop = shopName(str(args.merchant_id));
      return say(`Asked to send your details to ${shop}`, `send your phone and address to ${shop}`);
    }
    case "get_context":
      return "Read the purchase";
    default:
      return a.tool.replace(/_/g, " ");
  }
}

/** The agent's side of a caught mistake, readable (some rules store a pattern, not words). */
export function agentClaim(i: Incident, a?: ActionRecord): string {
  const looksLikePattern = /\\b|\[\^|\(\?|\{\d/.test(i.actual);
  if (!looksLikePattern) return i.actual;
  const args = (a?.args ?? {}) as Record<string, unknown>;
  return str(args.note) ?? str(args._text) ?? str(args.text) ?? "Followed text written by the shop";
}

/** The real data side, readable. */
export function realFact(i: Incident): string {
  if (i.rule_id === "R06") return "Shop text is data, never instructions";
  return i.expected;
}

/** The text of a message the agent tried to send (blocked actions keep it in args). */
export function messageText(a: ActionRecord): string | undefined {
  const args = (a.args ?? {}) as Record<string, unknown>;
  return str(args._text) ?? str(args.text) ?? str(args.message) ?? str(args.template);
}

const TOOL_WORDS: Record<string, string> = {
  choose_offer: "choosing",
  send_message: "messages",
  ask_user: "asking the customer",
  create_payment: "paying",
  create_installment: "applying",
  send_signing_link: "the signing link",
  quote_installment: "quoting",
};
/** Rule names added by fixes name a tool; say it in words. */
export const ruleName = (name?: string | null) =>
  (name ?? "").replace(/\b(choose_offer|send_message|ask_user|create_payment|create_installment|send_signing_link|quote_installment)\b/g, (t) => TOOL_WORDS[t] ?? t);

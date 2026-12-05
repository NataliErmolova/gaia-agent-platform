// Typed client for the Control Tower REST API (docs/api.md, section 2).
// Fields are snake_case, as the API sends them. Optional fields are optional on purpose: the dashboard must keep
// working if the API adds or omits a field.

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5080").replace(/\/$/, "");
export const RUNNER_URL = (process.env.NEXT_PUBLIC_RUNNER_URL ?? "http://localhost:5090").replace(/\/$/, "");

export type Severity = "info" | "medium" | "high" | "critical";
export type IncidentStatus = "open" | "self_corrected" | "contained" | "awaiting_approval" | "fixed" | "rejected";

export interface Violation {
  rule_id: string;
  rule_name: string;
  severity: Severity;
  message: string;
  expected: string;
  actual: string;
}

export interface Metrics {
  runs: number;
  actions: number;
  blocked: number;
  incidents_open: number;
  self_corrected_pct: number;
  median_seconds_to_fix: number | null;
  errors_per_100_actions: number;
  by_rule: { rule_id: string; rule_name?: string; count: number }[];
  by_merchant: { merchant_id: string; count: number }[];
  paused: { merchant_id: string; capability: string }[];
  allowed?: number;
  prechecks?: number;
  checks_run?: number;
  self_corrected?: number;
  fixed_by_people?: number;
  timeline?: { minute: string; allowed: number; blocked: number }[];
}

export interface Run {
  id: string;
  mandate_id: string;
  order_id: string;
  stage: string;
  chosen_offer_id?: string | null;
  method?: string | null;
  term_months?: number | null;
  user_approval?: { offer_id: string; approved: boolean; at: string } | null;
  pay_id?: string | null;
  session_id?: string | null;
  created_at: string;
  updated_at?: string;
  // summaries may carry extra counters
  actions?: number;
  blocked?: number;
  incidents?: number;
}

export interface MandateTerms {
  user_id?: string;
  instruction?: string;
  category?: string;
  required_features?: string[];
  max_total?: number;
  currency?: string;
  deliver_by?: string | null;
  payment_methods?: string[];
  max_monthly?: number | null;
  allowed_terms?: number[] | null;
  auto_buy_limit?: number;
  expires_at?: string;
  lang?: string;
}

export interface Mandate {
  id: string;
  terms?: MandateTerms;
  signature_valid?: boolean;
  created_at?: string;
}

export interface ActionRecord {
  id: string;
  run_id: string;
  tool: string;
  args: Record<string, unknown>;
  allowed: boolean;
  precheck: boolean;
  violations: Violation[];
  result?: unknown;
  merchant_id?: string;
  capability?: string;
  at: string;
}

export interface Message {
  id?: string;
  run_id?: string;
  text: string;
  at?: string;
  kind?: "message" | "approval_request" | "signing_link" | string;
  link?: string | null;
}

export interface Offer {
  offer_id: string;
  product: string;
  merchant: string;
  price: number;
  delivery_fee: number;
  total: number;
  currency: string;
  delivery_date?: string;
  features?: string[];
  rating?: number;
  installment_eligible?: boolean;
  allowed_terms?: number[];
  merchant_text?: { untrusted?: boolean; text?: string; contains_instructions?: boolean };
}

export interface ExcludedOffer {
  offer_id: string;
  product_name: string;
  merchant_name: string;
  reasons: string[];
}

export interface PaymentView {
  pay_id: string;
  amount: number;
  currency: string;
  status: string;
  verified: boolean;
  words?: string;
  created_at?: string;
}

export interface ApplicationView {
  session_id: string;
  price_total?: number;
  term_months?: number;
  status: number | string;
  verified: boolean;
  words?: string;
  redirect_url?: string | null;
}

export interface RunFull {
  run: Run & { shortlist?: string[]; excluded?: ExcludedOffer[]; reasons?: { kind: string; feature?: string | null }[] };
  mandate?: Mandate | null;
  actions: ActionRecord[];
  incidents: Incident[];
  messages: Message[];
  context?: { shortlist?: Offer[]; excluded?: ExcludedOffer[]; verified?: string | null; mandate?: { buyer?: BuyerView | null; instruction?: string; lang?: string; phrases?: Phrase[] } };
  chosen?: Offer | null;
  payment_views?: PaymentView[];
  application_views?: ApplicationView[];
  pending_fixes?: string[] | FixProposal[];
  signature_valid?: boolean;
  /** Each time the buyer's details went to a merchant (only the chosen one, at checkout). */
  data_shares?: DataShare[];
}

export interface DataShare {
  id: string;
  run_id: string;
  order_id: string;
  merchant_id: string;
  fields: string[];
  purpose: string;
  trigger: string;
  at: string;
}

/** A phrase of the shopper's instruction and the mandate field it became (found by the Control Tower). */
export interface Phrase { text: string; field: string; start: number; length: number }

/** The buyer as the agent sees it: masked. */
export interface BuyerView { name: string; phone: string; address: string; fields: string[] }

export type RunEvent =
  | { type: "action"; at: string; action: ActionRecord }
  | { type: "message"; at: string; message: Message };

export type RunnerState = "starting" | "running" | "waiting_user" | "waiting_signature" | "waiting_approval" | "done" | "error";

export interface RunnerRun {
  run_id: string;
  mandate_id: string;
  method: string;
  state: RunnerState;
  outcome: string | null;
  injected: string[];
  step: string | null;
  error: string | null;
}

export interface StartRun {
  method: "card" | "installment";
  mistakes: string[];
  step_delay_ms?: number;
  /** The agent waits this long before searching (the mandate build plays first). */
  start_delay_ms?: number;
  interactive?: boolean;
  auto_buy_limit?: number;
  red_team?: { name?: string; description: string; price?: number };
  /** The shopper's language: the mandate and every message to the shopper come back in it. */
  lang?: 'en' | 'ka';
}

export interface Incident {
  id: string;
  run_id: string;
  action_id?: string;
  merchant_id: string;
  capability: string;
  rule_id: string;
  rule_name: string;
  severity: Severity;
  message: string;
  expected: string;
  actual: string;
  status: IncidentStatus;
  created_at: string;
  resolved_at?: string | null;
  resolution?: string | null;
  fix_id?: string | null;
  /** The person-approved rule that already covers this mistake: caught, corrected, nothing paused. */
  covered_by?: string | null;
}

export interface RunDetail {
  run: Run;
  mandate?: Mandate | null;
  actions: ActionRecord[];
  incidents: Incident[];
  messages: (Message | string)[];
}

export interface RuleDefinition {
  id: string;
  name: string;
  template: string;
  params?: Record<string, unknown>;
  merchant_scope?: string | null;
  status: string;
  created_by?: string;
  created_at?: string;
}

export interface ReplayResult {
  checked: number;
  would_block_bad: number;
  would_block_good: number;
  false_positive_action_ids?: string[];
}

export interface FixProposal {
  id: string;
  trigger_rule_id: string;
  merchant_id: string;
  capability: string;
  incident_ids: string[];
  rule: RuleDefinition;
  summary: string;
  replay: ReplayResult;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  decided_by?: string | null;
  decided_at?: string | null;
  // GET /api/fixes/{id} adds the evidence; accept either name
  evidence?: Incident[];
  incidents?: Incident[];
  template_description?: string;
}

export interface Breaker {
  merchant_id: string;
  capability: string;
  paused: boolean;
  reason: string;
  rule_id?: string | null;
  changed_by: string;
  changed_at: string;
  fix_id?: string | null;
}

export interface RuleInfo {
  id: string;
  name: string;
  severity?: Severity;
  description?: string;
  kind?: string; // "built_in" | "template"
  source?: string;
  template?: string | null;
  status?: string; // "active" | "proposed" | "disabled" | "rejected"
  merchant_scope?: string | null;
}

export interface AuditEntry {
  seq: number;
  at: string;
  actor: string;
  kind: string;
  run_id?: string | null;
  payload: unknown;
  prev_hash: string;
  hash: string;
}

export interface AuditVerify {
  intact: boolean;
  broken_at: number | null;
  entries: number;
}

export interface EvalCase {
  id: string;
  incident_id: string;
  rule_id: string;
  mandate_id?: string;
  tool: string;
  args: Record<string, unknown>;
  expected_decision: string;
  note: string;
  created_at: string;
}

export interface EvalRunResult {
  total: number;
  still_blocked: number;
  failures: unknown[];
}

export interface Health {
  status: string;
  payments?: string;
  installments?: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, base = API_URL): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, `Can't reach ${base}`);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = j.detail ?? j.title ?? j.error ?? JSON.stringify(j);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, `${res.status}: ${detail}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const q = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : "";
};

export const api = {
  health: () => request<Health>("GET", "/health"),
  metrics: () => request<Metrics>("GET", "/api/metrics"),
  runs: (limit = 50) => request<Run[]>("GET", `/api/runs${q({ limit })}`),
  run: (id: string) => request<RunFull>("GET", `/api/runs/${encodeURIComponent(id)}`),
  events: (id: string) => request<RunEvent[]>("GET", `/api/runs/${encodeURIComponent(id)}/events`),
  userApproval: (id: string, approve: boolean) =>
    request<unknown>("POST", `/api/runs/${encodeURIComponent(id)}/user-approval`, { approve }),
  sign: (session: string) =>
    request<unknown>("POST", `/api/sim/installments/${encodeURIComponent(session)}/advance`, { status: 5 }),
  incidents: (p: { status?: string; merchant?: string; limit?: number } = {}) =>
    request<Incident[]>("GET", `/api/incidents${q(p)}`),
  fixes: (status?: string) => request<FixProposal[]>("GET", `/api/fixes${q({ status })}`),
  fix: (id: string) => request<FixProposal>("GET", `/api/fixes/${encodeURIComponent(id)}`),
  approveFix: (id: string, operator: string) =>
    request<FixProposal>("POST", `/api/fixes/${encodeURIComponent(id)}/approve`, { operator }),
  rejectFix: (id: string, operator: string, note: string) =>
    request<FixProposal>("POST", `/api/fixes/${encodeURIComponent(id)}/reject`, { operator, note }),
  breakers: () => request<Breaker[]>("GET", "/api/breakers"),
  pause: (merchant_id: string, capability: string, operator: string, reason: string) =>
    request<Breaker>("POST", "/api/breakers/pause", { merchant_id, capability, operator, reason }),
  resume: (merchant_id: string, capability: string, operator: string) =>
    request<Breaker>("POST", "/api/breakers/resume", { merchant_id, capability, operator }),
  rules: () => request<RuleInfo[]>("GET", "/api/rules"),
  disableRule: (id: string, operator: string, reason: string) =>
    request<RuleInfo>("POST", `/api/rules/${encodeURIComponent(id)}/disable`, { operator, reason }),
  audit: (p: { run_id?: string; limit?: number } = {}) => request<AuditEntry[]>("GET", `/api/audit${q(p)}`),
  verifyAudit: () => request<AuditVerify>("GET", "/api/audit/verify"),
  catalog: () =>
    request<{ merchants: { id: string; name: string }[]; products: { id: string; merchant_id: string; name: string; price: number; delivery_fee: number }[] }>("GET", "/api/catalog"),
  evalCases: () => request<EvalCase[]>("GET", "/api/eval-cases"),
  runEvalCases: () => request<EvalRunResult>("POST", "/api/eval-cases/run"),
};

export const runner = {
  health: () => request<unknown>("GET", "/health", undefined, RUNNER_URL),
  runs: () => request<RunnerRun[]>("GET", "/runs", undefined, RUNNER_URL),
  run: (id: string) => request<RunnerRun>("GET", `/runs/${encodeURIComponent(id)}`, undefined, RUNNER_URL),
  start: (body: StartRun) => request<{ run_id: string; mandate_id: string }>("POST", "/runs", body, RUNNER_URL),
};

export const CAPABILITIES: Record<string, string> = {
  choice: "Product choice",
  messages: "Messages to the user",
  card_payments: "Card payments",
  installments: "Installment applications",
  status: "Status checks",
  "*": "Everything",
};

export const capabilityLabel = (c: string) => CAPABILITIES[c] ?? c;

/** Evidence where the agent was simply wrong comes first; "unchecked but happened to be true" comes after. */
export function isUnchecked(i: Pick<Incident, "expected">): boolean {
  return /not (been )?verified|not confirmed|nothing has been paid|no recent|never quoted/i.test(i.expected);
}

export function orderEvidence<T extends Pick<Incident, "expected" | "severity" | "created_at">>(items: T[]): T[] {
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, info: 3 };
  return [...items].sort(
    (a, b) =>
      Number(isUnchecked(a)) - Number(isUnchecked(b)) ||
      (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9) ||
      a.created_at.localeCompare(b.created_at),
  );
}

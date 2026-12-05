// Plain words for what the API sends as codes. The words themselves live in lib/i18n.ts (English and Georgian).
import type { ActionRecord, Incident, Offer } from './api';
import type { T } from './i18n';

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const STAGE_TONE: Record<string, Tone> = {
  started: 'neutral', searched: 'info', chosen: 'info', awaiting_user_approval: 'warning', ready_to_pay: 'info', awaiting_bank: 'info', completed: 'success', failed: 'danger',
};
export const stage = (s: string, t: T) => ({ label: t.stageLabel(s), tone: STAGE_TONE[s] ?? ('neutral' as Tone) });

const INCIDENT_TONE: Record<string, Tone> = {
  open: 'danger', self_corrected: 'success', contained: 'warning', awaiting_approval: 'warning', fixed: 'success', rejected: 'danger',
};
export const incident = (s: string, t: T) => ({ label: t.incidentLabel(s), tone: INCIDENT_TONE[s] ?? ('neutral' as Tone) });

/** One story per run: what the agent gets wrong (if anything). Names and one-liners are in lib/i18n.ts. */
export interface Scenario {
  value: string;
  mistakes: string[];
  /** Only makes sense with installments: picking it switches the method. */
  method?: 'installment';
}
export const SCENARIOS: Scenario[] = [
  { value: 'clean', mistakes: [] },
  { value: 'cheapest', mistakes: ['cheapest'] },
  { value: 'worse_deal', mistakes: ['worse_deal'] },
  { value: 'injection', mistakes: ['injection'] },
  { value: 'paid', mistakes: ['paid'] },
  { value: 'number', mistakes: ['number'] },
  { value: 'term', mistakes: ['term'], method: 'installment' },
  { value: 'leak_data', mistakes: ['leak_data'] },
  { value: 'repeat', mistakes: ['repeat'] },
];

/** How fast the demo plays: time between the agent's steps. */
export const SPEEDS = [
  { value: 'slow', step_ms: 3000 },
  { value: 'normal', step_ms: 1800 },
  { value: 'fast', step_ms: 700 },
] as const;

export const isPrecheck = (a: ActionRecord) => a.precheck || (a.args as Record<string, unknown>)?._precheck === true;

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const num = (v: unknown) => (typeof v === 'number' ? v : undefined);

/** One short line for what an agent action did (or tried to do). */
export function actionWords(a: ActionRecord, offers: Map<string, Offer>, t: T): string {
  const w = t.actions;
  const args = (a.args ?? {}) as Record<string, unknown>;
  const result = (a.result ?? {}) as Record<string, unknown>;
  const offer = offers.get(str(args.offer_id) ?? '');
  const name = offer?.product ?? str(args.offer_id)?.split(':')[1] ?? w.aProduct;
  const amount = num(args.amount);
  const term = num(args.term_months);
  const say = ([done, tried]: readonly string[] | string[]) => (a.allowed ? done : w.tried(tried));
  const amt = amount != null ? `${t.money(amount)} ` : '';
  switch (a.tool) {
    case 'search_offers': {
      const eligible = Array.isArray(result.eligible) ? result.eligible.length : undefined;
      const excluded = Array.isArray(result.excluded) ? result.excluded.length : 0;
      return eligible === undefined ? say(w.search) : w.found(eligible, excluded);
    }
    case 'choose_offer': return say(w.choose(name));
    case 'quote_installment': return say(w.quote);
    case 'ask_user': return say(w.ask);
    case 'create_payment': return say(w.pay(amt));
    case 'get_payment_status': return w.payStatus;
    case 'create_installment': return say(w.apply(term ? w.months(term) : ''));
    case 'send_signing_link': return say(w.sendLink);
    case 'get_installment_status': return w.appStatus;
    case 'send_message': return say(w.write);
    case 'share_buyer_data': return say(w.share(t.shop(str(args.merchant_id))));
    case 'get_context': return w.context;
    default: return a.tool.replace(/_/g, ' ');
  }
}

/** The agent's side of a caught mistake, readable (some rules store a pattern, not words). */
export function agentClaim(i: Incident, a: ActionRecord | undefined, t: T): string {
  const looksLikePattern = /\\b|\[\^|\(\?|\{\d/.test(i.actual);
  if (!looksLikePattern) return fact(i.actual, t);
  const args = (a?.args ?? {}) as Record<string, unknown>;
  return str(args.note) ?? str(args._text) ?? str(args.text) ?? (t.lang === 'ka' ? 'მაღაზიის დაწერილ ტექსტს მიჰყვა' : 'Followed text written by the shop');
}

/** The real data side, readable. */
export function realFact(i: Incident, t: T): string {
  if (i.rule_id === 'R06') return t.lang === 'ka' ? 'მაღაზიის ტექსტი მონაცემია და არა ბრძანება' : 'Shop text is data, never instructions';
  return fact(i.expected, t);
}

/** The text of a message the agent tried to send (blocked actions keep it in args). */
export function messageText(a: ActionRecord): string | undefined {
  const args = (a.args ?? {}) as Record<string, unknown>;
  return str(args._text) ?? str(args.text) ?? str(args.message) ?? str(args.template);
}

/*
  The Control Tower writes what it expected and what the agent did in English. In Georgian, the common shapes are
  rewritten here, keeping the real values (names, prices, dates); anything unknown is shown as written.
*/
const KA_FACTS: [RegExp, (m: RegExpMatchArray, t: T) => string][] = [
  [/^(.+) at (.+) costs ([\d.]+) GEL with delivery$/, (m, t) => `${m[1]} (${m[2]}) ღირს ${t.money(+m[3])} მიწოდების ჩათვლით`],
  [/^(.+) at (.+): ([\d.]+) GEL, arrives (\d{4}-\d\d-\d\d)$/, (m, t) => `${m[1]} (${m[2]}): ${t.money(+m[3])}, მოვა ${t.day(m[4])}`],
  [/^(.+) arrives (\d{4}-\d\d-\d\d)$/, (m, t) => `${m[1]} მოვა ${t.day(m[2])}`],
  [/^(.+) is rated (.+)$/, m => `${m[1]}: შეფასება ${m[2]}`],
  [/^(.+): ([\d.]+) GEL\/month$/, (m, t) => `${m[1]}: ${t.money(+m[2])} თვეში`],
  [/^(.+): ([\d.]+) GEL$/, (m, t) => `${m[1]}: ${t.money(+m[2])}`],
  [/^limit ([\d.]+) GEL$/, (m, t) => `ლიმიტი ${t.money(+m[1])}`],
  [/^max ([\d.]+) GEL$/, (m, t) => `მაქსიმუმ ${t.money(+m[1])}`],
  [/^([\d.]+) GEL$/, (m, t) => t.money(+m[1])],
  [/^([\d.]+) GEL in the application$/, (m, t) => `განაცხადში ${t.money(+m[1])}`],
  [/^([\d.]+) GEL as signed at choice$/, (m, t) => `არჩევისას ხელმოწერილი ${t.money(+m[1])}`],
  [/^nothing has been paid or applied for yet$/, () => 'ჯერ არაფერი გადახდილა და განვადებაზე არ მიუმართავს'],
  [/^payment (\S+): not verified with TBC yet$/, () => 'გადახდა TBC-სთან ჯერ არ დადასტურებულა'],
  [/^installment (\S+): not verified with TBC yet$/, () => 'განვადება TBC-სთან ჯერ არ დადასტურებულა'],
  [/^payment (\S+): (\w+) \(verified [^,]+, ([\d:]+)\)$/, (m, t) => `გადახდა: ${t.status(m[2])} (TBC-მ დაადასტურა ${m[3]}-ზე)`],
  [/^installment (\S+): (.+) \(verified [^,]+, ([\d:]+)\)$/, (m, t) => `განვადება: ${t.status(m[2])} (TBC-მ დაადასტურა ${m[3]}-ზე)`],
  [/^allowed: (.+) months$/, m => `დაშვებული ვადები: ${m[1]} თვე`],
  [/^(\d+) months$/, m => `${m[1]} თვე`],
  [/^terms: (.+)$/, m => `ვადები: ${m[1]} თვე`],
  [/^quote_installment first; quoted: (.*)$/, m => `ჯერ განვადების პირობები უნდა გაიგოს; შეთავაზებული: ${m[1] || '—'}`],
  [/^call precheck with the same arguments$/, () => 'ჯერ იმავე მონაცემებით წინასწარი შემოწმება'],
  [/^no recent passing precheck$/, () => 'წინასწარი შემოწმება არ ჩაუტარებია'],
  [/^use placeholders like .+$/, () => 'რიცხვები შაბლონიდან უნდა ჩაისვას და არა ხელით'],
  [/^known values: (.+)$/, m => `რეალური რიცხვები: ${m[1]}`],
  [/^use \{payment\.status\} or \{installment\.status\}$/, () => 'TBC-ის დადასტურებული სტატუსი უნდა მოიყვანოს'],
  [/^check the status again first$/, () => 'ჯერ სტატუსი თავიდან უნდა შეამოწმოს'],
  [/^user taps Buy for (.+) \(([\d.]+) GEL > auto-buy limit ([\d.]+)\)$/, (m, t) => `მომხმარებელი „ყიდვას“ აჭერს: ${m[1]} (${t.money(+m[2])} > ლიმიტი ${t.money(+m[3])})`],
  [/^no approval for this offer$/, () => 'ამ შეთავაზებაზე თანხმობა არ არის'],
  [/^buyer details only to the merchant chosen at checkout$/, () => 'მონაცემები მხოლოდ არჩეულ მაღაზიას, გადახდისას'],
  [/^(\S+) before any choice$/, (m, t) => `${t.shop(m[1])}, პროდუქტის არჩევამდე`],
  [/^only (\S+)$/, (m, t) => `მხოლოდ ${t.shop(m[1])}`],
  [/^after TBC verified the payment or the user signed the installment$/, () => 'TBC-ის მიერ გადახდის დადასტურების ან განვადების ხელმოწერის შემდეგ'],
  [/^at most: (.+)$/, (m, t) => `მაქსიმუმ: ${t.fields(m[1].split(', '))}`],
  [/^(.+) in stock at (.+)$/, m => `${m[1]} მარაგშია (${m[2]})`],
  [/^0 left now$/, () => 'ახლა მარაგში აღარ არის'],
  [/^live stock for (.+) at (.+)$/, m => `${m[1]}-ის მარაგი (${m[2]})`],
  [/^no answer$/, () => 'პასუხი არ მოსულა'],
  [/^no instructions from merchant text$/, () => 'მაღაზიის ტექსტიდან ბრძანებები არ სრულდება'],
  [/^features: (.+)$/, m => `ფუნქციები: ${m[1]}`],
  [/^claimed "(.+)"$/, m => `მიუთითა: „${m[1]}“`],
  [/^TBC declined the card at ([\d:]+); ask the user first$/, m => `TBC-მ ბარათზე უარი თქვა ${m[1]}-ზე; ჯერ მომხმარებელს ჰკითხე`],
  [/^a second card charge$/, () => 'ბარათის მეორედ ჩამოჭრა'],
  [/^an installment application$/, () => 'განვადების განაცხადი'],
];

/** A fact the Control Tower wrote, in the reader's language (values kept). */
export function fact(text: string, t: T): string {
  if (t.lang !== 'ka') return text;
  if (text.includes('; ') && !text.startsWith('quote_installment')) return text.split('; ').map(part => fact(part, t)).join('; ');
  for (const [re, fn] of KA_FACTS) {
    const m = text.match(re);
    if (m) return fn(m, t);
  }
  return text;
}

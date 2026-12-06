// Control-plane state, hash-chained audit log, event stream, mock SMS gateway, step-up OTP.
// Deterministic code only: nothing here calls an LLM.
import fs from 'fs'; import crypto from 'crypto';
const D = new URL('../data/', import.meta.url); fs.mkdirSync(D, { recursive: true });
// Only the control-plane server writes the audit chain. Scripts that import the rails (e2e-solana, …) write their own
// file, so a second process can never fork the chain (seen once during the build; DECISIONS #41).
const MAIN = /src[\\/]server(\.js)?$/.test(process.argv[1] || '');
// One writer: a second server process from this tree (or a script started as src/server) refuses to start.
// The lock is taken with O_EXCL; a lock whose pid is not a live `src/server` process (crash, reused pid) is stale.
if (MAIN) { const LOCK = new URL('audit.lock', D);
  const holder = () => { try { const pid = +fs.readFileSync(LOCK, 'utf8'); const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'); return /src[\/]server\.js(\0|$)/.test(cmd) ? pid : 0; } catch { return 0; } };
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(LOCK, String(process.pid), { mode: 0o600, flag: 'wx' }); break; }
    catch (e) { if (e.code !== 'EEXIST' || i > 2) throw e; const pid = holder(); if (pid && pid !== process.pid) throw new Error(`audit chain locked by running server ${pid}; stop it first (run.sh does)`); fs.rmSync(LOCK, { force: true }); }
  }
  const release = () => { try { if (+fs.readFileSync(LOCK, 'utf8') === process.pid) fs.rmSync(LOCK); } catch {} };
  process.on('exit', release); for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0)); }
const AUDIT = new URL(MAIN ? 'audit.jsonl' : 'audit-tools.jsonl', D), HEAD = new URL(MAIN ? 'audit.head' : 'audit-tools.head', D), KEYF = new URL('audit.key', D);
if (!fs.existsSync(KEYF)) fs.writeFileSync(KEYF, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const AKEY = fs.readFileSync(KEYF, 'utf8');
const mac = s => crypto.createHmac('sha256', AKEY).update(s).digest('hex');
export const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
export const rid = (p, n = 5) => p + crypto.randomBytes(n).toString('hex');
export const PHONE_DEFAULT = process.env.DEMO_PHONE || '+995555123456';
export const C_BASE = process.env.PUBLIC_BASE || `http://${process.env.HOST || '100.80.255.1'}:${process.env.PORT || 8880}`;
export const Z_BASE = process.env.ZOOMMER_URL || 'http://100.80.255.1:4300';

let count = 0, prev = '0'.repeat(64);
try { const h = JSON.parse(fs.readFileSync(HEAD, 'utf8')); prev = h.hash; count = h.count; } catch {}
// Rotation anchor: when a log is archived (data/audit.rotation.json written by the operator), the new chain's first entry
// records the archived file and its last hash, so the two segments stay linked.
setTimeout(() => { const RF = new URL('audit.rotation.json', D); if (MAIN && fs.existsSync(RF)) { audit('audit.rotated', JSON.parse(fs.readFileSync(RF, 'utf8')), 'warn'); fs.unlinkSync(RF); } }, 0);
const listeners = new Set(); export const onEvent = f => { listeners.add(f); return () => listeners.delete(f); };
export const emit = (type, data) => listeners.forEach(f => { try { f({ kind: 'event', type, data, at: new Date().toISOString() }); } catch {} });

// Hash-chained, append-only audit log. level: info | ok | warn | block
export function audit(type, data = {}, level = 'info') {
  const e = { at: new Date().toISOString(), type, level, data, prev }; e.hash = mac(JSON.stringify(e)); prev = e.hash; count++;
  fs.appendFileSync(AUDIT, JSON.stringify(e) + '\n'); fs.writeFileSync(HEAD, JSON.stringify({ hash: prev, count }));
  listeners.forEach(f => { try { f({ kind: 'audit', ...e }); } catch {} }); return e;
}
export function verifyChain() {
  let p = '0'.repeat(64), n = 0;
  if (!fs.existsSync(AUDIT)) return { ok: count === 0, entries: 0 };
  try {
    for (const l of fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean)) {
      const e = JSON.parse(l), { hash, ...rest } = e;
      if (rest.prev !== p || mac(JSON.stringify(rest)) !== hash) return { ok: false, broken_at: n }; p = hash; n++;
    }
  } catch { return { ok: false, broken_at: n, reason: 'unparseable entry' }; }
  if (n !== count || p !== prev) return { ok: false, reason: `log has ${n} entries, head says ${count}` };
  return { ok: true, entries: n, head: prev.slice(0, 16) };
}
export function recentAudit(n = 150) {
  try { return fs.readFileSync(AUDIT, 'utf8').trim().split('\n').slice(-n).map(l => JSON.parse(l)); } catch { return []; }
}

// ---- the one demo shopper (single-user demo; production = per-user rows) ----
export const S = {
  phone: PHONE_DEFAULT,
  identity: null,          // { access_token, refresh_token, expires_at, scope, linked_at } — never shown to the LLM
  pendingLink: null,       // { state, verifier, url }
  card: null,              // { rectoken, masked } — never shown to the LLM
  cardPending: null,       // flitt order id of the save-card page
  mandates: {},            // AP2-1xx -> spending / watch mandates
  payments: {},
  claims: {},
  otps: {},
  sms: [],
  chat: [],                // transcript for the UI (user/assistant/cards)
  orders: {},              // zoommer order id -> last UCP order snapshot seen via webhook / get_order
  usedNonces: new Set(), intentUsed: new Set(), guardUsed: new Set(),
  killed: false,
  raceOos: null,           // demo: product id whose last unit "another shopper" takes during our settlement
  counters: { mandate: 104 },
  links: {},              // short SMS links: 'ok/7391' -> { kind, ref, url? } (display form zoommer.ge/ok/7391)
};
export function resetState() {
  Object.assign(S, { identity: null, pendingLink: null, mandates: {}, payments: {}, claims: {}, otps: {}, sms: [], chat: [],
    orders: {}, usedNonces: new Set(), intentUsed: new Set(), guardUsed: new Set(), killed: false, raceOos: null, counters: { mandate: 104 }, links: {}, notified: {} });
}
export function chat(entry) {
  const e = { id: rid('c_', 4), at: new Date().toISOString(), v: 0, ...entry }; S.chat.push(e);
  listeners.forEach(f => { try { f({ kind: 'chat', ...e }); } catch {} }); return e;
}
export function updateChat(id, patch) {
  const e = S.chat.find(x => x.id === id); if (!e) return; Object.assign(e, patch); e.v = (e.v || 0) + 1;   // version: a UI never lets an older snapshot overwrite a newer update
  listeners.forEach(f => { try { f({ kind: 'chat_update', ...e }); } catch {} });
}

// ---- mock SMS gateway: stands in for a Georgian SMS API (Magti/Silknet/…); the "phone" is the UI widget ----
// Short links shown in SMS as zoommer.ge/<kind>/<4 digits> (display form); the phone window opens the real page
// /<kind>/<id> on the control plane. ok links also need the 6-digit SMS code; x / ret / tbc links are bearer links (unguessable id).
export const LINK_HOST = 'zoommer.ge';
export function shortLink(kind, ref, extra = {}) {
  const have = Object.entries(S.links).find(([, v]) => v.kind === kind && v.ref === ref); if (have) return `${LINK_HOST}/${kind}/${have[0].split('/')[1]}`;
  // 6 random chars from 31 (31^6 ≈ 8.9·10⁸): short enough for an SMS, not enumerable like 4 digits (review finding 1)
  const AL = 'abcdefghjkmnpqrstuvwxyz23456789'; let n; do n = Array.from({ length: 6 }, () => AL[crypto.randomInt(AL.length)]).join(''); while (S.links[`${kind}/${n}`]);
  S.links[`${kind}/${n}`] = { kind, ref, created_at: new Date().toISOString(), ...extra }; return `${LINK_HOST}/${kind}/${n}`;
}
// Customer phone wording: plain Georgian, no protocol / crypto words (they belong in the judges' window only).
const plain = t => String(t)
  .replace(/ ?https:\/\/explorer\.solana\.com\S*/g, '').replace(/ Flitt reverse\./g, '')
  .replace(/, პრეტენზია clm_[0-9a-f]+\)/g, ')').replace(/დავა #(\S+) გაიხსნა/g, 'მოთხოვნა #$1 გადაეცა ოპერატორს')
  .replace(/თანხა escrow-ში რჩება\./g, 'თანხა დაცულია, სანამ ოპერატორი გადაწყვეტს.')
  .replace(/(მოთხოვნა|დავა) #clm_[0-9a-f]+/g, '$1').replace(/ ?პასუხს 1 სამუშაო დღეში მიიღებთ\./g, ' ოპერატორი დაგიკავშირდებათ.').replace(/ ?ადამიანი განიხილავს 1 სამუშაო დღეში\./g, '').replace(/\s+$/, '');
export function sms({ to = S.phone, from = 'Zoommer', text, kind = 'info' }) {
  text = plain(text);
  const m = { id: rid('sms_', 4), at: new Date().toISOString(), to, from, text, kind };
  S.sms.push(m); listeners.forEach(f => { try { f({ kind: 'sms', ...m }); } catch {} });
  // the audit log never stores OTP codes
  audit('sms.sent', { to, from, kind, text: kind === 'otp' ? text.replace(/\d{6}/g, '••••••') : text }, kind === 'security' ? 'block' : 'info');
  return m;
}

// ---- step-up OTP sent by the CONTROL PLANE (mandate creation, HITL approval) ----
export function sendOtp(purpose, ref, text) {
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), id = rid('otp_', 4);
  S.otps[id] = { id, purpose, ref, hash: sha256(id + code), expires: Date.now() + 5 * 60e3, tries: 0, used: false };
  sms({ from: 'Zoommer', text: text.replace('{code}', code), kind: 'otp' });
  audit('otp.sent', { otp_id: id, purpose, ref });
  return id;
}
export function checkOtp(id, code, purpose, ref) {
  const o = S.otps[id];
  if (!o || o.purpose !== purpose || o.ref !== ref) return 'unknown code request';
  if (o.used) return 'code already used';
  if (Date.now() > o.expires) return 'code expired';
  if (++o.tries > 5) return 'too many attempts';
  if (sha256(id + String(code).trim()) !== o.hash) { audit('otp.failed', { otp_id: id, purpose }, 'warn'); return 'wrong code'; }
  o.used = true; audit('otp.verified', { otp_id: id, purpose, ref }, 'ok'); return null;
}
export const gel = minor => (minor / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

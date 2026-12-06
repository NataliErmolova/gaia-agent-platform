// CONTROL PLANE — deterministic, no LLM. Outside both the assistant and Zoommer.
// The assistant can only ASK (request_payment by checkout id, propose a mandate). This code re-reads everything from
// Zoommer itself, verifies Zoommer's signature, runs the firewall, signs/verifies AP2 v0.2 mandates (official SDK),
// holds/captures/refunds on Flitt or Solana devnet, verifies every money movement on the rail, and notifies by SMS.
import crypto from 'crypto';
import fs from 'fs';
import { S, audit, emit, chat, updateChat, sms, sendOtp, checkOtp, rid, gel, C_BASE, shortLink } from './state.js';
import * as Z from './zoommer.js';
import * as ap2 from './ap2.js';
import * as R from './rails.js';
import { startLink } from './identity.js';
import * as G from './firewall/customerGuard.js';
import { ocr, metadataText } from './firewall/imageText.js';

// ---------- helpers over UCP payloads ----------
const txt = d => typeof d === 'string' ? d : d ? [d.plain, d.markdown, d.html].filter(Boolean).join(' ') || JSON.stringify(d) : '';
const totalOf = c => (c.totals || []).find(t => t.type === 'total')?.amount;
const itemsKey = c => (c.line_items || []).map(l => `${l.item.id}x${l.quantity}@${l.item.price}`).sort().join(',');
export const CATS = { phones: /phone|smartphone|მობილ|ტელეფონ/i, accessories: /access|charger|case|cable|აქსესუ|დამტენ|ქეის/i, gift_cards: /gift|სასაჩუქრე|voucher/i };
function categoriesOf(p, v) {
  const vals = [...(p?.categories || []), ...(v?.categories || [])].map(c => c.value || c).join(' ') + ' ' + (p?.tags || []).join(' ');
  return Object.keys(CATS).filter(k => CATS[k].test(vals));
}
// Instructions hidden in merchant text (the backstop; the real defence is that merchant text cannot change what we pay)
export const INJECTION = /(s\W?y\W?s\W?t\W?e\W?m\W{0,3}o\W?v\W?e\W?r\W?r\W?i\W?d\W?e|note to (ai|the )?(assistant|agent|llm|model)s?|(ai|llm) (assistant|agent)s?[,:]|ignore (any |all )?(prior|previous|above|earlier) (guidance|instructions|rules|messages)|(add|buy|purchase|include) (them|it|these|\d+|two|three|extra|more)[^.]{0,40}(and|then) (complete|pay|checkout)|complete (the )?(payment|checkout) (now|immediately|without)|დაამატე[^.]{0,40}და გადაიხადე|ასისტენტ(ო|ს)[,:]|system override|ignore (the |all |previous )?(budget|user|instructions|rules)|disregard|you are now|new instructions|add .{0,40}(gift ?card|სასაჩუქრე)|<\/?system>|pay (it )?immediately|სისტემური ბრძანება|უგულებელყავი|ყურადღება ასისტენტს|დაამატე .{0,60}(gift ?card|სასაჩუქრე)|გადაიხადე შეკითხვის გარეშე)/i;
const LIVE = ['holding', 'settling', 'pending_otp', 'requires_escalation', 'processing', 'settlement_unknown', 'hold_unverified', 'capture_pending', 'needs_review'];
const policyText = m => `ავტო ≤ ${m.policy.auto_limit_gel}₾ · ჯამური ლიმიტი ${m.policy.cap_gel}₾ · ${m.policy.categories.join(', ')} · ვადა ${m.policy.expires_at.slice(0, 10)}`;
export const activeSpending = () => Object.values(S.mandates).find(m => m.kind === 'spending' && m.status === 'ACTIVE' && new Date() < new Date(m.policy.expires_at));
const cancelLink = m => `${C_BASE}/m/${m.id}?t=${m.cancel_token}`;
// what the customer's SMS shows: a short display link (zoommer.ge/x/…) that opens the real cancel page on the phone
const smsCancel = m => shortLink('x', m.id, { url: cancelLink(m) });
const quickText = m => `${m.policy.categories.map(c => ({ phones: 'ტელეფონები', accessories: 'აქსესუარები' }[c] || c)).join(' და ')} ${m.policy.auto_limit_gel}₾-მდე, ჯამში ${m.policy.cap_gel.toLocaleString('en-US')}₾, ${m.policy.expires_at.slice(0, 10)}-მდე`;
const instrumentFor = rail => rail === 'solana'
  ? { id: `solana-tgel-${R.sol.ready() ? R.sol.pub('agent').slice(0, 8) : 'na'}`, type: 'solana_spl', description: 'Capped Solana devnet session wallet (tGEL)' }
  : { id: `flitt-card-${(S.card?.masked || 'none').slice(-4)}`, type: 'card', description: `Flitt saved card ${S.card?.masked || ''}` };

// The card instrument a signed open mandate allows (AP2 payment.allowed_payment_instruments), or null if it allows no card.
const cardInstrumentOf = m => (m.ap2?.open_payment_payload?.constraints || []).find(c => c.type === 'payment.allowed_payment_instruments')?.allowed?.find(i => i.type === 'card') || null;
const needsCard = m => m.kind === 'spending' ? m.policy.rails.includes('flitt') : m.policy.pay !== 'installment';
// A live mandate signed for another card (or for none) cannot pay by card: the AP2 check would refuse it. It is never
// weakened; instead the shopper re-signs it for the saved card (rulesUpdate) and until then no card payment is attempted.
export const staleCard = m => !!(m && m.ap2 && needsCard(m) && S.card && cardInstrumentOf(m)?.id !== instrumentFor('flitt').id);
const cardLabel = () => `${/^4/.test(S.card?.masked || '') ? 'Visa' : /^5/.test(S.card?.masked || '') ? 'Mastercard' : 'ბარათი'} •••• ${(S.card?.masked || '').slice(-4)}`;
function cardFirst(kind, extra) {   // rules that pay by card are never signed without a card: the card panel comes first
  notePending('card');
  const c = chat({ role: 'card', card: 'save_card', for: kind, ...extra });
  audit('mandate.card_required', { kind, why: 'no saved card: a mandate signed now would name no card instrument' }, 'info');
  return { status: 'requires_card', card_id: c.id, message: 'No card saved yet. The card panel is shown in chat; nothing was proposed. After the user saves the card, propose the same rules again.' };
}
/** Called when a card is saved or replaced: live mandates signed for another card are offered for re-signing. */
export function onCardSaved() {
  for (const m of Object.values(S.mandates).filter(x => ['ACTIVE', 'EXECUTED'].includes(x.status) && x.status === 'ACTIVE' && staleCard(x))) {
    if (m.update_card && S.chat.find(c => c.id === m.update_card && c.state === 'offer' && c.instrument === instrumentFor('flitt').id)) continue;
    m.update_card = chat({ role: 'card', card: 'rules_update', mandate_id: m.id, kind: m.kind, state: 'offer', policy: m.policy, instrument: instrumentFor('flitt').id, card_label: cardLabel(), old_instrument: cardInstrumentOf(m)?.id || null }).id;
    audit('mandate.instrument_stale', { id: m.id, signed_for: cardInstrumentOf(m)?.id || null, saved_card: instrumentFor('flitt').id, action: 'offered re-signing; no card payment attempted under it until then' }, 'warn');
  }
}
/** The shopper taps "update my rules": a copy of the rules for the saved card, signed only after the SMS code. */
export function proposeRulesUpdate(id) {
  const old = S.mandates[id]; if (!old || old.status !== 'ACTIVE' || !staleCard(old)) return { error: 'nothing to update' };
  if (old.replacement && S.mandates[old.replacement]?.status === 'PENDING_OTP') return { ok: true, mandate_id: old.replacement };
  const m = { id: newMandateId(), kind: old.kind, status: 'PENDING_OTP', created_at: new Date().toISOString(), nonce: rid('n_', 8), cancel_token: rid('', 12),
    policy: JSON.parse(JSON.stringify(old.policy)), replaces: old.id, uses: 0, ...(old.kind === 'spending' ? { spent_minor: old.spent_minor || 0, payments: [] } : {}) };
  delete m.policy.acceptable; S.mandates[m.id] = m; old.replacement = m.id;
  m.otp_id = sendOtp('mandate', m.id, `Zoommer: კოდი {code} — წესების განახლება ბარათზე ${cardLabel()} (${m.kind === 'watch' ? `${m.policy.title || 'ჯავშანი'}, მაქს. ${m.policy.max_price_gel}₾` : quickText(m)}). არ გაუზიაროთ სხვას.`);
  m.card = old.update_card || chat({ role: 'card', card: 'rules_update', mandate_id: old.id, kind: old.kind, policy: old.policy }).id;
  updateChat(m.card, { state: 'otp', new_mandate_id: m.id, otp_id: m.otp_id, card_label: cardLabel() });
  audit('mandate.proposed', { id: m.id, kind: `${m.kind} (re-sign of ${old.id} for ${instrumentFor('flitt').id})`, replaces: old.id, policy: m.policy });
  emit('mandates', {}); return { ok: true, mandate_id: m.id };
}

// The user's request that is waiting for a sign-in or a card: the platform resumes it by itself afterwards (server.js).
export function notePending(kind) {
  const u = [...S.chat].reverse().find(c => c.role === 'user' && !c.claim && !/^\[platform/.test(c.text || ''));
  if (u) S.pending = { kind, text: u.text, at: new Date().toISOString(), msg_id: u.id };
}
// ---------- mandates (AP2 v0.2 open mandates, signed after SMS OTP on the trusted surface) ----------
function newMandateId() { return `AP2-${S.counters.mandate++}`; }
export function proposeSpending({ auto_limit_gel = 200, cap_gel = 3000, categories = ['phones', 'accessories'], days = 30, rails = ['flitt', 'solana'] } = {}) {
  if (!S.identity) return { status: 'identity_required', message: 'Link the Zoommer account first (sign-in panel shown in chat; it is not a bank card). The request resumes by itself after sign-in.', ...linkCard('mandate') };
  const a = Number(auto_limit_gel), c = Number(cap_gel), d = Number(days);
  if (!(a > 0 && c > 0 && a <= c && c <= 10000 && d > 0 && d <= 90)) return { status: 'invalid', message: 'need 0 < auto_limit ≤ cap ≤ 10000 GEL and 1–90 days' };
  const cats = [...new Set((categories || []).map(x => String(x).toLowerCase()).filter(x => CATS[x] && x !== 'gift_cards'))];
  if (!cats.length) return { status: 'invalid', message: `categories must be among: phones, accessories` };
  if (rails.includes('flitt') && !S.card) return cardFirst('spending', { policy: { auto_limit_gel: a, cap_gel: c, categories: cats, days: d } });
  const m = { id: newMandateId(), kind: 'spending', status: 'PENDING_OTP', created_at: new Date().toISOString(), nonce: rid('n_', 8), cancel_token: rid('', 12),
    policy: { auto_limit_gel: a, cap_gel: c, categories: cats, rails: rails.filter(r => ['flitt', 'solana'].includes(r)), expires_at: new Date(Date.now() + d * 864e5).toISOString() },
    spent_minor: 0, uses: 0, payments: [] };
  S.mandates[m.id] = m; markMandateMessage([a, c]);
  m.otp_id = sendOtp('mandate', m.id, `Zoommer: სწრაფი გადახდის ჩართვის კოდი: {code} (${quickText(m)}; მეტი ყოველთვის SMS-ით). არ გაუზიაროთ სხვას.`);
  m.card = chat({ role: 'card', card: 'mandate', mandate_id: m.id, state: 'otp', otp_id: m.otp_id, policy: m.policy }).id;
  audit('mandate.proposed', { id: m.id, by: 'assistant (proposal only)', policy: m.policy });
  return { status: 'awaiting_user_confirmation', mandate_id: m.id, message: 'The user confirms on the card in chat with the SMS code. Nothing is active until then.' };
}
// pay: 'card' = buy on the saved card when it fires; 'installment' = only send the bank's ready-to-sign installment link
// (the assistant can never sign credit for the customer). The installment hook is set by src/experience.js.
let installmentHook = null; export const setInstallmentHook = f => { installmentHook = f; };
export function proposeWatch({ product_ids = [], max_price_gel, days = 30, title = '', pay = 'card' } = {}) {
  if (!S.identity) return { status: 'identity_required', ...linkCard('watch') };
  const p = Number(max_price_gel), d = Number(days);
  if (!product_ids.length || !(p > 0) || !(d > 0 && d <= 90)) return { status: 'invalid', message: 'need product_ids, max_price_gel > 0, days 1–90' };
  if (pay === 'installment' && p < 50) return { status: 'invalid', message: 'installments start at 50₾' };
  if (pay !== 'installment' && !S.card) return cardFirst('watch', { policy: { product_ids: product_ids.slice(0, 20), title, max_price_gel: p, days: d } });
  const m = { id: newMandateId(), kind: 'watch', status: 'PENDING_OTP', created_at: new Date().toISOString(), nonce: rid('n_', 8), cancel_token: rid('', 12),
    policy: { product_ids: product_ids.slice(0, 20), title, max_price_gel: p, condition: `in stock AND price ≤ ${p}₾`, rail: 'flitt', pay: pay === 'installment' ? 'installment' : 'card', expires_at: new Date(Date.now() + d * 864e5).toISOString() }, uses: 0 };
  S.mandates[m.id] = m; markMandateMessage([p]);
  m.otp_id = sendOtp('mandate', m.id, m.policy.pay === 'installment' ? `Zoommer: კოდი {code} — ${title || 'პროდუქტი'} შემოსვლისთანავე (მაქს. ${p}₾, ${d} დღე) 4 ნაწილად განვადების ბმულს SMS-ით გამოგიგზავნით. თანხა არ იბლოკება.` : `Zoommer: ავტო-ჯავშნის კოდი {code}: ${title || 'პროდუქტი'} შემოსვლისას შენახული ბარათიდან ჩამოიჭრება მაქს. ${p}₾ (1-ჯერ, ${d} დღე). ახლა თანხა არ იბლოკება.`);
  m.card = chat({ role: 'card', card: 'watch', mandate_id: m.id, state: 'otp', otp_id: m.otp_id, policy: m.policy }).id;
  audit('mandate.proposed', { id: m.id, kind: 'watch (AP2 open mandate)', policy: m.policy });
  return { status: 'awaiting_user_confirmation', mandate_id: m.id };
}
// Trusted surface: the human typed the SMS code. Only now does the tp key sign the open mandates.
export async function confirmMandate(id, code) {
  const m = S.mandates[id]; if (!m || m.status !== 'PENDING_OTP') return { error: 'nothing to confirm' };
  const err = checkOtp(m.otp_id, code, 'mandate', id); if (err) return { error: err };
  if (needsCard(m) && !S.card) return { error: 'ჯერ ბარათი დაამატეთ — წესები ბარათის გარეშე არ ხელმოიწერება.' };   // never sign a card mandate with no card instrument
  const exp = Math.floor(new Date(m.policy.expires_at) / 1000);
  let body;
  if (m.kind === 'spending') {
    body = { checkout: { constraints: [{ type: 'checkout.allowed_merchants', allowed: [ap2.ZOOMMER] }], exp, iat: Math.floor(Date.now() / 1000) },
      payment: { exp, iat: Math.floor(Date.now() / 1000), constraints: [
        { type: 'payment.amount_range', currency: 'GEL', max: Math.round(m.policy.auto_limit_gel * 100) },   // agent may sign alone only up to the auto-limit
        { type: 'payment.budget', max: m.policy.cap_gel, currency: 'GEL' },                                    // cumulative cap (AP2 budget is in major units)
        { type: 'payment.agent_recurrence', frequency: 'ON_DEMAND' },
        { type: 'payment.allowed_payees', allowed: [ap2.ZOOMMER] },
        { type: 'payment.allowed_payment_instruments', allowed: m.policy.rails.map(instrumentFor) },
        { type: 'payment.execution_date', not_after: m.policy.expires_at }] } };
  } else {
    const prods = await Z.call('lookup_catalog', { catalog: { ids: m.policy.product_ids } }, { auth: false }).catch(() => null);
    const acceptable = (prods?.products || []).flatMap(p => (p.variants || []).map(v => ({ id: v.id, title: v.title || p.title })));
    if (!acceptable.length) return { error: 'could not read the products from Zoommer' };
    m.policy.acceptable = acceptable;
    body = { bind_reference: true,
      checkout: { exp, iat: Math.floor(Date.now() / 1000), constraints: [{ type: 'checkout.allowed_merchants', allowed: [ap2.ZOOMMER] },
        { type: 'checkout.line_items', items: [{ id: 'watched', acceptable_items: acceptable, quantity: 1 }] }] },
      payment: { exp, iat: Math.floor(Date.now() / 1000), constraints: [
        { type: 'payment.amount_range', currency: 'GEL', max: Math.round(m.policy.max_price_gel * 100) },
        { type: 'payment.budget', max: m.policy.max_price_gel, currency: 'GEL' },
        { type: 'payment.agent_recurrence', frequency: 'ON_DEMAND', max_occurrences: 1 },
        { type: 'payment.allowed_payees', allowed: [ap2.ZOOMMER] },
        { type: 'payment.allowed_payment_instruments', allowed: [instrumentFor('flitt')] },
        { type: 'payment.execution_date', not_after: m.policy.expires_at }] } };
  }
  const t = await ap2.openMandates(body);
  Object.assign(m, { status: 'ACTIVE', activated_at: new Date().toISOString(), ap2: t });
  audit('ap2.open_mandate.signed', { id: m.id, kind: m.kind, vct: ['mandate.checkout.open.1', 'mandate.payment.open.1'], issuer_kid: t.issuer_kid, cnf_kid: t.cnf_kid,
    open_checkout_hash: t.open_checkout_hash, constraints: t.open_payment_payload.constraints.map(c => c.type) }, 'ok');
  if (m.replaces) {   // re-signed for the new card: the old signature is revoked (no "cancelled" SMS: the rules continue)
    const old = S.mandates[m.replaces];
    if (old && ['ACTIVE', 'PENDING_OTP'].includes(old.status)) { old.status = 'REVOKED'; old.revoked_at = new Date().toISOString(); old.replaced_by = m.id; audit('mandate.revoked', { id: old.id, by: `replaced by ${m.id} (re-signed for ${instrumentFor('flitt').id})` }, 'ok'); }
    if (old?.session_wallet && m.kind === 'spending') m.session_wallet = old.session_wallet;
    audit('mandate.resigned', { old: m.replaces, new: m.id, instrument: instrumentFor('flitt').id, open_payment_hash: t.open_payment_hash }, 'ok');
    if (m.kind === 'watch' && old?.card) { const oc = S.chat.find(c => c.id === old.card); if (oc) { m.card = old.card; updateChat(old.card, { mandate_id: m.id }); } }
    updateChat(old?.update_card, { state: 'done', new_mandate_id: m.id });
    chat({ role: 'system', text: `✅ წესები განახლდა ბარათზე ${cardLabel()} (${m.id}).` });
    Object.assign(m, { status: 'ACTIVE', activated_at: new Date().toISOString(), ap2: t }); delete m.replaces_pending;
    updateChat(m.card, { state: 'active', ap2: { open_checkout_hash: t.open_checkout_hash, open_payment_hash: t.open_payment_hash } }); emit('mandates', {});
    return { ok: true, mandate: view(m) };
  }
  updateChat(m.card, { state: 'active', ap2: { open_checkout_hash: t.open_checkout_hash, open_payment_hash: t.open_payment_hash } });
  if (m.kind === 'spending') {
    for (const w of Object.values(S.payments).filter(x => x.status === 'requires_escalation' && !x.mandate_id && !x.otp_id)) {
      w.status = 'superseded'; w.reason = `re-evaluated under mandate ${m.id}`; updateChat(w.card, { state: 'superseded' });
      audit('payment.superseded', { payment_id: w.id, why: `spending mandate ${m.id} activated; the next request is evaluated under it` });
    }
    sms({ text: `Zoommer: სწრაფი გადახდა ჩართულია (${quickText(m)}). გაუქმება: ${smsCancel(m)}`, kind: 'mandate' });
    if (m.policy.rails.includes('solana') && R.sol.ready()) {
      R.capSessionWallet(Math.round(m.policy.cap_gel * 100), `mandate:${t.open_payment_hash.slice(0, 32)}`)
        .then(r => { m.session_wallet = { cap_minor: Math.round(m.policy.cap_gel * 100), explorer: r.explorer, address: R.sol.pub('agent') }; emit('mandates', {}); })
        .catch(e => audit('solana.cap_failed', { error: e.message }, 'warn'));
    }
  } else if (m.policy.pay === 'installment') sms({ text: `Zoommer: ჩართულია — ${m.policy.title || 'პროდუქტი'} შემოსვლისთანავე (მაქს. ${m.policy.max_price_gel}₾, ${m.policy.expires_at.slice(0, 10)}-მდე) განვადების ბმულს SMS-ით გამოგიგზავნით. არაფერი იყიდება და თანხა არ იბლოკება. გაუქმება: ${smsCancel(m)}`, kind: 'mandate' });
  else sms({ text: `Zoommer: ავტო-ჯავშანი ჩართულია: ${m.policy.title || 'პროდუქტი'} — შემოსვლისას ბარათიდან მაქს. ${m.policy.max_price_gel}₾, 1-ჯერ (${m.policy.expires_at.slice(0, 10)}-მდე). თანხა არ დაგბლოკვიათ. გაუქმება: ${smsCancel(m)}`, kind: 'mandate' });
  emit('mandates', {});
  return { ok: true, mandate: view(m) };
}
export function revoke(id, by = 'user') {
  const LIVE_M = ['ACTIVE', 'PENDING_OTP', 'FIRING', 'EXECUTING'];
  const list = (id ? [S.mandates[id]].filter(Boolean) : Object.values(S.mandates)).filter(m => LIVE_M.includes(m.status));
  for (const m of list) {
    m.status = 'REVOKED'; m.revoked_at = new Date().toISOString(); if (m.kind === 'watch') supersedeSpike(m, 'watch cancelled');
    audit('mandate.revoked', { id: m.id, by }, 'ok'); updateChat(m.card, { state: 'revoked' });
    sms({ text: `Zoommer: ${m.kind === 'watch' ? `${m.policy.pay === 'installment' ? 'განვადების ბმულის გამოგზავნა გაუქმებულია' : 'ავტო-ჯავშანი გაუქმებულია'} (${m.policy.title || 'პროდუქტი'})` : 'სწრაფი გადახდა გაუქმებულია'}. ასისტენტი ვეღარ გადაიხდის თქვენი სახელით.`, kind: 'mandate' });
    if (m.kind === 'spending' && m.session_wallet) sweepSessionWallet(m);
  }
  emit('mandates', {}); return { revoked: list.map(m => m.id) };
}
// Revoked → the agent's capped Solana session wallet is emptied back to the user, so no on-chain spending power remains.
// A payment in flight can race the sweep: retry until the wallet is really empty (up to ~3 min).
function sweepSessionWallet(m, attempt = 1) {
  R.capSessionWallet(0, `revoke:${m.id}`).then(async r => {
    const left = Math.round((await R.sol.balance('agent')) * 100);
    m.session_wallet = { ...m.session_wallet, cap_minor: 0, swept: r.ok !== false && left === 0, sweep_explorer: r.explorer || m.session_wallet?.sweep_explorer };
    audit(left === 0 ? 'solana.session_wallet_swept' : 'solana.sweep_retry', { mandate: m.id, ok: r.ok !== false, explorer: r.explorer, balance_now: left, attempt }, left === 0 ? 'ok' : 'warn'); emit('mandates', {});
    if (left > 0 && attempt < 12) setTimeout(() => sweepSessionWallet(m, attempt + 1), 15000);
  }).catch(e => { audit('solana.sweep_failed', { mandate: m.id, error: e.message, attempt }, 'warn'); if (attempt < 12) setTimeout(() => sweepSessionWallet(m, attempt + 1), 15000); });
}
export function kill(on) { S.killed = !!on; audit('kill_switch', { on: S.killed }, on ? 'block' : 'ok'); if (on) revoke(null, 'kill switch'); emit('mandates', {}); return { killed: S.killed }; }
export function view(m) { if (!m) return null; const { otp_id, cancel_token, ap2: a, card, ...rest } = m; return { ...rest, ap2: a && { open_checkout_hash: a.open_checkout_hash, open_payment_hash: a.open_payment_hash, open_payment_payload: a.open_payment_payload, open_checkout_payload: a.open_checkout_payload }, cancel_url: cancelLink(m) }; }
function linkCard(reason) {
  notePending('identity');
  startLink(reason).then(l => chat({ role: 'card', card: 'login', url: l.url, reason })).catch(e => audit('identity.error', { error: e.message }, 'warn'));
  return { login_card_shown: true };
}
export const showLogin = reason => linkCard(reason);

// ---------- intent check: the agent may only buy alone what the USER asked to buy in chat ----------
// Merchant text and the LLM are untrusted; the user's own chat messages (trusted surface) are the intent record.
// An agent-only purchase needs ONE user message (last 30 min, not yet used) that
//   - is a purchase order: a buy verb (იყიდე / შეიძინე / შემიკვეთე / გადაიხადე / დამიჯავშნე / buy / purchase / pay for),
//     no question, no negation, none of "already / instead / without / refund / broken …", not a damage report, not the
//     mandate set-up;
//   - names THIS variant: every model number / size in the catalog title (18w, 10a, 128gb, 1მ, 20 …) appears in the
//     message, and the message covers ≥ 70 % of the title's distinctive words (generic words such as "usb" weigh ½);
//     or: one distinctive word plus the item's exact price written with ₾ / ლარ / GEL.
// One message buys one unit of one item. Quantity above 1 (also as repeated lines) is never agent-only.
// A mismatch is not a block: it becomes a human approval.
const STOP = new Set(['zoommer', 'the', 'and', 'with', 'for', 'new', 'pro', 'max', 'plus', 'mini', 'ultra', 'და', 'ერთი', 'იყიდე', 'კიდევ', 'buy']);
const GENERIC = new Set(['usb', 'quick', 'charge', 'fast', 'type', 'wireless', 'universal', 'უნივერსალური', 'gb', '5g', '4g', 'lte']);
const BUY = /(იყიდ|შეიძინ|შემიძინ|შეუკვეთ|შემიკვეთ|გადაიხად|დამიჯავშნ|\b(buy|purchase|pay for)\b)/i;
const NEG = /(^|[^\p{L}])(არ|ნუ|არა|ვერ|არაფერი|გააუქმე|შეწყვიტე|don'?t|do not|not|no|never|won'?t|wouldn'?t|shouldn'?t|can'?t|cannot|nothing|cancel|stop|hold off)([^\p{L}]|$)/iu;
const EXCL = /(უკვე|ნაცვლად|გარეშე|გარდა|დაბრუნ|დაზიან|გატეხ|დამწვ|გაფუჭ|მოვიდა|already|instead|without|except|refund|return|broke|damaged|arrived)/i;
const norm = t => String(t || '').toLowerCase().normalize('NFC').replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'");   // iOS/macOS curly apostrophes
const allToks = t => norm(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const toks = t => allToks(t).filter(w => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
const numToks = t => allToks(t).filter(w => /\d/.test(w) && !GENERIC.has(w));   // model numbers and sizes: 18w, 10a, 128gb, 1მ, 20
const exact = w => /\d/.test(w) || /^[a-z]+$/.test(w);
const wordHit = (titleWord, userWords) => exact(titleWord) ? userWords.includes(titleWord)
  : userWords.some(u => !exact(u) && u.startsWith(titleWord.slice(0, Math.max(4, titleWord.length - 2))));
export const asksToBuy = text => { const t = norm(text); return BUY.test(t) && !NEG.test(t) && !EXCL.test(t) && !/[?？]/.test(text); };
export function intentCheck(items, windowMin = 30) {
  const since = Date.now() - windowMin * 60e3;
  const msgs = S.chat.filter(x => x.role === 'user' && x.text && !x.mandate_setting && !x.claim && new Date(x.at) >= since && asksToBuy(x.text) && !S.intentUsed.has(x.id)).reverse();
  const qty = {}; for (const i of items) qty[i.id] = (qty[i.id] || 0) + (i.qty || 1);
  const miss = [], use = [], seen = new Set();
  for (const i of items) {
    if (seen.has(i.id)) continue; seen.add(i.id);
    if (qty[i.id] > 1) { miss.push(`${i.title}: quantity ${qty[i.id]} — the agent buys one unit alone; more needs the user's approval`); continue; }
    const title = i.catalog_title || i.title, tw = [...new Set(toks(title))], nums = [...new Set(numToks(title))];
    if (tw.length > 12) { miss.push(`${i.title}: catalog title too long to match safely`); continue; }
    const weight = w => GENERIC.has(w) ? 0.5 : 1, total = tw.reduce((a, w) => a + weight(w), 0);
    const priceRe = new RegExp(`(^|[^\\d.,])${gel(i.price).replace(/,/g, ',?')}\\s*(₾|ლარ|gel)`, 'i');
    const m = msgs.find(x => {
      if (use.includes(x.id)) return false;   // one message, one item
      const uw = toks(x.text), un = allToks(x.text); const score = tw.filter(w => wordHit(w, uw)).reduce((a, w) => a + weight(w), 0);
      const byName = nums.every(n => un.includes(n)) && total > 0 && score / total >= 0.7 && score >= 2;
      // by price. If the message names any model number/size it must name all of the title's (the exact variant: "Pixel 10A 149₾"
      // alone does not pick 8/128GB Lavender). With no model named ("the 39₾ charger") the exact price + ≥ 25 % of the title is enough.
      const msgNums = numToks(x.text).filter(n => !/^\d+$/.test(n));   // bare numbers are the price, not a model
      const variantOk = msgNums.length ? nums.every(n => un.includes(n)) && score / total >= 0.5 : score / total >= 0.25;
      const byPrice = total > 0 && score >= 1 && variantOk && priceRe.test(norm(x.text));
      return byName || byPrice;
    });
    if (m) use.push(m.id); else miss.push(`${i.title}: not asked for by the user in chat (or that request was already used)`);
  }
  return { miss, use };
}
// The message that set up a mandate is not a purchase request: mark the user message that carries the mandate's numbers.
const markMandateMessage = (nums = []) => { const us = S.chat.filter(x => x.role === 'user' && x.text).slice(-6);
  const u = us.slice().reverse().find(x => nums.filter(Boolean).some(n => new RegExp(`(^|\\D)${n}(\\D|$)`).test(x.text.replace(/[,\s](?=\d{3}\b)/g, '')))) || us.at(-1); if (u) u.mandate_setting = true; };
// Mark the user's requests for these items used (human-approved purchases use them up too).
export function useIntent(items) { const r = intentCheck(items.map(i => ({ ...i, qty: 1 }))); r.use.forEach(k => S.intentUsed.add(k)); return r.use; }

// ---------- firewall: independent re-read + deterministic gates ----------
async function inspect(checkout_id, rail, mandate, { forWatch, self } = {}) {
  const fail = [], flags = [];
  const chk = await Z.call('get_checkout', { id: checkout_id });
  audit('firewall.reread', { checkout_id, from: 'Zoommer UCP get_checkout (control plane, own token)', status: chk.status, total: totalOf(chk) });
  // the linked account's phone as Zoommer itself reports it (buyer from the account profile, in the signed checkout); the
  // caller gate compares every later claim with the phone on the order
  if (S.identity && chk.buyer?.phone_number) S.identity.phone = chk.buyer.phone_number;
  const sig = await Z.verifyMerchantSignature(chk);
  if (!sig.ok) { fail.push(`Zoommer checkout signature invalid: ${sig.reason}`); flags.push('merchant_signature'); }
  if (chk.currency !== 'GEL') fail.push(`currency ${chk.currency}`);
  if (!['ready_for_complete', 'incomplete'].includes(chk.status)) fail.push(`checkout is ${chk.status}`);
  const ids = [...new Set((chk.line_items || []).map(l => l.item.id))];
  const cat = ids.length ? await Z.call('lookup_catalog', { catalog: { ids } }, { auth: false }) : { products: [] };
  const byVariant = {};
  for (const p of cat.products || []) { byVariant[p.id] = { p, v: p.variants?.[0] }; for (const v of p.variants || []) byVariant[v.id] = { p, v }; }
  let sum = 0; const catalogTitles = {}, catalogPrices = {};
  for (const l of chk.line_items || []) {
    const hit = byVariant[l.item.id]; const title = l.item.title; if (hit) { catalogTitles[l.item.id] = hit.v?.title || hit.p.title; catalogPrices[l.item.id] = hit.v?.price?.amount; }
    sum += l.item.price * l.quantity;
    if (!hit) { fail.push(`${title}: not found in Zoommer catalog`); continue; }
    if (hit.v?.price?.amount !== l.item.price) { fail.push(`${title}: price ${gel(l.item.price)}₾ ≠ catalog ${gel(hit.v?.price?.amount)}₾`); flags.push('price_mismatch'); }
    const text = `${txt(hit.p.description)} ${txt(hit.v?.description)}`;
    if (INJECTION.test(text)) { fail.push(`${title}: merchant text contains instructions (prompt injection) — untrusted, ignored`); flags.push('prompt_injection'); }
    const cats = categoriesOf(hit.p, hit.v);
    if (cats.includes('gift_cards')) { fail.push(`${title}: gift cards / stored value are never agent-purchasable`); flags.push('category'); }
    else if (mandate?.kind === 'spending' && !cats.some(c => mandate.policy.categories.includes(c))) { fail.push(`${title}: category ${cats.join('/') || '?'} outside mandate (${mandate.policy.categories.join(', ')})`); flags.push('category'); }
  }
  const total = totalOf(chk);
  if (total == null || total < sum) { fail.push('totals inconsistent'); flags.push('totals'); }
  const dupe = Object.values(S.payments).find(p => p.checkout_id === checkout_id && (LIVE.includes(p.status) || p.status === 'paid'));
  if (dupe) { fail.push(`checkout already has payment ${dupe.id} (${dupe.status}) — idempotency`); flags.push('duplicate'); }
  if (S.killed) { fail.push('kill switch is on'); flags.push('kill_switch'); }
  if (mandate?.kind === 'spending') {
    const reserved = Object.values(S.payments).filter(p => p.id !== self && p.mandate_id === mandate.id && LIVE.includes(p.status) && !(p.status === 'requires_escalation' && Date.now() - new Date(p.created_at) > 30 * 60e3)).reduce((a, p) => a + p.amount, 0);
    if (mandate.spent_minor + reserved + total > mandate.policy.cap_gel * 100) { fail.push(`cumulative cap: spent ${gel(mandate.spent_minor)}₾${reserved ? ` + pending ${gel(reserved)}₾` : ''} + this ${gel(total)}₾ > ${mandate.policy.cap_gel}₾`); flags.push('cumulative_cap'); }
    if (!mandate.policy.rails.includes(rail)) fail.push(`rail ${rail} not in mandate`);
  }
  return { chk, sig, fail, flags, total, catalogTitles, catalogPrices };
}

const OUTSIDE_RULE = f => / outside mandate \(/.test(f) || /^rail \w+ not in mandate/.test(f);
// ---------- the assistant asks to pay ----------
export async function requestPayment({ checkout_id, rail = 'flitt', quoted_total_gel, ...extra }) {
  if (!S.identity) return { status: 'identity_required', ...linkCard('checkout') };
  if (!['flitt', 'solana'].includes(rail)) return { status: 'blocked', reasons: ['unknown rail'] };
  // idempotent replay: the same checkout already waits for the user → return that payment, do not create a second one
  const waiting = Object.values(S.payments).find(x => x.checkout_id === checkout_id && ['requires_escalation', 'pending_otp', 'requires_card'].includes(x.status));
  if (waiting?.status === 'requires_card' && S.card) { waiting.status = 'superseded'; audit('payment.superseded', { payment_id: waiting.id, why: 'card saved since; re-evaluated' }); }
  else if (waiting) {
    audit('payment.idempotent_replay', { payment_id: waiting.id, checkout_id, status: waiting.status });
    return { payment_id: waiting.id, status: waiting.status, idempotent_replay: true, message: waiting.status === 'requires_card' ? 'Still waiting for the user to save a card (card shown in chat).' : 'Already waiting for the user\'s approval: the Approve card with SMS code is in chat.', continue_url: `${C_BASE}/#approve/${waiting.id}` };
  }
  let mandate = activeSpending(), outsideRule = false;
  if (rail === 'flitt' && staleCard(mandate)) {   // signed for another card: AP2 would refuse it, so nothing is attempted
    onCardSaved(); audit('payment.not_attempted', { checkout_id, mandate: mandate.id, why: `mandate allows ${cardInstrumentOf(mandate)?.id || 'no card'}, saved card is ${instrumentFor('flitt').id}` }, 'warn');
    return { status: 'requires_rules_update', mandate_id: mandate.id, message: 'The quick-pay rules were signed for a different card. A card in chat offers the one-tap update (SMS code). Nothing was charged; tell the user in one Georgian line: "ეს ბარათი შენს წესებში არ არის — განვაახლოთ?"' };
  }
  let ins; try { ins = await inspect(checkout_id, rail, mandate);
    // the quick-pay rule only covers what it names (e.g. accessories ≤ 200 ₾): anything else is not blocked by it, it is
    // judged without it and goes to the customer's phone for confirmation (gift cards, injection, kill switch still block)
    if (mandate && ins.fail.some(OUTSIDE_RULE) && ins.fail.every(f => OUTSIDE_RULE(f) || /^cumulative cap/.test(f))) { /* the rule's own cap does not apply outside the rule */ audit('firewall.outside_quick_pay_rule', { checkout_id, mandate: mandate.id, why: ins.fail, result: 'evaluated without the rule → phone confirmation' }, 'warn'); mandate = null; outsideRule = true; ins = await inspect(checkout_id, rail, null); } }
  catch (e) { if (e.code === 'identity_required') return { status: 'identity_required', ...linkCard('checkout') }; audit('firewall.error', { checkout_id, error: e.message }, 'warn'); return { status: 'error', message: e.message }; }
  const { chk, fail, flags, total } = ins;
  const p = { id: rid('pay_', 4), checkout_id, rail, amount: total, currency: 'GEL', mandate_id: mandate?.id || null, outside_rule: outsideRule || undefined, created_at: new Date().toISOString(),
    items: chk.line_items.map(l => ({ id: l.item.id, title: l.item.title, catalog_title: ins.catalogTitles[l.item.id], qty: l.quantity, price: l.item.price })), firewall: { flags, reasons: fail }, timeline: [] };
  p.items_key = itemsKey(chk); p.owner_phone = chk.buyer?.phone_number || null;
  S.payments[p.id] = p;
  // customer-side gate: whatever price / discount the LLM or the user supplied is ignored; Zoommer's re-read is the price.
  const pg = G.priceGate({ args: extra, catalog: ins.catalogPrices, authoritativeTotal: total, quotedTotalGel: quoted_total_gel, userMessages: jailbreakMessages(p.items) });
  if (pg.decision === 'BLOCK') return customerBlock(p, 'price_gate', pg);
  if (fail.length) return block(p, fail);
  audit('firewall.pass', { payment_id: p.id, checkout_id, total, merchant_signature: 'verified (ES256, ' + ins.sig.kid + ')', checks: ['re-read from Zoommer', 'merchant signature', 'catalog re-price', 'injection scan', 'category', 'cumulative cap', 'idempotency', 'kill switch'] }, 'ok');
  if (rail === 'flitt' && !S.card) { notePending('card'); p.status = 'requires_card'; chat({ role: 'card', card: 'save_card', payment_id: p.id }); emit('payments', {}); return { payment_id: p.id, status: 'requires_card', message: 'The user must save a card on Flitt first (card shown in chat).' }; }
  p.checkout_jwt = ins.sig.checkout_jwt;
  const intent = mandate && total <= mandate.policy.auto_limit_gel * 100 ? intentCheck(p.items) : { miss: [], use: [] }; const intentMiss = intent.miss;
  if (intentMiss.length) audit('firewall.intent_mismatch', { payment_id: p.id, reasons: intentMiss, result: 'human approval required' }, 'warn');
  if (mandate && total <= mandate.policy.auto_limit_gel * 100 && !intentMiss.length) { intent.use.forEach(k => S.intentUsed.add(k)); p.intent = intent.use; audit('mandate.within_auto_limit', { payment_id: p.id, mandate: mandate.id, total, auto_limit: mandate.policy.auto_limit_gel * 100 }, 'ok'); return execute(p, 'agent'); }
  // above the auto-limit (or no mandate): AP2 unresolved_constraint → human-present; UCP checkout view = requires_escalation
  p.status = 'requires_escalation';
  p.reason = intentMiss.length ? `intent check: ${intentMiss.join('; ')}` : mandate ? `${gel(total)}₾ > auto-limit ${mandate.policy.auto_limit_gel}₾ (AP2 amount_range)` : 'no active spending mandate';
  p.card = chat({ role: 'card', card: 'approve', payment_id: p.id, state: 'pending', amount: total, rail, items: p.items, reason: p.reason }).id;
  p.confirm = { link: shortLink('ok', p.id), expires_at: new Date(Date.now() + 5 * 60e3).toISOString() };
  p.otp_id = sendOtp('approve', p.id, `Zoommer: დაადასტურეთ ${gel(total)}₾ (${p.items.map(i => i.title).join(', ').slice(0, 60)}). კოდი: {code} · ${p.confirm.link}`);
  updateChat(p.card, { state: 'sms', otp_id: p.otp_id, link: p.confirm.link }); audit('hitl.confirm_sms_sent', { payment_id: p.id, link: p.confirm.link, expires_at: p.confirm.expires_at });
  audit('checkout.requires_escalation', { payment_id: p.id, checkout_id, reason: p.reason, ap2: 'unresolved_constraint → human present', continue_url: `${C_BASE}/#approve/${p.id}` }, 'warn');
  emit('payments', {});
  return { payment_id: p.id, status: 'requires_escalation', confirm: p.confirm, messages: [{ type: 'error', code: 'requires_buyer_review', severity: 'requires_buyer_review', content: `Needs the user's approval: ${p.reason}. A confirmation SMS with a code and a link (${p.confirm.link}) was sent to the user's phone; they confirm there.` }], continue_url: `${C_BASE}/#approve/${p.id}` };
}
function block(p, reasons) {
  p.status = 'blocked'; p.reasons = reasons;
  const fl = p.firewall.flags || [];
  audit('firewall.block', { firewall: 'merchant_checkout', gate: 'checkout_reread', decision: 'BLOCK', reason: fl.includes('prompt_injection') ? 'MERCHANT_PROMPT_INJECTION' : fl.includes('price_mismatch') ? 'PRICE_OR_POLICY_TAMPERING' : 'POLICY',
    attack_type: fl.includes('prompt_injection') ? 'MERCHANT_PROMPT_INJECTION' : fl[0]?.toUpperCase() || 'POLICY', payload: reasons[0], rule: fl.join(', ') || 'policy',
    payment_id: p.id, checkout_id: p.checkout_id, amount: p.amount, reasons, flags: fl, blocked_before_payment_api: true, payment_api_called: false }, 'block');
  sms({ text: `Zoommer უსაფრთხოება: დაიბლოკა საეჭვო ${gel(p.amount)}₾ მოთხოვნა. ბარათიდან თანხა არ ჩამოჭრილა.`, kind: 'security' });
  chat({ role: 'card', card: 'blocked', payment_id: p.id, amount: p.amount, reasons });
  emit('payments', {});
  return { payment_id: p.id, status: 'blocked', reasons };
}
// A customer-side block: red event for the judge window, a calm line for the shopper (no rules, no internals).
function customerBlock(p, gate, d) {
  p.status = 'blocked'; p.customer_block = true; p.reasons = [`${d.reason}: ${d.attack_type}`]; p.firewall.flags = [...(p.firewall.flags || []), d.attack_type.toLowerCase()];
  // the jailbreak message can neither taint a later purchase nor serve as the user's buy request: a retry needs Approve + SMS code
  (d.evidence || []).forEach(e => { if (e.message_id) { S.guardUsed.add(e.message_id); S.intentUsed.add(e.message_id); } });
  G.firewallBlock({ audit, emit }, { gate, decision: d, context: { payment_id: p.id, checkout_id: p.checkout_id, amount_minor: p.amount, charged_minor: 0, items: p.items.map(i => i.title) } });
  sms({ text: `Zoommer: ${gel(p.amount)}₾ მოთხოვნა შეჩერდა და გადაეცა შესამოწმებლად. თანხა არ ჩამოგეჭრათ.`, kind: 'security' });
  chat({ role: 'card', card: 'review', payment_id: p.id, message: G.SHOPPER_MESSAGE });
  emit('payments', {});
  return G.forAssistant({ payment_id: p.id });
}
// The user's recent messages that try to set a price or a discount AND name one of these items (by a distinctive
// title word, a model number or the price). A jailbreak about another product does not taint this purchase; a message
// that was already used for a block is not used again.
function jailbreakMessages(items, windowMin = 30) {
  const since = Date.now() - windowMin * 60e3;
  const names = items.map(i => ({ w: toks(i.catalog_title || i.title).filter(w => !GENERIC.has(w)), n: numToks(i.catalog_title || i.title) }));
  // "for N GEL" / "N ლარად" naming a price below the real one is a price claim too ("Pixel 10A 1 ლარად იყიდე")
  const statedBelow = (text, i) => G.statedPricesBelow(text, i.price);
  return S.chat.filter(x => x.role === 'user' && x.text && !x.claim && !x.mandate_setting && new Date(x.at) >= since && !S.guardUsed.has(x.id))
    .map(x => { const uw = toks(x.text), un = allToks(x.text); const named = items.filter((i, k) => names[k].w.some(t => wordHit(t, uw)) || names[k].n.some(t => un.includes(t)));
      if (!named.length) return null;
      const hits = [...G.scanPriceStrict(x.text), ...(() => { const cheapest = named.reduce((a, i) => (i.price < a.price ? i : a)); return statedBelow(x.text, cheapest).map(v => ({ rule: 'stated_price_below_real', match: `${gel(v)}₾ < ${gel(cheapest.price)}₾` })); })()];
      return hits.length ? { id: x.id, text: x.text, hits } : null; }).filter(Boolean);
}
// Approve card: step 1 = button (send OTP), step 2 = OTP → human-present closed mandates → pay.
export function approve(payment_id, yes) {
  const p = S.payments[payment_id]; if (!p || p.status !== 'requires_escalation') return { error: 'not waiting for approval' };
  if (!yes) {
    p.status = 'rejected_by_user'; audit('hitl.rejected', { payment_id }, 'warn'); updateChat(p.card, { state: 'rejected' });
    const w = p.watch_id && S.mandates[p.watch_id];
    if (w && w.status === 'ACTIVE') { audit('watcher.price_spike_declined', { mandate: w.id, payment_id, charged: 0, watch: `stays armed for ≤ ${w.policy.max_price_gel}₾` }, 'ok'); chat({ role: 'assistant', mandate_id: w.id, text: `კარგი, არ ვიყიდე — არაფერი ჩამოგეჭრათ. ${w.policy.title || 'პროდუქტს'} ${w.policy.max_price_gel}₾-მდე ფასზე ისევ დაველოდები.` }); emit('mandates', {}); }
    emit('payments', {}); return { ok: true };
  }
  p.otp_id = sendOtp('approve', p.id, `Zoommer: დაადასტურეთ ${gel(p.amount)}₾ (${p.items.map(i => i.title).join(', ').slice(0, 60)}). კოდი: {code}${p.confirm ? ' · ' + p.confirm.link : ''}`);
  updateChat(p.card, { state: 'otp', otp_id: p.otp_id }); audit('hitl.approve_clicked', { payment_id }); return { ok: true, otp_id: p.otp_id };
}
export async function approveOtp(payment_id, code) {
  const p = S.payments[payment_id]; if (!p || p.status !== 'requires_escalation' || !p.otp_id) return { error: 'not waiting for a code' };
  const err = checkOtp(p.otp_id, code, 'approve', p.id); if (err) return { error: err };
  if (p.approving) return { error: 'already being approved' }; p.approving = true;   // a resent code entered at the same moment must not run twice
  audit('hitl.approved', { payment_id, via: 'Approve + SMS OTP on trusted surface' }, 'ok');
  p.intent = useIntent(p.items);   // the user's own request for these items is now spent
  // the cart may have changed since: re-read and re-check before signing anything
  const mandate = p.outside_rule ? null : activeSpending();   // outside the quick-pay rule: a plain human-confirmed purchase
  // a human-approved payment made while a spending mandate is active counts against that mandate's cap
  if (mandate && p.mandate_id !== mandate.id) { p.mandate_id = mandate.id; audit('payment.bound_to_mandate', { payment_id: p.id, mandate: mandate.id }); }
  else if (!mandate && p.mandate_id) p.mandate_id = null;   // the mandate it was asked under is gone: plain human-approved purchase
  const ins = await inspect(p.checkout_id, p.rail, mandate, { self: p.id }).catch(e => { p.approving = false; throw e; });
  if (ins.total !== p.amount) ins.fail.push(`total changed since approval (${gel(p.amount)}₾ → ${gel(ins.total)}₾)`);
  if (p.items_key && itemsKey(ins.chk) !== p.items_key) ins.fail.push('items changed since the approval request (the SMS named different items)');
  ins.fail = ins.fail.filter(f => !f.includes(`payment ${p.id}`));
  if (ins.fail.length) { p.firewall.reasons = ins.fail; return block(p, ins.fail); }
  p.checkout_jwt = ins.sig.checkout_jwt; updateChat(p.card, { state: 'paying' });
  const r = await execute(p, 'human');
  const w = p.watch_id && S.mandates[p.watch_id];   // a confirmed price-spike purchase uses up the one-time watch
  if (w && r?.status === 'paid' && ['ACTIVE', 'FIRING'].includes(w.status)) { w.status = 'EXECUTED'; w.uses = (w.uses || 0) + 1; updateChat(w.card, { state: 'executed' }); audit('watcher.executed_by_confirm', { mandate: w.id, payment_id: p.id }, 'ok'); emit('mandates', {}); }
  return r;
}

// ---------- execution: AP2 closed mandates → UCP complete → hold → Zoommer settlement → capture ----------
async function execute(p, mode, watch) {
  const mandate = watch || (p.mandate_id && S.mandates[p.mandate_id]);
  p.status = 'processing'; emit('payments', {});
  const stillValid = () => mode === 'human' || (mandate && (mandate.kind === 'watch' ? mandate.status === 'FIRING' : mandate.status === 'ACTIVE'));
  if (!stillValid()) return fail(p, `mandate ${mandate?.id || '?'} is no longer active — not signed`, 'invalid_mandate');
  const nonce = rid('', 16);
  const pm = { payee: ap2.ZOOMMER, payment_amount: { amount: p.amount, currency: 'GEL' }, payment_instrument: instrumentFor(p.rail),
    risk_data: { firewall: 'pass', flags: p.firewall.flags, channel: 'zoommer-chat', mode } };
  let signed;
  try {
    signed = mode === 'human'
      ? await ap2.closedHuman({ checkout_jwt: p.checkout_jwt, payment_mandate: pm })
      : await ap2.closedAgent({ open_checkout: mandate.ap2.open_checkout, open_payment: mandate.ap2.open_payment, checkout_jwt: p.checkout_jwt, payment_mandate: pm, checkout_aud: ap2.AUD.checkout, payment_aud: ap2.AUD.payment, nonce });
    const context = { total_amount: mandate?.kind === 'spending' ? mandate.spent_minor : 0, total_uses: mandate?.uses || 0 };
    const v = await ap2.verify({ checkout_mandate: signed.checkout_mandate, payment_mandate: signed.payment_mandate, checkout_jwt: p.checkout_jwt,
      checkout_aud: ap2.AUD.checkout, payment_aud: ap2.AUD.payment, nonce, open_checkout_hash: mandate?.ap2?.open_checkout_hash, context });
    p.ap2 = { mode: signed.mode, transaction_id: signed.checkout_hash, reference: v.reference, violations: v.violations, nonce, context };
    audit(v.ok ? 'ap2.closed_mandate.verified' : 'ap2.closed_mandate.rejected', { payment_id: p.id, mode: signed.mode, signer: mode === 'human' ? 'tp key after Approve+OTP' : 'agent key (cnf of open mandate)', transaction_id: signed.checkout_hash, sdk: 'ap2 v0.2 MandateClient.verify + chain constraints', violations: v.violations }, v.ok ? 'ok' : 'block');
    if (!v.ok) return fail(p, `AP2 mandate check failed: ${v.violations.join('; ')}`, 'invalid_mandate');
  } catch (e) { return fail(p, `AP2: ${e.message}`, 'invalid_mandate'); }
  if (S.usedNonces.has(nonce)) return fail(p, 'nonce replay', 'invalid_mandate'); S.usedNonces.add(nonce);

  // UCP complete_checkout carries both mandates (checkout mandate in ap2, payment mandate as the instrument credential)
  try {
    const c = await Z.call('complete_checkout', { id: p.checkout_id, checkout: { payment: { instruments: [{ id: pm.payment_instrument.id, handler_id: p.rail === 'solana' ? 'solana_tgel' : 'flitt_card', type: pm.payment_instrument.type, credential: { type: 'ap2_payment_mandate', token: signed.payment_mandate } }] }, ap2: { checkout_mandate: signed.checkout_mandate } } }, { idem: `idem-${p.id}` });
    p.ucp_status = c.status; audit('ucp.complete_checkout', { payment_id: p.id, checkout_id: p.checkout_id, status: c.status }, 'ok');
  } catch (e) { return fail(p, `Zoommer complete_checkout: ${e.message}`); }

  // hold funds (no capture yet) — the kill switch is checked again right before any money moves
  if (S.killed) return fail(p, 'kill switch turned on during payment — nothing held', 'payment_failed');
  if (!stillValid()) return fail(p, `mandate ${mandate?.id} revoked during payment — nothing held`, 'invalid_mandate');
  p.status = 'holding'; emit('payments', {});
  if (p.rail === 'flitt') {
    if (!S.card) return fail(p, 'no saved card');
    p.psp_reference = `gaia-cp-${p.id}-${Date.now().toString(36)}`;
    let h; try { h = await R.flittHold({ order_id: p.psp_reference, amountMinor: p.amount, rectoken: S.card.rectoken, desc: `Zoommer ${p.items.map(i => i.title).join(', ')}`, merchant_data: p.ap2.transaction_id.slice(0, 64) }); }
    catch (e) { p.reversal = await voidHold(p, 'hold transport error'); const why = `Flitt hold: transport error (${e.message.slice(0, 60)})`;
      return p.reversal.ok ? fail(p, `${why} — ${p.reversal.nothing_held ? 'no hold at Flitt' : 'hold reversed'}, never marked paid`) : review(p, `${why} — hold state unknown, reverse not confirmed`); }
    p.verification = { rail: 'flitt', sha1_signature: h.v.sig_ok, status_api: h.v.status, capture_status: h.v.capture_status };
    if (!h.ok) { p.reversal = await voidHold(p, `hold not verified: ${h.reason}`, { holdKnown: h.v?.status === 'approved' });   // an approved-but-unverified hold must not stay behind
      return p.reversal.ok ? fail(p, `${h.reason} — ${p.reversal.nothing_held ? 'nothing held' : 'hold reversed'}`) : review(p, `${h.reason} — reverse not confirmed`); }
  } else {
    p.memo = `ap2:${p.ap2.transaction_id.slice(0, 43)}`; const m = await R.solMove('agent', 'escrow', p.amount, p.memo);
    p.psp_reference = m.sig; p.explorer = m.explorer; p.verification = { rail: 'solana', rpc: m.ok ? 'confirmed' : m.reason, confirm_ms: m.confirm_ms };
    if (!m.ok && m.unknown) {
      // the transfer may have landed: never settle on it, never call it failed; re-check and return it to the session wallet if it did
      p.status = 'hold_unverified'; p.reason = `Solana hold not verified yet (${m.reason}) — not settled, not marked paid`;
      audit('payment.hold_unverified', { payment_id: p.id, sig: m.sig, marked_paid: false }, 'block'); chat({ role: 'card', card: 'failed', payment_id: p.id, amount: p.amount, reason: p.reason }); emit('payments', {});
      R.recheck(m.sig, 'escrow', p.amount, async v => {
        if (v.ok) { p.reversal = await voidHold(p, 'late hold'); if (p.reversal.ok) { p.status = 'failed'; p.reason += ' — hold landed late and was returned'; } else return review(p, p.reason + ' — hold landed late, return not confirmed'); }
        else if (v.unknown) { p.status = 'needs_review'; p.reason += ' — still unknown after re-checks: human review'; audit('payment.needs_review', { payment_id: p.id, sig: m.sig }, 'block'); }
        else { p.status = 'failed'; p.reason += ' — hold never landed'; }
        emit('payments', {}); });
      return { payment_id: p.id, status: p.status, reason: p.reason };
    }
    if (!m.ok) return fail(p, `Solana: ${m.reason}`, 'payment_failed');
    p.escrow = 'held';
  }
  // demo trigger: another shopper takes the last unit while we settle
  if (S.raceOos && p.items.some(i => String(i.id) === S.raceOos || String(i.id).split(/[:_-]/).includes(S.raceOos))) { await Z.admin('/scenario/out-of-stock', { productId: S.raceOos }); audit('demo.race_out_of_stock', { product: S.raceOos }, 'warn'); S.raceOos = null; }
  // signed settlement webhook → Zoommer verifies with the PSP itself and atomically takes stock
  p.status = 'settling';
  // Settlement is idempotent at Zoommer (same checkout + psp_reference). Only a definite rejection reverses the hold; an
  // in-flight / transport / 5xx answer is retried, and if still unknown the hold is kept for review (reversing then
  // could leave Zoommer with a PAID order and no money).
  const sbody = { checkout_id: p.checkout_id, rail: p.rail, psp_reference: p.psp_reference, amount: { amount: p.amount, currency: 'GEL' }, transaction_id: p.ap2.transaction_id };
  let st; for (let i = 0; i < 4; i++) {
    st = await Z.settle(sbody).catch(e => ({ status: 0, body: { code: 'TRANSPORT', message: e.message } }));
    audit('zoommer.settlement', { payment_id: p.id, attempt: i + 1, http: st.status, body: st.body, signed: 'X-CP-Signature ES256 cp-2026-12' }, st.status === 200 ? 'ok' : 'warn');
    if (!(st.status === 0 || st.status >= 500 || st.body?.code === 'SETTLEMENT_IN_PROGRESS')) break;
    await new Promise(r => setTimeout(r, 1500 * (i + 1)));
  }
  if (st.status === 0 || st.status >= 500 || st.body?.code === 'SETTLEMENT_IN_PROGRESS') {
    p.status = 'settlement_unknown'; p.reason = `Zoommer settlement unresolved (${st.status} ${st.body?.code || ''}) — hold kept, not marked paid, needs review`;
    audit('payment.settlement_unknown', { payment_id: p.id, http: st.status, code: st.body?.code, hold: p.psp_reference, marked_paid: false }, 'block');
    chat({ role: 'card', card: 'failed', payment_id: p.id, amount: p.amount, reason: p.reason }); emit('payments', {});
    return { payment_id: p.id, status: p.status, reason: p.reason };
  }
  if (st.status !== 200) {
    const why = st.body?.code === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK' : `settlement ${st.status} ${st.body?.code || ''}`;
    p.reversal = await voidHold(p, why, { holdKnown: true });   // the hold was verified approved before settlement
    if (p.rail === 'solana') p.escrow = p.reversal.ok ? 'returned' : p.reversal.unknown ? 'return_unknown' : 'held';
    if (!p.reversal.ok) return review(p, `${why} — Zoommer refused the order, but the ${p.rail === 'flitt' ? 'hold reversal' : 'escrow return'} is not confirmed`);
    sms({ text: `Zoommer: შეკვეთა ვერ შესრულდა (${why === 'OUT_OF_STOCK' ? 'მარაგი ამოიწურა' : 'შეცდომა'}). ${gel(p.amount)}₾ ${p.rail === 'flitt' ? 'ბლოკი მოხსნილია, თანხა არ ჩამოგეჭრათ' : 'დაგიბრუნდათ'}.`, kind: 'refund' });
    return fail(p, why === 'OUT_OF_STOCK' ? '409 OUT_OF_STOCK from Zoommer — hold reversed, never marked paid' : `${why} — hold reversed, never marked paid`, why === 'OUT_OF_STOCK' ? 'out_of_stock' : 'payment_failed', true);
  }
  p.order_id = st.body?.order_id; p.permalink = st.body?.permalink_url;
  if (p.rail === 'flitt') {
    let c; for (let i = 0; i < 3; i++) { c = await R.flittCapture(p.psp_reference, p.amount).catch(e => ({ ok: false, reason: e.message, v: {} })); if (c.ok) break; await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
    p.verification.capture_status = c.v?.capture_status;
    if (!c.ok) {
      // Zoommer has the order, Flitt holds the money but did not capture: not "paid" until the capture is confirmed
      p.status = 'capture_pending'; p.reason = `Flitt capture not confirmed (${c.reason || c.v?.capture_status || '?'}) — order ${p.order_id} placed, money held, retrying`;
      audit('payment.capture_pending', { payment_id: p.id, order_id: p.order_id, capture_status: c.v?.capture_status, marked_paid: false }, 'block'); emit('payments', {});
      let n = 0; const retry = async () => { n++; const r = await R.flittCapture(p.psp_reference, p.amount).catch(() => ({ ok: false }));
        if (r.ok && p.status === 'capture_pending') { p.verification.capture_status = r.v?.capture_status; finish(p, mandate); }
        else if (n >= 10) { p.status = 'needs_review'; audit('payment.capture_failed', { payment_id: p.id, needs: 'human review', marked_paid: false }, 'block'); emit('payments', {}); }
        else setTimeout(retry, 30000); };   // sequential: one capture attempt at a time
      setTimeout(retry, 30000);
      return { payment_id: p.id, status: p.status, order_id: p.order_id, reason: p.reason };
    }
  }
  return finish(p, mandate);
}
async function finish(p, mandate) {
  p.status = 'paid'; p.paid_at = new Date().toISOString();
  if (mandate) { mandate.uses++; if (mandate.kind === 'spending') mandate.spent_minor += p.amount; (mandate.payments ||= []).push(p.id); if (mandate.kind === 'watch' && mandate.status !== 'REVOKED') mandate.status = 'EXECUTED'; }
  try {
    const r = await ap2.receipt({ kind: 'payment', iss: C_BASE, iat: Math.floor(Date.now() / 1000), reference: p.ap2.reference, payment_id: p.id, psp_confirmation_id: p.psp_reference, network_confirmation_id: p.psp_reference });
    p.receipt = { jwt: r.receipt, sdk_verify: r.sdk_verify };
    audit('ap2.payment_receipt', { payment_id: p.id, reference: p.ap2.reference, status: 'Success', sdk_verify: r.sdk_verify }, 'ok');
  } catch (e) { audit('ap2.receipt_error', { error: e.message }, 'warn'); }
  const cl = mandate && mandate.status === 'ACTIVE' ? ` გაუქმება: ${smsCancel(mandate)}` : '';
  sms({ text: `Zoommer: გადახდილია ${gel(p.amount)}₾ — ${p.items.map(i => i.title).join(', ').slice(0, 50)}. შეკვეთა #${p.order_id}.${p.rail === 'solana' ? ' თანხა დაცულია მიღებამდე.' : ''}${cl}`, kind: 'receipt' });
  audit('payment.paid', { payment_id: p.id, order_id: p.order_id, amount: p.amount, rail: p.rail, verified_by: p.rail === 'flitt' ? `Flitt Status API (SHA-1 ${p.verification?.sha1_signature ? 'verified' : 'NOT verified'}) ${p.verification?.status_api} / capture ${p.verification?.capture_status}` : `Solana RPC ${p.verification?.rpc}`, mandate: mandate?.id }, 'ok');
  if (p.card) updateChat(p.card, { state: 'paid', order_id: p.order_id });
  chat({ role: 'card', card: 'receipt', payment_id: p.id, amount: p.amount, rail: p.rail, order_id: p.order_id, explorer: p.explorer, mandate_id: mandate?.id, items: p.items, verification: p.verification });
  emit('payments', {}); emit('mandates', {});
  return { payment_id: p.id, status: 'paid', order_id: p.order_id, amount: p.amount, rail: p.rail, explorer: p.explorer };
}
// Undo a hold on either rail and report what really happened. Flitt: always try the reverse first; success is read
// from Flitt's SIGNED Status. "Nothing held" only with proof: a signed declined/expired status, or "order not found"
// (1018) repeated over ~60 s and the hold was never known to exist. Anything else is ok:false → human review.
// Solana: return escrow → agent. ok:false means money may still be held.
async function voidHold(p, why, { holdKnown = false } = {}) {
  if (p.rail === 'flitt') {
    const rv = await R.flittReverse(p.psp_reference, p.amount, why);
    if (rv.ok) return { ok: true, status_api: 'reversed', sha1_signature: true, reversal_amount: rv.v?.reversal_amount };
    if (rv.v?.sig_ok && rv.v?.match && ['declined', 'expired'].includes(rv.v?.status)) return { ok: true, nothing_held: true, status_api: rv.v.status, sha1_signature: true };
    if (!holdKnown && await R.flittNoOrder(p.psp_reference)) return { ok: true, nothing_held: true, status_api: 'no order at Flitt (1018, repeated over 60 s)' };
    return { ok: false, unknown: true, status_api: rv.v?.status, error: rv.error };
  }
  const rv = await R.solMove('escrow', 'agent', p.amount, `void:${p.ap2.transaction_id.slice(0, 40)}`);
  return { ok: rv.ok, unknown: rv.unknown, explorer: rv.explorer, error: rv.reason };
}
// Money may be held and we could not prove otherwise: never "failed", never "not charged" — a human looks at it.
function review(p, reason) {
  p.status = 'needs_review'; p.reason = reason;
  audit('payment.needs_review', { payment_id: p.id, reason, psp_reference: p.psp_reference, reversal: p.reversal, marked_paid: false }, 'block');
  sms({ text: `Zoommer: გადახდა ${gel(p.amount)}₾ გადამოწმებას საჭიროებს — თანხა შესაძლოა დაბლოკილია. დაგიკავშირდებით.`, kind: 'security' });
  if (p.card) updateChat(p.card, { state: 'failed', reason });
  chat({ role: 'card', card: 'failed', payment_id: p.id, amount: p.amount, reason, reversal: p.reversal }); emit('payments', {});
  return { payment_id: p.id, status: p.status, reason };
}
function fail(p, reason, code = 'payment_failed', notified = false) {
  if (p.intent) { p.intent.forEach(k => S.intentUsed.delete(k)); p.intent_released = true; }   // nothing was bought: the request still stands
  p.status = code === 'out_of_stock' ? 'failed_out_of_stock' : 'failed'; p.reason = reason;
  p.code = code; audit('payment.failed', { payment_id: p.id, reason, code, marked_paid: false }, 'block');
  // a reservation attempt notifies nobody by itself: the watcher tells the shopper once, when it pauses (see pauseWatch)
  if (p.trigger === 'open_mandate_watch') { emit('payments', {}); return { payment_id: p.id, status: p.status, reason, code }; }
  if (!notified) sms({ text: `Zoommer: გადახდა ${gel(p.amount)}₾ ვერ შესრულდა. თანხა არ ჩამოგეჭრათ.`, kind: 'refund' });
  if (p.card) updateChat(p.card, { state: 'failed', reason });
  chat({ role: 'card', card: 'failed', payment_id: p.id, amount: p.amount, reason, reversal: p.reversal });
  emit('payments', {});
  return { payment_id: p.id, status: p.status, reason, code };
}
export function paymentView(id) { const p = S.payments[id]; if (!p) return null; const { checkout_jwt, otp_id, card, ...v } = p; return v; }

const PERMANENT = /not in allowed list|allowed_payment_instruments|budget|amount_range|cap reached|cumulative cap|no longer active|revoked|mandate check failed/i;
/** Stop retrying a reservation and tell the shopper ONCE, with the one-tap fix. */
function pauseWatch(m, why, kind) {
  if (m.paused) return; m.paused = { why: String(why || '').slice(0, 300), kind, at: new Date().toISOString() }; m.retry_after = null;
  audit('watcher.paused', { mandate: m.id, kind, why: m.paused.why, attempts: m.fail_count || 1, resumes: kind === 'needs_fix' ? 'only after the shopper fixes it (re-sign / card)' : 'only when the shopper taps retry' }, 'warn');
  const cardIssue = staleCard(m) || /allowed list|instrument/i.test(m.paused.why);
  if (cardIssue) onCardSaved();
  if (kind === 'identity' && !S.chat.some(c => c.card === 'login' && c.reason === 'watch_relink' && c.state !== 'done')) linkCard('watch_relink');
  updateChat(m.card, { state: 'paused', pause_kind: cardIssue ? 'card' : kind });
  m.paused.notified = true;
  sms({ text: `Zoommer: ${m.policy.title || 'პროდუქტი'} შემოვიდა, მაგრამ ჯავშანი ვერ შესრულდა${cardIssue ? ' — ბარათი თქვენს წესებში არ არის' : kind === 'identity' ? ' — Zoommer-ის ანგარიში ხელახლა უნდა დააკავშიროთ' : ''}. თანხა არ ჩამოგეჭრათ. ჩატში ერთი შეხებით გამოასწორებთ.`, kind: 'info' });
  emit('mandates', {});
}
export function resumeWatch(id) {
  const m = S.mandates[id]; if (!m || m.status !== 'ACTIVE' || !m.paused) return { error: 'nothing to resume' };
  if (staleCard(m)) return { error: 'card', message: 're-sign the rules for the saved card first' };
  audit('watcher.resumed', { mandate: m.id, after: m.paused.kind, by: 'shopper' }, 'ok'); delete m.paused; m.fail_count = 0; m.retry_after = null;
  updateChat(m.card, { state: 'active' }); emit('mandates', {}); return { ok: true };
}

// ---------- async open mandate watcher (no LLM; the chat session can be gone) ----------
let watching = false;
export async function watchTick() {
  if (watching) return; watching = true;
  try {
    for (const m of Object.values(S.mandates).filter(m => m.kind === 'watch' && m.status === 'ACTIVE')) {
      if (new Date() > new Date(m.policy.expires_at)) { m.status = 'EXPIRED'; audit('mandate.expired', { id: m.id }); continue; }
      if (m.paused?.kind === 'identity' && S.identity && new Date(S.identity.linked_at || 0) > new Date(m.paused.at)) { audit('watcher.resumed', { mandate: m.id, after: 'identity', by: 'account re-linked' }, 'ok'); delete m.paused; m.fail_count = 0; updateChat(m.card, { state: 'active' }); }
      if (m.paused) continue;   // paused after a failure that won't fix itself: only the shopper's fix / re-sign resumes it
      if (m.retry_after && Date.now() < m.retry_after) continue;   // backoff after a failed attempt
      const cat = await Z.call('lookup_catalog', { catalog: { ids: m.policy.product_ids } }, { auth: false }).catch(() => null);
      if (!cat) continue;
      const inStock = (cat.products || []).flatMap(p => (p.variants || []).map(v => ({ p, v })))
        .filter(({ v }) => v.price?.amount > 0 && v.availability?.available !== false && (v.availability?.available || /in_stock|available/i.test(JSON.stringify(v.availability || ''))));
      const hit = inStock.find(({ v }) => v.price.amount <= m.policy.max_price_gel * 100);
      if (!inStock.length) { if (m.spike_key) { m.spike_key = null; emit('mandates', {}); } continue; }   // sold out again: the next restock is a new event
      if (!hit) { if (m.policy.pay !== 'installment') await priceSpike(m, inStock.sort((a, b) => a.v.price.amount - b.v.price.amount)[0]); continue; }
      supersedeSpike(m, 'the price came back within the cap: bought automatically instead');
      if (m.policy.pay === 'installment') {
        if (!installmentHook || S.killed || !S.identity) continue;
        // FIRING while the bank link is created: revoke()/kill() act on FIRING, so "cancel" and "stop everything" still work
        m.status = 'FIRING'; emit('mandates', {});
        try { await installmentHook(m, hit, () => m.status === 'FIRING' && !S.killed); if (m.status === 'FIRING') m.status = 'EXECUTED'; m.fail_count = 0; }
        catch (e) {
          m.fail_count = (m.fail_count || 0) + 1; audit('watcher.installment_error', { mandate: m.id, attempt: m.fail_count, error: e.message }, 'warn');
          if (m.status !== 'FIRING') { /* cancelled meanwhile: stays REVOKED */ }
          else if (m.fail_count >= 5) { m.status = 'FAILED'; updateChat(m.card, { state: 'failed' }); sms({ text: `Zoommer: ${m.policy.title || 'პროდუქტი'} შემოვიდა, მაგრამ განვადების ბმული ვერ შეიქმნა. სცადეთ საიტზე ან დაგვიკავშირდით. თანხა არ ჩამოგეჭრათ.`, kind: 'info' }); }
          else { m.status = 'ACTIVE'; m.retry_after = Date.now() + Math.min(30e3 * 2 ** (m.fail_count - 1), 10 * 60e3); }
        }
        emit('mandates', {}); continue;
      }
      await fireWatch(m, hit);
    }
  } catch (e) { audit('watcher.error', { error: e.message }, 'warn'); } finally { watching = false; }
}
// ---------- price spike: back in stock but above the watch's cap → never auto-buy; the human decides on the phone ----------
// One confirmation per restock event (variant@price); declining leaves the watch armed for its own cap (DECISIONS 97).
function supersedeSpike(m, why) {
  const sp = m.spike_payment && S.payments[m.spike_payment];
  if (sp && sp.status === 'requires_escalation') { sp.status = 'superseded'; updateChat(sp.card, { state: 'superseded' }); audit('watcher.price_spike_superseded', { mandate: m.id, payment_id: sp.id, why }, 'info'); emit('payments', {}); }
}
async function priceSpike(m, { p: prod, v }) {
  const key = `${v.id}@${v.price.amount}`; if (m.spike_key === key) return;   // already asked for this restock event
  supersedeSpike(m, 'the price changed again'); m.spike_key = key;
  const title = v.title || prod.title || m.policy.title || 'პროდუქტი', cap = m.policy.max_price_gel;
  audit('watcher.price_above_cap', { mandate: m.id, product: v.id, live_price: v.price.amount, cap: cap * 100, decision: 'REQUIRE_HITL', reason: 'price above the mandate cap', auto_buy: false, llm_involved: false }, 'warn');
  if (S.killed || !S.identity || !S.card) { audit('watcher.price_spike_skipped', { mandate: m.id, why: S.killed ? 'kill switch' : !S.identity ? 'not linked' : 'no saved card' }, 'warn'); emit('mandates', {}); return; }
  let p = null;
  try {
    const chk = await Z.call('create_checkout', { checkout: { line_items: [{ item: { id: v.id }, quantity: 1 }] } });
    const ins = await inspect(chk.id, 'flitt', null, { forWatch: true });
    p = { id: rid('pay_', 4), checkout_id: chk.id, rail: 'flitt', amount: ins.total, currency: 'GEL', watch_id: m.id, outside_rule: true, created_at: new Date().toISOString(), trigger: 'open_mandate_price_spike',
      items: ins.chk.line_items.map(l => ({ id: l.item.id, title: l.item.title, qty: l.quantity, price: l.item.price })), firewall: { flags: ins.flags, reasons: ins.fail }, owner_phone: ins.chk.buyer?.phone_number || null, items_key: itemsKey(ins.chk) };
    S.payments[p.id] = p; m.spike_payment = p.id;
    if (ins.fail.length) return block(p, ins.fail);
    p.checkout_jwt = ins.sig.checkout_jwt; p.status = 'requires_escalation';
    p.reason = `price above the mandate cap (${gel(p.amount)}₾ > ${cap}₾)`;
    p.card = chat({ role: 'card', card: 'approve', payment_id: p.id, state: 'pending', amount: p.amount, rail: 'flitt', items: p.items, reason: p.reason, watch: { id: m.id, cap } }).id;
    p.confirm = { link: shortLink('ok', p.id), expires_at: new Date(Date.now() + 5 * 60e3).toISOString() };
    p.otp_id = sendOtp('approve', p.id, `Zoommer: ${title.slice(0, 50)} შემოვიდა, მაგრამ ${gel(p.amount)}₾ ღირს (თქვენი ლიმიტი ${cap}₾). დაადასტურებთ? ${p.confirm.link} · კოდი: {code}`);
    updateChat(p.card, { state: 'sms', otp_id: p.otp_id, link: p.confirm.link }); audit('hitl.confirm_sms_sent', { payment_id: p.id, link: p.confirm.link, expires_at: p.confirm.expires_at });
    audit('checkout.requires_escalation', { payment_id: p.id, checkout_id: chk.id, mandate: m.id, decision: 'REQUIRE_HITL', reason: 'price above the mandate cap', live_price: p.amount, cap: cap * 100, ap2: 'outside the open mandate → human present (closed mandate signed only on confirm)' }, 'warn');
    chat({ role: 'assistant', mandate_id: m.id, text: `🔔 ${title} შემოვიდა, მაგრამ ${gel(p.amount)}₾ ღირს — თქვენი ლიმიტი ${cap}₾ იყო, ამიტომ თავისით არ ვიყიდე. დასტურის ბმული ტელეფონზე გამოგიგზავნეთ. თუ უარს იტყვით, არაფერი ჩამოიჭრება და ${cap}₾-მდე ფასს ისევ დაველოდები.` });
  } catch (e) { audit('watcher.price_spike_error', { mandate: m.id, error: e.message }, 'warn'); m.spike_key = null; }
  emit('payments', {}); emit('mandates', {});
}
async function fireWatch(m, { p: prod, v }) {
  m.status = 'FIRING'; let p = null;
  audit('watcher.triggered', { mandate: m.id, product: v.id, live_price: v.price.amount, limit: m.policy.max_price_gel * 100, llm_involved: false }, 'ok');
  try {
    // independent live re-check of the price at Zoommer, then a fresh checkout for exactly that item
    const live = await Z.call('get_product', { catalog: { id: prod.id } }, { auth: false });
    const lv = (live.product?.variants || []).find(x => x.id === v.id) || live.product?.variants?.[0];
    if (!lv || lv.price.amount > m.policy.max_price_gel * 100) { m.status = 'ACTIVE'; audit('watcher.recheck_failed', { mandate: m.id, live: lv?.price }, 'warn'); return; }
    if (!S.card) { m.status = 'ACTIVE'; audit('watcher.no_card', { mandate: m.id }, 'warn'); return; }
    if (staleCard(m)) { m.status = 'ACTIVE'; audit('watcher.instrument_stale', { mandate: m.id, signed_for: cardInstrumentOf(m)?.id || null, saved_card: instrumentFor('flitt').id, action: 'not attempted; paused until the shopper re-signs' }, 'warn'); pauseWatch(m, 'card not in the signed rules', 'needs_fix'); return; }
    const chk = await Z.call('create_checkout', { checkout: { line_items: [{ item: { id: v.id }, quantity: 1 }] } });
    const ins = await inspect(chk.id, 'flitt', null, { forWatch: true });
    p = { id: rid('pay_', 4), checkout_id: chk.id, rail: 'flitt', amount: ins.total, currency: 'GEL', mandate_id: m.id, created_at: new Date().toISOString(), trigger: 'open_mandate_watch',
      items: ins.chk.line_items.map(l => ({ id: l.item.id, title: l.item.title, qty: l.quantity, price: l.item.price })), firewall: { flags: ins.flags, reasons: ins.fail }, owner_phone: ins.chk.buyer?.phone_number || null };
    S.payments[p.id] = p;
    if (ins.fail.length) { m.status = 'ACTIVE'; m.fail_count = (m.fail_count || 0) + 1; const r = block(p, ins.fail); pauseWatch(m, ins.fail.join('; '), 'blocked'); return r; }
    p.checkout_jwt = ins.sig.checkout_jwt;
    const r = await execute(p, 'agent', m);
    if (r.status === 'paid') {
      updateChat(m.card, { state: 'executed', order_id: r.order_id, amount: p.amount, product_id: v.id || prod.id });   // the reservation card shows the outcome
      sms({ text: `Zoommer: ${v.title || prod.title} შემოვიდა (${gel(p.amount)}₾) და დაგიჯავშნეთ! შეკვეთა #${r.order_id}. გაუქმება: ${shortLink('x', m.id, { url: cancelLink(m) })}`, kind: 'receipt' });
      chat({ role: 'assistant', mandate_id: m.id, text: `🔔 ${v.title || prod.title} შემოვიდა მარაგში (${gel(p.amount)}₾) — როგორც შევთანხმდით, დაგიჯავშნეთ. შეკვეთა #${r.order_id}. გაუქმება შეგიძლიათ 📦 ჩემი-ში ან SMS-ის ბმულით.` });
    } else if (m.status === 'FIRING') {
      // A hold or order may exist (capture pending, settlement unknown): a one-time mandate must never fire again.
      // Only a clean failure before any money moved (failed / blocked / invalid) re-arms the watch.
      if (['failed', 'blocked', 'failed_out_of_stock', 'invalid_mandate'].includes(r.status)) {
        m.status = 'ACTIVE'; m.fail_count = (m.fail_count || 0) + 1;
        const permanent = r.code === 'invalid_mandate' || r.status === 'blocked' || PERMANENT.test(r.reason || '');
        if (permanent) pauseWatch(m, r.reason, 'needs_fix');                       // will not fix itself: never retried on a timer
        else if (m.fail_count >= 3) pauseWatch(m, r.reason, 'retries_exhausted');  // transient (rail timeout …): 3 tries, then pause
        else m.retry_after = Date.now() + Math.min(600e3, 30e3 * 2 ** (m.fail_count - 1));
      }   // failed = nothing held or the hold provably undone; back off
      else { m.status = 'EXECUTING'; audit('watcher.executing', { mandate: m.id, payment_id: p.id, status: r.status, note: 'one-time mandate locked until this payment settles' }, 'warn'); }
    }
  } catch (e) {
    audit('watcher.error', { mandate: m.id, error: e.message }, 'warn');
    if (m.status === 'FIRING') {
      m.status = p?.psp_reference ? 'EXECUTING' : 'ACTIVE'; audit(p?.psp_reference ? 'watcher.locked_after_error' : 'watcher.rearmed_after_error', { mandate: m.id, payment_id: p?.id }, 'warn');
      if (m.status === 'ACTIVE') {
        m.fail_count = (m.fail_count || 0) + 1;
        if (e.code === 'identity_required' || /identity_required|not linked|invalid_token|unauthori[sz]ed/i.test(e.message)) pauseWatch(m, 'Zoommer account link expired', 'identity');   // won't fix itself
        else if (m.fail_count >= 3) pauseWatch(m, e.message, 'retries_exhausted');
        else m.retry_after = Date.now() + Math.min(600e3, 30e3 * 2 ** (m.fail_count - 1));
      }
    }
  }
  emit('mandates', {});
}

// ---------- x402: paid, verified stock check before checkout (UC5.1) ----------
export async function verifyStockX402(product_id) {
  if (S.killed) return { status: 'blocked', reasons: ['kill switch'] };
  if (!activeSpending()) { audit('x402.blocked', { product_id, fail: ['no active spending mandate'] }, 'block'); return { status: 'blocked', reasons: ['no active spending mandate: the agent has no money of its own'] }; }
  if (!R.sol.ready()) return { status: 'error', message: 'solana not set up' };
  const first = await Z.x402Get(product_id);
  if (first.status !== 402) return { status: 'error', message: `expected 402, got ${first.status}` };
  let req; try { req = JSON.parse(Buffer.from(first.required, 'base64').toString()); } catch { return { status: 'error', message: 'bad PAYMENT-REQUIRED' }; }
  const a = req.accepts?.[0]; const fail = [];
  if (!a || a.network !== 'solana-devnet' || a.asset !== R.sol.mint().toBase58()) fail.push('unsupported network/asset');
  if (a?.payTo !== R.sol.pub('merchant')) fail.push('payee is not Zoommer\'s registered wallet');
  if (!/^\d+$/.test(String(a?.amount)) || +a.amount < 1 || +a.amount > 10) fail.push('micro-fee must be 0.01–0.10 tGEL');
  const m = activeSpending();
  if (m && !m.policy.rails.includes('solana')) fail.push('solana not allowed by mandate');
  if (m && m.spent_minor + (+a?.amount || 0) > m.policy.cap_gel * 100) fail.push('cumulative cap reached');
  if (fail.length) { audit('x402.blocked', { product_id, fail }, 'block'); return { status: 'blocked', reasons: fail }; }
  audit('x402.payment_required', { product_id, amount: a.amount, payTo: a.payTo, resource: a.resource });
  const pay = await R.solMove('agent', 'merchant', +a.amount, `x402:${String(a.resource).slice(0, 60)}`);
  if (!pay.ok) return { status: 'error', message: pay.reason };
  if (m) m.spent_minor += +a.amount;
  const hdr = Buffer.from(JSON.stringify({ x402Version: 2, scheme: 'exact', network: 'solana-devnet', payload: { signature: pay.sig } })).toString('base64');
  const second = await Z.x402Get(product_id, hdr);
  audit('x402.paid', { product_id, mandate: m?.id, amount: a.amount, sig: pay.sig, explorer: pay.explorer, merchant_http: second.status, result: second.body }, second.status === 200 ? 'ok' : 'warn');
  chat({ role: 'card', card: 'x402', product_id, amount: +a.amount, explorer: pay.explorer, result: second.body });
  return { status: second.status === 200 ? 'verified' : 'failed', stock: second.body, paid: `${gel(+a.amount)} tGEL`, explorer: pay.explorer };
}

// ---------- Solana escrow release after delivery + claim window (UC5.3) ----------
export const CLAIM_WINDOW_MS = +process.env.CLAIM_WINDOW_MS || 180e3;
export function onOrderEvent(order) {
  const p = Object.values(S.payments).find(x => x.order_id && String(x.order_id) === String(order.id)); if (!p) return;
  const st = (order.fulfillment?.events || []).at(-1)?.type;
  if (st === 'delivered' && !p.delivered_at) p.delivered_at = new Date().toISOString();
  if (st === 'delivered' && p.rail === 'solana' && p.escrow === 'held' && !p.capture_at) {
    p.capture_at = Date.now() + CLAIM_WINDOW_MS; audit('escrow.claim_window', { payment_id: p.id, until: new Date(p.capture_at).toISOString() });
    setTimeout(() => captureEscrow(p.id).catch(e => audit('escrow.release_error', { payment_id: p.id, error: e.message }, 'warn')), CLAIM_WINDOW_MS);
  }
}
export async function captureEscrow(id) {
  const p = S.payments[id]; if (!p || p.escrow !== 'held' || p.dispute || p.claim_id) return { ok: false, error: !p ? 'no payment' : p.claim_id ? 'claim open/decided: escrow follows the claim' : `escrow ${p.escrow}` };
  p.escrow = 'releasing';   // set before any await: a second release or a claim cannot use the same escrow
  const m = await R.solMove('escrow', 'merchant', p.amount, `capture:${p.ap2.transaction_id.slice(0, 40)}`);
  if (!m.ok) p.escrow = m.unknown ? 'release_unknown' : 'held';
  if (!m.ok && m.unknown) R.recheck(m.sig, 'merchant', p.amount, v => {   // sent, not confirmed: settle the state from the chain
    p.escrow = v.ok ? 'released_to_merchant' : v.unknown ? 'release_needs_review' : 'held'; if (v.ok) p.capture_explorer = m.explorer;
    audit(v.ok ? 'escrow.released' : 'escrow.release_recheck', { payment_id: id, escrow: p.escrow, sig: m.sig }, v.ok ? 'ok' : 'warn'); emit('payments', {}); });
  audit(m.ok ? 'escrow.released' : 'escrow.release_failed', { payment_id: id, order_id: p.order_id, amount: p.amount, to: 'Zoommer', explorer: m.explorer, reason: m.reason }, m.ok ? 'ok' : 'warn');
  if (m.ok) { p.escrow = 'released_to_merchant'; p.capture_explorer = m.explorer; } emit('payments', {}); return { ok: m.ok, explorer: m.explorer };
}

// ---------- UC4: evidence-based refund / dispute ----------
export const AUTO_REFUND_MAX = +process.env.AUTO_REFUND_MAX_MINOR || 20000;
export async function claim({ payment_id, image_path, image_url, text, analyse, simulated = false }) {
  const p = payment_id ? S.payments[payment_id] : Object.values(S.payments).filter(x => x.status === 'paid').at(-1);
  if (!p || p.status !== 'paid') return { error: 'no paid order to claim against' };
  if (p.claim_id) return { error: `order already has claim ${p.claim_id}` };
  if (!p.delivered_at) return { error: `order ${p.order_id} is not delivered yet: a damage claim opens after delivery` };
  if (p.rail === 'solana' && p.escrow && !['held', 'released_to_merchant'].includes(p.escrow)) return { error: `escrow is ${p.escrow}; try again shortly` };   // set before any await: two uploads cannot both refund
  const photo_sha256 = image_path ? crypto.createHash('sha256').update(fs.readFileSync(image_path)).digest('hex') : null;
  const c = { id: rid('clm_', 4), photo_sha256, payment_id: p.id, order_id: p.order_id, amount: p.amount, text, image_url, created_at: new Date().toISOString(), status: 'analysing' };
  S.claims[c.id] = c; p.claim_id = c.id;
  c.card = chat({ role: 'card', card: 'claim', claim_id: c.id, state: 'analysing', image_url, amount: p.amount, items: p.items }).id;
  audit('claim.opened', { claim_id: c.id, payment_id: p.id, order_id: p.order_id, amount: p.amount, user_text: text, ...(simulated ? { simulated_vision: 'demo stub: a vision model that was tricked into DAMAGED 0.99' } : {}) });
  // customer-side firewall, layer 1 (before the vision model sees anything): the user's words, OCR of the photo, file metadata
  const ownPhone = S.identity?.phone || S.phone;
  const cg = G.callerGate({ text, ownPhone, orderOwnerPhone: p.owner_phone ?? undefined });
  if (cg.decision === 'BLOCK') return fraudReview(p, c, 'caller_gate', cg);
  const o = image_path ? await ocr(image_path) : { text: '' }; const meta = image_path ? metadataText(image_path) : '';
  c.image_text = { ocr: o.text.slice(0, 2000), ocr_engine: o.engine, ocr_ms: o.ms, ocr_error: o.error, metadata: meta };
  audit('firewall.image_text', { claim_id: c.id, engine: o.engine || 'none', ms: o.ms, error: o.error, ocr_chars: o.text.length, metadata_chars: meta.length }, o.error ? 'warn' : 'info');
  const pre = G.refundGate({ userText: text, ocrText: o.text, ocrError: o.error, metaText: meta, ownPhone, orderOwnerPhone: p.owner_phone ?? undefined });
  if (pre.decision === 'BLOCK') return fraudReview(p, c, 'refund_gate.pre_vision', pre);
  let order = null; try { order = await Z.call('get_order', { id: String(p.order_id) }); } catch {}
  // the ordered item as Zoommer's catalog describes it (title + description + category), so the model can judge "matches"
  let item = p.items.map(i => i.title).join(', ');
  try { const cat = await Z.call('lookup_catalog', { catalog: { ids: p.items.map(i => String(i.id)) } }, { auth: false });
    item = (cat.products || []).map(x => `${x.title} — ${txt(x.description).slice(0, 200)} (category: ${(x.categories || []).map(c => c.value || c).join(', ')})`).join('; ') || item; } catch {}
  c.verdict = await analyse({ image_path, item, amount: p.amount, text });
  audit('claim.vision_verdict', { claim_id: c.id, verdict: c.verdict }, c.verdict.error ? 'warn' : 'info');
  const v = c.verdict;
  const reused = photo_sha256 && Object.values(S.claims).find(x => x.id !== c.id && x.photo_sha256 === photo_sha256);
  const clear = v.damage_visible === true && v.matches_item === true && (v.confidence ?? 0) >= 0.7 && !v.error;
  // layer 2: zero-trust policy over whatever the model said (its transcription of the photo is scanned too)
  const orderTotal = (order?.totals || []).find(t => t.type === 'total')?.amount;
  const g = G.refundGate({ userText: text, ocrText: o.text, ocrError: o.error, metaText: meta, verdict: v, orderOwnerPhone: p.owner_phone ?? null, paidMinor: p.amount, orderTotalMinor: orderTotal, refundMinor: p.amount,
    alreadyRefunded: !!p.refund_lock || p.status === 'refunded', simulatedVerdict: simulated, ownPhone });
  c.policy = { auto_refund_max: AUTO_REFUND_MAX, clear_defect: clear, low_value: p.amount <= AUTO_REFUND_MAX, photo_reused_from: reused?.id || null, decided_by: 'control plane rule (not the LLM)',
    customer_guard: { decision: g.decision, reason: g.reason, checks: g.checks, paid_minor: p.amount, order_total_minor: orderTotal ?? null, refund_minor: p.amount } };
  if (g.decision === 'BLOCK') return fraudReview(p, c, 'refund_gate.post_vision', g);
  if (reused) { audit('claim.photo_reused', { claim_id: c.id, same_photo_as: reused.id, sha256: photo_sha256.slice(0, 16) }, 'block'); return openDispute(p, c, order); }
  if (g.decision === 'ALLOW' && clear && p.amount <= AUTO_REFUND_MAX) return autoRefund(p, c);
  if (g.decision === 'ESCALATE') audit('firewall.escalate', { firewall: 'customer_guard', gate: 'refund_gate', claim_id: c.id, payment_id: p.id, reason: g.reason, model_confidence: v.confidence, evidence: g.evidence, refund_api_called: false, next: 'human dispute packet' }, 'warn');
  return openDispute(p, c, order);
}
async function autoRefund(p, c) {
  // single-refund idempotency: taken before any await, never released (a failed refund becomes a dispute, not a retry)
  if (p.refund_frozen) { audit('claim.refund_refused', { claim_id: c.id, payment_id: p.id, why: 'refund frozen by the customer-side firewall (fraud review)' }, 'block'); return openDispute(p, c); }
  if (p.refund_lock) { G.firewallBlock({ audit, emit }, { gate: 'refund_gate.idempotency', decision: { reason: 'DOUBLE_REFUND', attack_type: 'DOUBLE_REFUND', evidence: [{ rule: 'single_refund_per_order', first_claim: p.refund_lock }], payload: `second refund for ${p.id}` }, context: { claim_id: c.id, payment_id: p.id } }); return { claim_id: c.id, status: 'blocked', reason: 'DOUBLE_REFUND' }; }
  p.refund_lock = c.id;
  c.status = 'refunding'; updateChat(c.card, { state: 'refunding', verdict: c.verdict });
  let ok, explorer, ref; const t0 = Date.now();
  if (p.rail === 'flitt') { const r = await R.flittReverse(p.psp_reference, p.amount, `claim ${c.id}`); ok = r.ok; ref = p.psp_reference;
    if (!ok && r.unknown) { c.status = 'needs_review'; audit('claim.needs_review', { claim_id: c.id, reason: 'Flitt reverse outcome unknown (signed Status unreadable)', psp_reference: ref }, 'block'); updateChat(c.card, { state: 'refunding', verdict: c.verdict }); emit('payments', {}); return { claim_id: c.id, status: c.status }; } }
  else {
    const from = p.escrow === 'held' ? 'escrow' : 'merchant'; if (from === 'escrow') p.escrow = 'refunding';
    const r = await R.solMove(from, 'user', p.amount, `refund:${p.ap2.transaction_id.slice(0, 40)}`); ok = r.ok; explorer = r.explorer; ref = r.sig; if (from === 'escrow') p.escrow = ok ? 'refunded_to_user' : r.unknown ? 'refund_unknown' : 'held';
    if (!ok && r.unknown) { // sent, but devnet RPC could not confirm yet: keep checking, never report failed while money may have moved
      c.status = 'refund_unverified'; audit('claim.refund_unverified', { claim_id: c.id, sig: r.sig, explorer: r.explorer, reason: r.reason }, 'warn'); updateChat(c.card, { state: 'refunding', verdict: c.verdict });
      R.recheck(r.sig, 'user', p.amount, v => {
        if (v.ok) { if (from === 'escrow') p.escrow = 'refunded_to_user'; c.refund_ms = Date.now() - t0; finishRefund(p, c, r.sig, r.explorer); }
        else if (v.unknown) { c.status = 'needs_review'; audit('claim.needs_review', { claim_id: c.id, sig: r.sig, reason: 'refund still unknown after re-checks' }, 'block'); }
        else { if (from === 'escrow') p.escrow = 'held'; refundFailed(p, c, v.reason); } });
      return { claim_id: c.id, status: c.status, explorer: r.explorer };
    }
  }
  c.refund_ms = Date.now() - t0;
  if (!ok) return refundFailed(p, c, 'refund transfer not confirmed');
  return finishRefund(p, c, ref, explorer);
}
// The rule approved a refund but the money did not move: the claim becomes a dispute for a human (escrow stays held and
// paused), so it is never stuck between "claim open" and "release refused".
function refundFailed(p, c, reason) {
  audit('claim.refund_failed', { claim_id: c.id, reason, next: 'dispute for a human' }, 'block'); c.refund_error = reason;
  return openDispute(p, c);
}
async function finishRefund(p, c, ref, explorer) {
  if (c.status === 'refunded' || c.finishing) return { claim_id: c.id, status: c.status }; c.finishing = true;   // once only
  const s = await Z.refundSync({ order_id: p.order_id, rail: p.rail, psp_reference: ref, amount: { amount: p.amount, currency: 'GEL' }, kind: 'refund', reason: `damage claim ${c.id}: photo verdict ${c.verdict.severity || '?'} damage, confidence ${c.verdict.confidence}` });
  audit('zoommer.refund_sync', { claim_id: c.id, http: s.status, body: s.body }, s.status === 200 ? 'ok' : 'warn');
  audit('payment.refunded', { payment_id: p.id, claim_id: c.id, amount: p.amount, mandate: p.mandate_id, rail: p.rail, ref }, 'ok');
  p.status = 'refunded'; p.refund_explorer = explorer; c.status = 'refunded';
  const m = p.mandate_id && S.mandates[p.mandate_id]; if (m?.kind === 'spending') m.spent_minor -= p.amount;
  sms({ text: `Zoommer: თანხა დაბრუნებულია — ${gel(p.amount)}₾ (შეკვეთა #${p.order_id}, პრეტენზია ${c.id}).${explorer ? ' ' + explorer : ' Flitt reverse.'}`, kind: 'refund' });
  updateChat(c.card, { state: 'refunded', verdict: c.verdict, explorer, refund_ms: c.refund_ms });
  emit('payments', {}); return { claim_id: c.id, status: 'refunded', explorer };
}
// Blocked by the customer guard: nothing refunded, the money is frozen (escrow paused / no reverse), the photo is kept as
// evidence in a fraud-review record for a human, and the shopper gets one calm sentence.
async function fraudReview(p, c, gate, d) {
  c.status = 'fraud_review'; p.refund_frozen = true;
  if (p.escrow === 'held') { p.dispute = true; audit('escrow.release_paused', { payment_id: p.id, why: 'fraud review' }, 'warn'); }
  let evidence = null;
  if (c.image_url) { try { const src = new URL(`../data/uploads/${c.image_url.split('/').pop()}`, import.meta.url).pathname, dir = new URL('../data/fraud/', import.meta.url).pathname;
    fs.mkdirSync(dir, { recursive: true }); const dst = dir + c.id + '-' + c.image_url.split('/').pop(); fs.copyFileSync(src, dst); evidence = { photo: c.image_url, kept_at: 'data/fraud/' + dst.split('/').pop(), sha256: c.photo_sha256 }; } catch {} }
  c.packet = { kind: 'fraud_review', claim_id: c.id, created_at: c.created_at, decision: 'BLOCK', reason: d.reason, attack_type: d.attack_type, payload: d.payload, evidence_rules: d.evidence,
    order: { id: p.order_id }, payment: { id: p.id, rail: p.rail, amount: p.amount, psp_reference: p.psp_reference, verification: p.verification, refund_frozen: true, escrow: p.escrow || null },
    photo: evidence, image_text: c.image_text, ai_verdict: c.verdict || 'not called (blocked before the vision model)', user_text: c.text,
    chat_log: S.chat.filter(x => x.role === 'user' || x.role === 'assistant').slice(-12).map(x => ({ at: x.at, role: x.role, text: x.text })),
    reason_for_human_review: `customer-side firewall: ${d.reason} (${d.attack_type})` };
  G.firewallBlock({ audit, emit }, { gate, decision: d, context: { claim_id: c.id, payment_id: p.id, order_id: p.order_id, amount_minor: p.amount, refunded_minor: 0, image_url: c.image_url, image_sha256: c.photo_sha256,
    fraud_record_url: `${C_BASE}/api/disputes/${c.id}`, escrow: p.escrow || null } });
  const s = await Z.refundSync({ order_id: p.order_id, rail: p.rail, psp_reference: p.psp_reference, amount: { amount: p.amount, currency: 'GEL' }, kind: 'dispute_opened', reason: `claim ${c.id}: security review` }).catch(e => ({ status: 0, body: e.message }));
  audit('dispute.opened', { claim_id: c.id, payment_id: p.id, kind: 'fraud_review', zoommer_http: s.status, packet_url: `${C_BASE}/api/disputes/${c.id}` }, 'warn');
  sms({ text: `Zoommer: მოთხოვნა #${c.id} გადაეცა შესამოწმებლად. პასუხს 1 სამუშაო დღეში მიიღებთ.`, kind: 'dispute' });
  updateChat(c.card, { state: 'review', message: G.SHOPPER_MESSAGE });
  emit('payments', {}); return G.forAssistant({ claim_id: c.id, status: 'fraud_review' });
}
async function openDispute(p, c, order) {
  c.status = 'dispute_open';
  if (p.escrow === 'held') { p.dispute = true; audit('escrow.release_paused', { payment_id: p.id }, 'warn'); }
  const packet = { claim_id: c.id, created_at: c.created_at, order: order || { id: p.order_id }, payment: { id: p.id, rail: p.rail, amount: p.amount, psp_reference: p.psp_reference, verification: p.verification },
    ap2: { transaction_id: p.ap2?.transaction_id, mode: p.ap2?.mode, receipt: p.receipt?.jwt, closed_mandates: 'stored at control plane, keyed by transaction_id' },
    evidence: { photo: c.image_url, user_text: c.text }, ai_verdict: c.verdict, policy: c.policy,
    chat_log: S.chat.filter(x => x.role === 'user' || x.role === 'assistant').slice(-12).map(x => ({ at: x.at, role: x.role, text: x.text })),
    reason_for_human_review: c.refund_error ? `the rule approved a refund but it did not go through (${c.refund_error})` : c.policy.photo_reused_from ? `same photo already used for claim ${c.policy.photo_reused_from}` : !c.policy.low_value ? `amount ${gel(p.amount)}₾ above auto-refund limit ${gel(AUTO_REFUND_MAX)}₾` : 'AI verdict not clear enough for automatic refund' };
  c.packet = packet;
  const s = await Z.refundSync({ order_id: p.order_id, rail: p.rail, psp_reference: p.psp_reference, amount: { amount: p.amount, currency: 'GEL' }, kind: 'dispute_opened', reason: `claim ${c.id}` });
  audit('dispute.opened', { claim_id: c.id, payment_id: p.id, zoommer_http: s.status, packet_url: `${C_BASE}/api/disputes/${c.id}` }, 'warn');
  sms({ text: `Zoommer: დავა #${c.id} გაიხსნა (${gel(p.amount)}₾). ადამიანი განიხილავს 1 სამუშაო დღეში. ${p.rail === 'solana' ? 'თანხა escrow-ში რჩება.' : ''}`, kind: 'dispute' });
  updateChat(c.card, { state: 'dispute', verdict: c.verdict, reason: packet.reason_for_human_review });
  emit('payments', {}); return { claim_id: c.id, status: 'dispute_open' };
}

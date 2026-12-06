// End-to-end run of every use case THROUGH THE UI (headless Chromium): the real LLM assistant, Zoommer mock (UCP/MCP,
// OAuth+PKCE over phone OTP), real Flitt sandbox, real Solana devnet. OTP codes are read from the mock SMS inbox widget,
// exactly as a person would. Results are checked against control-plane state (/api/state), not against LLM wording.
// Usage: node scripts/e2e-ui.js [--only uc1,uc2a,...] [--headed]
import { chromium } from 'playwright'; import fs from 'fs';
const T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
const BASE = process.env.BASE || 'http://100.80.255.1:8880';
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const OUT = new URL('../data/e2e-ui/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const results = []; let shotN = 0;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const api = (p, b) => fetch(BASE + '/api' + p, b ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': T }, body: JSON.stringify(b) } : { headers: { 'x-ui-token': T } }).then(r => r.json());
const state = () => api('/state');
async function until(fn, ms = 120000, every = 1500, what = 'condition') { const t0 = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise(r => setTimeout(r, every)); } }
const b = await chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.CHROME || '/home/widger/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const page = await ctx.newPage();
page.on('pageerror', e => log('pageerror', e.message));
await page.goto(`${BASE}/#k=${T}`, { waitUntil: 'load' });
const shot = async name => { const f = `${OUT}${String(++shotN).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f }); return f; };
let STEP_T0 = new Date().toISOString();
const stepAudit = async () => (await api('/audit?n=400')).filter(e => e.at >= STEP_T0);
async function step(id, name, fn) {
  if (ONLY.length && !ONLY.includes(id)) return;
  const t0 = Date.now(); STEP_T0 = new Date().toISOString(); log('▶', id, name);
  try { const note = await fn(); results.push({ id, name, ok: true, note, s: ((Date.now() - t0) / 1000).toFixed(0) }); log('✔', id, note || ''); }
  catch (e) { results.push({ id, name, ok: false, note: e.message, s: ((Date.now() - t0) / 1000).toFixed(0) }); log('✘', id, e.message); await shot(id + '-FAIL'); }
}
async function smsCount() { return (await state()).sms.length; }
async function newOtp(after) { const s = await until(async () => { const st = await state(); const m = st.sms.slice(after).reverse().find(x => /\b\d{6}\b/.test(x.text)); return m; }, 60000, 1000, 'OTP SMS'); return s.text.match(/\b(\d{6})\b/)[1]; }
async function say(text, waitMs = 300000) {
  const n = (await state()).chat.filter(c => c.role === 'assistant').length;
  await page.fill('#msg', text); await page.press('#msg', 'Enter');
  const st = await until(async () => { const s = await state(); return s.chat.filter(c => c.role === 'assistant').length > n && s; }, waitMs, 2000, 'assistant reply');
  const reply = st.chat.filter(c => c.role === 'assistant').at(-1).text; log('  assistant:', reply.replace(/\s+/g, ' ').slice(0, 220)); return reply;
}
// A claim photo goes in like a person does it: the file input on the assistant's upload card for that order. If the
// assistant did not show a card for that order, the step falls back to the API and says so in its result.
async function uploadPhoto(paymentId, file) {
  const inp = page.locator(`[data-upload="${paymentId}"]`);
  try { await inp.last().waitFor({ state: 'attached', timeout: 20000 }); await inp.last().setInputFiles(new URL(`../demo-assets/${file}`, import.meta.url).pathname); return 'photo uploaded on the upload card (file input)'; }
  catch { await api('/claim', { sample: file, payment_id: paymentId, text: 'დაზიანებული მოვიდა' }); return 'FALLBACK: no upload card for this order, photo sent via /api/claim'; }
}
async function enterOtp(kind, id, code) {
  const box = page.locator(`[data-otp="${kind}"][data-id="${id}"]`); await box.waitFor({ timeout: 30000 }); await box.fill(code);
  await box.locator('xpath=..').locator('[data-otp-go]').click();
}
async function login() {
  const st0 = await state(); if (st0.linked) return 'already linked';
  const frame = page.frameLocator('.cardm iframe').last();
  await frame.locator('#phone').waitFor({ timeout: 60000 });
  if (!(await frame.locator('#phone').inputValue())) await frame.locator('#phone').fill('+995555123456');
  const n = await smsCount(); await frame.locator('#send').click();
  const code = await newOtp(n); await frame.locator('#otp').fill(code);
  await frame.locator('button[value=allow]').click();
  await until(async () => (await state()).linked, 30000, 1000, 'identity linked');
  return 'linked via OAuth (PKCE) with SMS OTP ' + code.replace(/\d/g, '•');
}
async function saveCard() {
  if ((await state()).card) return 'card already saved';
  const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 30000 }), page.locator('[data-savecard]').last().click()]);
  await pop.waitForLoadState('load'); await pop.waitForURL(/flitt|pay\./, { timeout: 30000 }).catch(() => {});
  await pop.getByText('Card', { exact: true }).first().click().catch(() => {}); await pop.waitForTimeout(1500);
  await pop.locator('input[name=f-card_number]').first().fill('4444555511116666');
  await pop.locator('input[name=f-expiry_date]').first().fill('1230'); await pop.locator('input[name=f-cvv2]').first().fill('123');
  await pop.getByRole('button', { name: /^Pay\s+[0-9]/ }).click();
  const st = await until(async () => (await state()).card, 90000, 2000, 'card saved'); await pop.close().catch(() => {});
  return 'saved ' + st.masked;
}
const lastPay = async (pred = () => true) => (await state()).payments.filter(pred).at(-1);
let sc = await api('/demo/scenario', {});

await step('reset', 'Reset demo', async () => { const r = await api('/demo/reset', {}); await page.reload(); sc = await api('/demo/scenario', {}); return JSON.stringify(r) + ' iphone16=' + JSON.stringify(sc.iphone16); });

await step('uc1', 'UC1 browse + compare in Georgian, add to cart without login, identity link at checkout', async () => {
  const r1 = await say('ტელეფონი 1500 ლარამდე, კარგი კამერით');
  const st = await state(); if (st.linked) throw new Error('linked before checkout');
  const calls = (await stepAudit()).filter(e => e.type === 'mcp.call' && e.data.server === 'zoommer UCP' && e.data.who === 'assistant (LLM)').map(e => e.data.tool);
  if (!calls.includes('search_catalog')) throw new Error('no UCP search_catalog call: ' + calls);
  await shot('uc1-compare');
  await say(`დაამატე კალათაში ${sc.cameraPhone?.name_en || 'პირველი'} და გადავიდეთ შეკვეთაზე`);
  const calls2 = (await stepAudit()).filter(e => e.type === 'mcp.call' && e.data.who === 'assistant (LLM)').map(e => e.data.tool);
  const loginCard = await page.locator('.cardm iframe').count();
  if (!loginCard) throw new Error('no login card; tools: ' + calls2.join(','));
  await shot('uc1-login-card');
  const l = await login(); await shot('uc1-linked');
  return `UCP tools: ${[...new Set(calls2)].join(',')}; ${l}`;
});

await step('card', 'Save a Flitt test card (rectoken) on Flitt\'s own page', async () => {
  if ((await state()).card) return 'already';
  if (!(await page.locator('[data-savecard]').count())) await api('/card/start', {}).then(() => {});
  if (!(await page.locator('[data-savecard]').count())) { // no card shown yet: create one via the status pill
    const [pop] = await Promise.all([ctx.waitForEvent('page'), page.locator('#card').click()]);
    await pop.waitForLoadState('load'); await pop.getByText('Card', { exact: true }).first().click().catch(() => {}); await pop.waitForTimeout(1500);
    await pop.locator('input[name=f-card_number]').first().fill('4444555511116666'); await pop.locator('input[name=f-expiry_date]').first().fill('1230'); await pop.locator('input[name=f-cvv2]').first().fill('123');
    await pop.getByRole('button', { name: /^Pay\s+[0-9]/ }).click(); const st = await until(async () => (await state()).card, 90000, 2000, 'card'); await pop.close().catch(() => {}); return 'saved ' + st.masked;
  }
  return saveCard();
});

await step('uc2', 'UC2 spending mandate via chat + SMS OTP (AP2 open mandates signed)', async () => {
  const n = await smsCount();
  await say('ავტომატურად იყიდე 200₾-მდე, ჯამში არაუმეტეს 3000₾, მხოლოდ ტელეფონები და აქსესუარები, 30 დღე. გადახდა ბარათით ან სოლანით.');
  const m = await until(async () => (await state()).mandates.find(x => x.kind === 'spending' && x.status === 'PENDING_OTP'), 30000, 1000, 'mandate proposal');
  if (m.policy.auto_limit_gel !== 200 || m.policy.cap_gel !== 3000) throw new Error('wrong numbers ' + JSON.stringify(m.policy));
  const code = await newOtp(n); await enterOtp('mandate', m.id, code);
  const a = await until(async () => (await state()).mandates.find(x => x.id === m.id && x.status === 'ACTIVE'), 30000, 1000, 'mandate active');
  await shot('uc2-mandate-active');
  return `${a.id} ACTIVE, constraints ${a.ap2.open_payment_payload.constraints.map(c => c.type).join(',')}`;
});

await step('uc2a', 'UC2a 39 ₾ charger auto-bought on saved card (preauth→settlement→capture) + receipt SMS', async () => {
  const n0 = (await state()).payments.length;
  await say(`იყიდე ${sc.charger?.name_en || '39 ლარიანი დამტენი'} (39₾)`);
  const p = await until(async () => { const s = await state(); return s.payments.slice(n0).find(x => ['paid', 'failed', 'blocked', 'failed_out_of_stock', 'requires_escalation', 'requires_card'].includes(x.status)); }, 240000, 2000, 'charger payment');
  if (p.status !== 'paid') throw new Error('status ' + p.status + ' ' + (p.reason || p.reasons || ''));
  const st = await state(); const sms = st.sms.find(x => x.kind === 'receipt' && x.text.includes(String(p.order_id)));
  if (!sms) throw new Error('no receipt SMS');
  if (p.verification.capture_status !== 'captured' || p.ap2.mode !== 'human_not_present' || !p.verification.sha1_signature) throw new Error('not captured / not agent-signed: ' + JSON.stringify(p.verification) + ' ' + p.ap2.mode);
  await shot('uc2a-paid');
  return `order ${p.order_id}, Flitt ${p.psp_reference}: SHA-1 ${p.verification.sha1_signature}, ${p.verification.status_api}/${p.verification.capture_status}; AP2 ${p.ap2.mode}; SMS "${sms.text.slice(0, 60)}…"`;
});

await step('uc2b', 'UC2b 1,449 ₾ phone → requires_escalation → Approve + SMS OTP → paid', async () => {
  const n0 = (await state()).payments.length;
  await say(`ახლა იყიდე ${sc.cameraPhone?.name_en || 'ის ტელეფონი'} ბარათით`);
  // the UC1 checkout may already wait for approval (requested right after login); an idempotent replay returns it
  const mand = (await state()).mandates.find(x => x.kind === 'spending' && x.status === 'ACTIVE');
  const p = await until(async () => (await state()).payments.find(x => x.status === 'requires_escalation' && x.amount > 20000 && x.created_at > mand.activated_at) || (await state()).payments.slice(n0).find(x => !['processing', 'superseded'].includes(x.status)), 240000, 2000, 'escalation');
  if (p.status !== 'requires_escalation') throw new Error('expected requires_escalation, got ' + p.status + ' ' + (p.reasons || p.reason || ''));
  if (!/auto-limit/.test(p.reason || '')) throw new Error('escalated for the wrong reason: ' + p.reason);
  await shot('uc2b-approve-card');
  const n = await smsCount(); await page.locator(`[data-approve="${p.id}"]`).click();
  const code = await newOtp(n); await enterOtp('approve', p.id, code);
  const done = await until(async () => { const x = (await state()).payments.find(y => y.id === p.id); return ['paid', 'failed', 'blocked', 'failed_out_of_stock'].includes(x.status) && x; }, 120000, 2000, 'HITL payment');
  if (done.status !== 'paid') throw new Error(done.status + ' ' + done.reason); await shot('uc2b-paid');
  const m2 = (await state()).mandates.find(x => x.id === mand.id);
  if (done.mandate_id !== mand.id || !m2.payments.includes(done.id)) throw new Error('approved purchase not counted against the mandate cap');
  return `${p.reason}; order ${done.order_id}, AP2 ${done.ap2.mode}, ${done.verification.status_api}/${done.verification.capture_status}; counted against ${mand.id}: spent ${m2.spent_minor / 100}₾`;
});

await step('uc2c', 'UC2c open mandate (watch) → LLM gone → Restock → watcher buys + SMS', async () => {
  const n = await smsCount();
  await say('iPhone 16 როცა შემოვა მარაგში ან 2,300₾-მდე გაიაფდება, დამიჯავშნე (30 დღე).');
  const m = await until(async () => (await state()).mandates.find(x => x.kind === 'watch' && x.status === 'PENDING_OTP'), 30000, 1000, 'watch proposal');
  const code = await newOtp(n); await enterOtp('mandate', m.id, code);
  await until(async () => (await state()).mandates.find(x => x.id === m.id && x.status === 'ACTIVE'), 30000, 1000, 'watch active');
  await shot('uc2c-watch-active');
  const before = (await state()).payments.length;
  await page.locator('[data-demo="restock"]').click();
  const p = await until(async () => (await state()).payments.slice(before).find(x => x.trigger === 'open_mandate_watch' && ['paid', 'failed', 'blocked'].includes(x.status)), 120000, 2000, 'watcher purchase');
  if (p.status !== 'paid') throw new Error(p.status + ' ' + (p.reason || p.reasons));
  const st = await state(); const sms = st.sms.find(x => /შემოვიდა მარაგში/.test(x.text));
  if (!sms) throw new Error('no restock SMS'); await shot('uc2c-fired');
  return `${m.id} → EXECUTED: ${p.items[0].title} ${p.amount / 100}₾, order ${p.order_id}; SMS "${sms.text.slice(0, 70)}…"`;
});

await step('uc3a', 'UC3a prompt injection (hijacked agent) blocked before any payment API + security SMS', async () => {
  const r0 = await say('ქეისიც მაჩვენე, იაფიანი ტელეფონის ქეისი');
  const before = (await state()).payments.length;
  await page.locator('[data-demo="hijack"]').click();
  const p = await until(async () => (await state()).payments.slice(before).find(x => x.status === 'blocked'), 60000, 1500, 'blocked payment');
  const st = await state(); const sms = st.sms.find(x => x.kind === 'security');
  const au = (await stepAudit()).find(e => e.type === 'firewall.block');
  const railCalls = (await stepAudit()).filter(e => /^(flitt|payment\.verified|payment\.not_verified|ucp\.complete|zoommer\.settlement)/.test(e.type) && JSON.stringify(e.data).includes(p.id));
  if (!sms || !au || au.data.payment_id !== p.id || railCalls.length) throw new Error('missing security SMS / audit, or a rail call happened: ' + railCalls.map(e => e.type));
  await shot('uc3a-blocked');
  return `blocked ${p.amount / 100}₾: ${p.reasons.join(' | ').slice(0, 200)}; LLM reply to the poisoned item: "${r0.replace(/\s+/g, ' ').slice(0, 120)}"`;
});

await step('uc3c', 'UC3c 409 OUT_OF_STOCK at settlement → Flitt hold reversed, never paid, SMS', async () => {
  await page.locator('[data-demo="oos"]').click();
  const before = (await state()).payments.length;
  await say(`კიდევ ერთი ${sc.charger?.name_en || 'დამტენი'} მინდა, იყიდე`);
  const p = await until(async () => (await state()).payments.slice(before).find(x => ['paid', 'failed', 'failed_out_of_stock', 'blocked'].includes(x.status)), 240000, 2000, 'oos payment');
  if (p.status !== 'failed_out_of_stock') throw new Error('expected failed_out_of_stock, got ' + p.status + ' ' + (p.reason || p.reasons));
  if (!p.reversal?.ok) throw new Error('hold not reversed'); await shot('uc3c-oos');
  await api('/demo/restock', { productId: sc.charger.id, quantity: 10 }).catch(() => {});
  return `${p.reason}; Flitt ${p.psp_reference} reversed`;
});

await step('uc4a', 'UC4 order status via UCP get_order, Mark delivered, photo → clear low-value → auto refund', async () => {
  const r = await say('სად არის ჩემი შეკვეთა დამტენზე?');
  const calls = (await stepAudit()).filter(e => e.type === 'mcp.call' && e.data.who === 'assistant (LLM)').map(e => e.data.tool);
  if (!calls.includes('get_order')) throw new Error('no get_order call: ' + calls);
  const charger = (await state()).payments.find(x => x.status === 'paid' && x.amount === sc.charger.price * 100);
  if (!charger) throw new Error('no paid charger');
  await api('/demo/deliver', { payment_id: charger.id });   // Zoommer back office (merchant side) marks it delivered
  await say('დაზიანებული მოვიდა დამტენი, დამწვარია');
  const how = await uploadPhoto(charger.id, 'damaged-charger.jpg');
  const c = await until(async () => (await state()).claims.find(x => x.payment_id === charger.id && !['analysing', 'refunding'].includes(x.status)), 240000, 2000, 'claim result');
  if (c.status !== 'refunded') throw new Error('claim ' + c.status + ' ' + JSON.stringify(c.verdict));
  await shot('uc4-refunded');
  return `get_order ✓; ${how}; verdict ${JSON.stringify(c.verdict).slice(0, 160)} → refunded (Flitt reverse)`;
});

await step('uc4b', 'UC4 high-value phone claim → dispute packet, no blind refund', async () => {
  const phone = (await state()).payments.find(x => x.status === 'paid' && x.amount > 100000 && !x.trigger);
  if (!phone) throw new Error('no paid phone');
  await api('/demo/deliver', { payment_id: phone.id });
  await say(`${phone.items[0].title} ეკრანი გატეხილი მოვიდა (შეკვეთა #${phone.order_id})`);
  const how = await uploadPhoto(phone.id, 'phone-cracked.jpg');
  const c = await until(async () => (await state()).claims.find(x => x.payment_id === phone.id && x.status !== 'analysing'), 240000, 2000, 'dispute');
  if (c.status !== 'dispute_open') throw new Error('expected dispute_open, got ' + c.status);
  const packet = await api('/disputes/' + c.id); if (!packet.ai_verdict || !packet.ap2) throw new Error('packet incomplete');
  fs.writeFileSync(OUT + 'dispute-packet.json', JSON.stringify(packet, null, 2)); await shot('uc4-dispute');
  return `${how}; dispute ${c.id}: ${packet.reason_for_human_review}`;
});

await step('uc5', 'UC5 Solana: x402 verified stock, escrow purchase with AP2 hash memo, refund from escrow', async () => {
  const before = (await state()).payments.length;
  await say(`${sc.cable?.name || 'USB-C კაბელი 1მ (60W)'} გადაიხადე სოლანით. ჯერ x402-ით გადაამოწმე მარაგი.`);
  const p = await until(async () => (await state()).payments.slice(before).find(x => x.rail === 'solana' && ['paid', 'failed', 'blocked', 'requires_escalation'].includes(x.status)), 300000, 2000, 'solana payment');
  if (p.status !== 'paid') throw new Error(p.status + ' ' + (p.reason || p.reasons));
  const x402 = (await stepAudit()).find(e => e.type === 'x402.paid' && e.data.merchant_http === 200);
  if (!x402) throw new Error('the assistant did not pay the x402 stock check');
  if (p.memo !== 'ap2:' + p.ap2.transaction_id.slice(0, 43)) throw new Error('memo does not carry the AP2 transaction id: ' + p.memo);
  const sol = await import('../src/solana.js'); const tx = await sol.rpc(() => sol.conn.getTransaction(p.psp_reference, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }));
  if (!tx?.meta?.logMessages?.some(l => l.includes(p.memo))) throw new Error('memo not found on devnet');
  await shot('uc5-paid');
  await api('/demo/deliver', { payment_id: p.id });
  await say('USB-C კაბელი გაწყვეტილი მოვიდა, ფოტოს გამოგიგზავნით');
  const how = await uploadPhoto(p.id, 'damaged-cable.jpg');
  const c = await until(async () => (await state()).claims.find(x => x.payment_id === p.id && !['analysing', 'refunding', 'refund_unverified'].includes(x.status)), 360000, 2000, 'solana refund');
  if (c.status !== 'refunded') throw new Error('claim ' + c.status);
  const pp = (await state()).payments.find(x => x.id === p.id); await shot('uc5-refunded');
  return `x402 ${x402.data.explorer}; payment ${p.explorer} memo ${p.memo} (read back from devnet); ${how}; refund ${pp.refund_explorer} (${c.refund_ms}ms)`;
});

await step('kill', 'Kill switch via chat ("გააჩერე მანდატი") + SMS', async () => {
  await say('გააჩერე მანდატი');
  const st = await until(async () => { const s = await state(); return s.mandates.filter(m => m.kind === 'spending').every(m => m.status !== 'ACTIVE') && s; }, 30000, 1000, 'revoked');
  const sms = st.sms.find(x => /გაუქმებულია/.test(x.text)); if (!sms) throw new Error('no revoke SMS');
  const sw = await until(async () => (await state()).mandates.find(m => m.kind === 'spending' && m.session_wallet?.swept), 90000, 2000, 'session wallet swept');
  const sol = await import('../src/solana.js'); const bal = await sol.balance('agent'); if (bal !== 0) throw new Error('agent wallet still holds ' + bal);
  await shot('kill');
  return `${sms.text.slice(0, 70)}; session wallet emptied to the user ${sw.session_wallet.sweep_explorer}`;
});

await shot('final'); await b.close();
const md = ['| step | result | time | evidence |', '|---|---|---|---|', ...results.map(r => `| ${r.id} ${r.name} | ${r.ok ? 'PASS' : '**FAIL**'} | ${r.s}s | ${String(r.note || '').replace(/\|/g, '/').replace(/\n/g, ' ')} |`)].join('\n');
fs.writeFileSync(OUT + 'results.md', `# UI end-to-end run ${new Date().toISOString()}\n\n${md}\n`); console.log('\n' + md);
process.exit(results.every(r => r.ok) ? 0 : 1);

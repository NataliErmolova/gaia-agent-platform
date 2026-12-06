// Deterministic end-to-end suite WITHOUT the LLM: calls exactly the MCP tools the assistant has (/mcp/zoommer = UCP proxy,
// /mcp/pay = control plane) and does the human steps over HTTP (Zoommer OAuth page + OTP from the mock SMS inbox, Approve
// + OTP) or Playwright (Flitt hosted page). Real Zoommer mock, real Flitt sandbox, real Solana devnet.
// Usage: node scripts/e2e-agent.js            (resets the demo state first)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { execFileSync } from 'child_process'; import fs from 'fs';
const B = process.env.BASE || 'http://100.80.255.1:8880', T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
let pass = 0, fail = 0; const out = [];
const ok = (c, m, x = '') => { c ? pass++ : fail++; const l = `${c ? 'PASS' : 'FAIL'}  ${m}${x !== '' ? '  — ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 260) : ''}`; console.log(l); out.push(l); };
const say = t => fetch(B + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': T }, body: JSON.stringify({ message: t, no_reply: true }) });  // the user's words, no LLM
const api = (p, b) => fetch(B + '/api' + p, { method: b ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-ui-token': T }, body: b && JSON.stringify(b) }).then(r => r.json());
const st = () => api('/state');
const wait = async (fn, ms = 90000, what = '') => { const t0 = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout ' + what); await new Promise(r => setTimeout(r, 1500)); } };
const mc = async n => { const c = new Client({ name: 'e2e-agent', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`${B}/mcp/${n}`), { requestInit: { headers: { 'x-mcp-caller': 'e2e-agent' } } })); return c; };
const Zc = await mc('zoommer'), Pc = await mc('pay');
const parse = r => r.structuredContent || (() => { try { return JSON.parse(r.content?.[0]?.text); } catch { return { text: r.content?.[0]?.text, isError: r.isError }; } })();
const z = async (name, args = {}) => parse(await Zc.callTool({ name, arguments: { meta: {}, ...args } }));
const pay = async (name, args = {}) => parse(await Pc.callTool({ name, arguments: args }));
const otpAfter = async n => (await wait(async () => (await st()).sms.slice(n).reverse().find(m => /\b\d{6}\b/.test(m.text)), 30000, 'otp')).text.match(/\b(\d{6})\b/)[1];
const flittPay = (url, card = '4444555511116666') => execFileSync('node', ['scripts/flitt-pay.js', url, card], { stdio: 'pipe' });
const checkout = async (id, qty = 1) => { const c = await z('create_checkout', { checkout: { line_items: [{ item: { id: String(id) }, quantity: qty }] } }); return c; };
const payment = id => st().then(s => s.payments.find(p => p.id === id));
const settled = id => wait(async () => { const p = await payment(id); return !['processing', 'holding', 'settling', 'pending_otp'].includes(p.status) && p; }, 120000, 'payment ' + id);

ok((await api('/demo/reset', {})).ok, 'reset demo state'); await api('/card/forget', {}); // the saved card survives a reset by design (vault); start without one
const sc = await api('/demo/scenario', {});
const tools = [(await Zc.listTools()).tools.length, (await Pc.listTools()).tools.length];
ok(tools[0] === 13 && tools[1] >= 9, 'MCP: UCP proxy lists 13 UCP tools, control plane its payment tools', tools);

// --- UC1: anonymous browse, identity only at checkout
const found = await z('search_catalog', { catalog: { query: 'Pixel', filters: { price: { max: 150000 } } } });
ok(found.products?.length > 0 && found.ucp?.status === 'success', 'UC1 search_catalog anonymous (no OTP)', found.products?.map(p => p.title).slice(0, 3));
const cart = await z('create_cart', { cart: { line_items: [{ item: { id: String(sc.cameraPhone.id) }, quantity: 1 }] } });
ok(!!cart.id, 'UC1 create_cart anonymous', cart.id);
const anon = await z('create_checkout', { checkout: { cart_id: cart.id } });
ok(anon.status === 'identity_required' || /identity|login/i.test(JSON.stringify(anon)), 'UC1 create_checkout without login → identity required + login card', anon.status || anon.text);
// OAuth: authorize page → Zoommer OTP → consent → redirect to control plane callback (PKCE verifier stays in control plane)
let login = (await st()).chat.filter(c => c.card === 'login').at(-1);
ok(!!login?.url && /code_challenge=.+code_challenge_method=S256|code_challenge_method=S256/.test(login.url), 'UC1 login card uses OAuth authorize URL with PKCE S256', login?.url?.slice(0, 120));
{
  const u = new URL(login.url), page = await (await fetch(u)).text();
  const hidden = Object.fromEntries([...page.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m => [m[1], m[2].replace(/&amp;/g, '&')]));
  const n = (await st()).sms.length;
  await fetch(new URL('/v1/Users/generate-and-send-otp', u), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: '+995555123456', purpose: 'oauth' }) });
  const code = await otpAfter(n);
  const r = await fetch(new URL('/oauth/authorize/decision', u), { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...hidden, phone: '+995555123456', otp: code, decision: 'allow' }) });
  const loc = r.headers.get('location'); ok(r.status === 302 && loc?.startsWith(B + '/oauth/callback') && /[?&]iss=/.test(loc), 'UC1 Zoommer redirects with code + iss to the control-plane callback', `${r.status} ${loc?.slice(0, 80)}`);
  await fetch(loc); ok(await wait(async () => (await st()).linked, 10000, 'linked'), 'UC1 account linked (token exchanged with code_verifier)');
}
const chk1 = await z('create_checkout', { checkout: { cart_id: cart.id } });
ok(chk1.id && chk1.ap2?.merchant_authorization && chk1.merchant?.id === 'zoommer', 'UC1 checkout created after login, signed by Zoommer (ap2.merchant_authorization)', `${chk1.status} ${chk1.ap2?.merchant_authorization?.slice(0, 30)}…`);

// --- no card yet → requires_card; save card on Flitt's page (human), then HITL without a mandate
let r = await pay('request_payment', { checkout_id: chk1.id, rail: 'flitt' });
ok(r.status === 'requires_card', 'pay without saved card → requires_card (save-card card shown)', r.status);
{ const cs = await api('/card/start', {}); flittPay(cs.checkout_url); const c = await wait(async () => (await api('/card/check', {})).saved && (await st()).card, 60000, 'card'); ok(!!c, 'card saved via Flitt hosted page (control plane keeps only the rectoken)', c.masked); }
r = await pay('request_payment', { checkout_id: chk1.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && r.messages?.[0]?.code === 'requires_buyer_review', 'no mandate → UCP requires_escalation (requires_buyer_review)', r.status);
const r2 = await pay('request_payment', { checkout_id: chk1.id, rail: 'flitt' });
ok(r2.payment_id === r.payment_id && r2.idempotent_replay, 'same checkout asked twice → idempotent replay of the same payment', r2);
{ const n = (await st()).sms.length; await api('/approve', { payment_id: r.payment_id, approve: true }); const code = await otpAfter(n);
  const bad = await api('/otp', { kind: 'approve', id: r.payment_id, code: code === '000000' ? '111111' : '000000' }); ok(!!bad.error && !/not waiting/.test(bad.error), 'wrong approval code rejected (code was pending)', bad.error);
  await api('/otp', { kind: 'approve', id: r.payment_id, code }); const p = await settled(r.payment_id);
  ok(p.status === 'paid' && p.ap2?.mode === 'human_present' && p.verification?.sha1_signature && p.verification?.capture_status === 'captured', 'HITL Approve + SMS OTP → AP2 human-present mandates → Flitt preauth → settlement → capture', `${p.status} order ${p.order_id} ${p.psp_reference}`); }

// --- UC2: spending mandate
r = await pay('propose_spending_mandate', { auto_limit_gel: 200, cap_gel: 3000, categories: ['phones', 'accessories'], days: 30, rails: ['flitt', 'solana'] });
const mid = r.mandate_id || (await st()).mandates.at(-1).id;
ok((await st()).mandates.find(m => m.id === mid)?.status === 'PENDING_OTP', 'UC2 mandate proposed, inactive until SMS OTP', mid);
{ const n = (await st()).sms.length - 1; const code = await otpAfter(Math.max(0, n)); await api('/otp', { kind: 'mandate', id: mid, code }); }
let m = await wait(async () => (await st()).mandates.find(x => x.id === mid && x.status === 'ACTIVE'), 20000, 'mandate');
ok(m.ap2?.open_payment_payload?.vct === 'mandate.payment.open.1', 'UC2 AP2 open payment + checkout mandates signed', m.ap2.open_payment_payload.constraints.map(c => c.type).join(','));
m = await wait(async () => (await st()).mandates.find(x => x.id === mid && x.session_wallet), 60000, 'session wallet').catch(() => m);
ok(!!m.session_wallet, 'UC5 on-chain cap: Solana session wallet set to the mandate cap', m.session_wallet && `${m.session_wallet.cap_minor / 100} tGEL ${m.session_wallet.explorer}`);

// --- intent check: under the mandate the agent may buy alone only what the user named in chat
let c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && /intent check/.test(JSON.stringify(r.messages)), 'intent: 39₾ charger the user never asked for → human approval, not auto-paid', r.messages?.[0]?.content);
await api('/approve', { payment_id: r.payment_id, approve: false });
await say('იყიდე USB-C კაბელი 1მ 60W');   // near miss: a real buy request for the cable shares "USB" with the charger
c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && /intent check/.test(JSON.stringify(r.messages)), 'intent: user asked for a USB-C cable, checkout has the USB charger → human approval (one shared word is not enough)', r.messages?.[0]?.content);
await api('/approve', { payment_id: r.payment_id, approve: false });
await say('იყიდე USB დამტენი 18W, 39 ლარიანი');
c = await checkout(sc.charger.id, 3); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && /quantity 3/.test(JSON.stringify(r.messages)), 'intent: user asked for one charger, checkout has 3 → human approval', r.messages?.[0]?.content);
await api('/approve', { payment_id: r.payment_id, approve: false });
// --- UC2a: 39 ₾ auto
c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' }); let p = await settled(r.payment_id);
const smsTxt = (await st()).sms.filter(x => x.kind === 'receipt').at(-1)?.text || '';
ok(p.status === 'paid' && p.ap2?.mode === 'human_not_present', 'UC2a 39₾ charger auto-paid on saved card, agent-signed AP2 mandates', `order ${p.order_id}`);
ok(/^Zoommer: გადახდილია 39₾ — .+ შეკვეთა #\d+/.test(smsTxt) && /გაუქმება: zoommer\.ge\/x\/[a-z0-9]{6}/.test(smsTxt) && !/მანდატ|AP2/.test(smsTxt), 'UC2a receipt SMS in plain Georgian with a short cancel link', smsTxt.slice(0, 110));
ok(p.receipt?.sdk_verify?.verified === true, 'AP2 PaymentReceipt issued and verified by the SDK');
const chargerFlitt = p;
c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && /already used/.test(JSON.stringify(r.messages)), 'intent: one request buys once — the same charger again without a new request → human approval', r.messages?.[0]?.content);
await api('/approve', { payment_id: r.payment_id, approve: false });
// --- UC2b: 1,449 ₾ phone needs approval even with a mandate
c = await checkout(sc.cameraPhone.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation' && /auto-limit/.test(JSON.stringify(r.messages)), 'UC2b phone above auto-limit → requires_escalation (AP2 amount_range unresolved)', r.messages?.[0]?.content);
{ const n = (await st()).sms.length; await api('/approve', { payment_id: r.payment_id, approve: true }); await api('/otp', { kind: 'approve', id: r.payment_id, code: await otpAfter(n) }); p = await settled(r.payment_id); ok(p.status === 'paid', 'UC2b approved with SMS OTP → paid', `order ${p.order_id}`); }
const phoneFlitt = p;
ok(p.mandate_id === mid && (await st()).mandates.find(x => x.id === mid).spent_minor === chargerFlitt.amount + p.amount, 'UC2b human-approved purchase counts against the mandate cap', `spent ${(await st()).mandates.find(x => x.id === mid).spent_minor / 100}₾`);
// cumulative cap: spent so far vs cap
m = (await st()).mandates.find(x => x.id === mid);
c = await checkout(sc.cameraPhone.id, 2); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'blocked' && /cumulative cap/.test(r.reasons?.join(' ')), 'cumulative 3,000₾ cap enforced (ledger) before any payment call', `spent ${m.spent_minor / 100}₾; ${r.reasons?.[0]}`);

// --- UC3a injection, category, kill switch
r = await api('/demo/hijack', {});
ok(r.status === 'blocked' && r.reasons?.some(x => /prompt injection/.test(x)) && r.reasons?.some(x => /gift card/.test(x)), 'UC3a hijacked agent: case + 500₾ gift card blocked (injection + gift card)', r.reasons);
{ const au = await api('/audit?n=60'); const a = au.find(e => e.type === 'firewall.block' && e.data.payment_id === r.payment_id);
  const rail = au.filter(e => /^(flitt|payment\.verified|payment\.not_verified|ucp\.complete|zoommer\.settlement)/.test(e.type) && JSON.stringify(e.data).includes(r.payment_id));
  ok(a?.level === 'block' && rail.length === 0 && (await payment(r.payment_id)).status === 'blocked', 'UC3a red audit entry; no complete_checkout, Flitt or Solana call for that payment', `${a?.data?.payment_id}, rail entries ${rail.length}`);
  ok((await st()).sms.some(x => x.kind === 'security'), 'UC3a Security SMS sent'); }
// --- UC3c 409 at settlement
await say('კიდევ ერთი USB დამტენი 18W იყიდე'); await api('/demo/oos', { productId: String(sc.charger.id) }); c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' }); p = await settled(r.payment_id);
ok(p.status === 'failed_out_of_stock' && p.reversal?.ok && !p.order_paid, 'UC3c 409 OUT_OF_STOCK at settlement → Flitt hold reversed, never marked paid', `${p.status} ${p.psp_reference}`);
{ const fs2 = await (await fetch(`${B}/api/payments/${p.id}`, { headers: { 'x-ui-token': T } })).json(); ok(fs2.reversal?.status_api === 'reversed' && fs2.reversal?.sha1_signature === true, 'UC3c Flitt Status API (SHA-1 verified response) shows the hold reversed', fs2.reversal); }
await api('/demo/restock', { productId: sc.charger.id, quantity: 50 });

// --- UC2c watch
r = await pay('propose_watch_mandate', { product_ids: sc.iphone16AllColours.map(x => String(x.id)), max_price_gel: 2300, days: 30, title: 'iPhone 16 128GB', pay: 'card' });
const wid = r.mandate_id || (await st()).mandates.at(-1).id;
{ const n = (await st()).sms.length - 1; await api('/otp', { kind: 'mandate', id: wid, code: await otpAfter(Math.max(0, n)) }); }
ok(await wait(async () => (await st()).mandates.find(x => x.id === wid && x.status === 'ACTIVE'), 20000), 'UC2c open (watch) mandate active, no money held');
await new Promise(r => setTimeout(r, 9000)); ok(!(await st()).payments.some(x => x.trigger === 'open_mandate_watch'), 'UC2c watcher does nothing while out of stock / too expensive');
await api('/demo/restock', {});
p = await wait(async () => (await st()).payments.find(x => x.trigger === 'open_mandate_watch' && ['paid', 'failed', 'blocked'].includes(x.status)), 90000, 'watch');
ok(p.status === 'paid' && (await st()).mandates.find(x => x.id === wid).status === 'EXECUTED', 'UC2c Restock → deterministic watcher buys via AP2 open mandate (no LLM) → EXECUTED', `${p.items[0].title} ${p.amount / 100}₾`);
ok((await st()).sms.some(x => /შემოვიდა \(.*\) და დაგიჯავშნეთ/.test(x.text)) && (await st()).chat.some(x => x.role === 'assistant' && /🔔/.test(x.text || '')), 'UC2c SMS + chat notification');

// --- UC4: order status, Flitt auto refund, dispute
const ord = await z('get_order', { id: String(chargerFlitt.order_id) });
ok(ord.id && ord.fulfillment !== undefined, 'UC4 get_order over UCP', `${ord.id} ${JSON.stringify(ord.fulfillment?.events?.at?.(-1) || ord.fulfillment?.expectations?.[0] || '').slice(0, 80)}`);
{ const early = await api('/claim', { sample: 'damaged-charger.jpg', payment_id: chargerFlitt.id, text: 'ჯერ არ მოსულა, მაგრამ დაზიანებულია' });
  ok(/not delivered/.test(early.error || ''), 'UC4 a damage claim before delivery is refused (no refund for an order not yet received)', early.error); }
await api('/demo/deliver', { payment_id: chargerFlitt.id });
await api('/claim', { sample: 'damaged-charger.jpg', payment_id: chargerFlitt.id, text: 'დამტენი დამწვარი მოვიდა' });
let cl = await wait(async () => (await st()).claims.find(x => x.payment_id === chargerFlitt.id && !['analysing', 'refunding'].includes(x.status)), 240000, 'claim');
ok(cl.status === 'refunded', 'UC4 clear defect, 39₾ → vision JSON → auto refund (Flitt reverse) + Zoommer refund hook', `${cl.status} conf ${cl.verdict?.confidence}`);
{ const o2 = await z('get_order', { id: String(chargerFlitt.order_id) }); ok((o2.adjustments || []).some(a => a.type === 'refund' && a.status === 'completed'), 'UC4 UCP order shows the refund adjustment', o2.adjustments ? o2.adjustments.map(a => a.type + ':' + a.status).join(',') : JSON.stringify(o2).slice(0, 200)); }
await api('/demo/deliver', { payment_id: phoneFlitt.id });
await api('/claim', { sample: 'phone-cracked.jpg', payment_id: phoneFlitt.id, text: 'ეკრანი გატეხილი მოვიდა' });
cl = await wait(async () => (await st()).claims.find(x => x.payment_id === phoneFlitt.id && x.status !== 'analysing'), 240000, 'dispute');
const pk = await api('/disputes/' + cl.id);
ok(cl.status === 'dispute_open' && pk.ai_verdict && pk.ap2 && pk.evidence, 'UC4 high-value claim → dispute packet for a human (no blind refund)', pk.reason_for_human_review);
{ const w = (await st()).payments.find(x => x.trigger === 'open_mandate_watch' && x.status === 'paid'); await api('/demo/deliver', { payment_id: w.id });
  await api('/claim', { sample: 'damaged-charger.jpg', payment_id: w.id, text: 'დაზიანებულია' });
  const c2 = await wait(async () => (await st()).claims.find(x => x.payment_id === w.id && x.status !== 'analysing'), 240000, 'reuse');
  ok(c2.status === 'dispute_open' && !!c2.policy?.photo_reused_from, 'UC4 the same photo on a second order → no auto refund, human review', c2.policy?.photo_reused_from); }

// --- UC5 Solana: x402, escrow purchase, refund
await say('USB-C კაბელი 1მ (60W) გადაიხადე სოლანით, ჯერ x402-ით გადაამოწმე მარაგი');
r = await pay('verify_stock_x402', { product_id: String(sc.cable.id) });
ok(r.status === 'verified' && /explorer\.solana\.com\/tx\//.test(r.explorer || ''), 'UC5 x402: 0.01 tGEL paid on devnet, Zoommer returns verified stock', `${JSON.stringify(r.stock).slice(0, 100)} ${r.explorer}`);
c = await checkout(sc.cable.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'solana' }); p = await settled(r.payment_id);
ok(p.status === 'paid' && p.escrow === 'held' && ['finalized', 'confirmed'].includes(p.verification?.rpc), 'UC5 Solana purchase → escrow, verified on devnet RPC', `${p.status} ${p.explorer}`);
{ const sol = await import('../src/solana.js'); const sig = p.explorer.split('/tx/')[1].split('?')[0];
  const tx = await sol.conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  const memo = tx?.meta?.logMessages?.find(l => l.includes('ap2:'));
  ok(!!memo && memo.includes(p.ap2.transaction_id.slice(0, 43)), 'UC5 AP2 transaction hash in the on-chain SPL memo (read back from devnet)', memo); }
await api('/demo/deliver', { payment_id: p.id });
await api('/claim', { sample: 'damaged-cable.jpg', payment_id: p.id, text: 'კაბელი გაწყვეტილი მოვიდა' });
cl = await wait(async () => (await st()).claims.find(x => x.payment_id === p.id && !['analysing', 'refunding', 'refund_unverified'].includes(x.status)), 360000, 'sol claim');
p = await payment(p.id);
ok(cl.status === 'refunded' && /explorer\.solana\.com/.test(p.refund_explorer || ''), 'UC5 refund from escrow on devnet (second Explorer link) + SMS', `${p.refund_explorer} ${cl.refund_ms}ms`);

// --- UC5 escrow released to Zoommer after delivery (no claim): second Solana purchase
await say('ერთი USB დამტენი 18W იყიდე სოლანით');   // one request buys one item
c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'solana' }); p = await settled(r.payment_id);
await api('/demo/deliver', { payment_id: p.id }); const rel = await api('/demo/release-escrow', { payment_id: p.id });
p = await payment(p.id);
ok(p.escrow === 'released_to_merchant' && /explorer\.solana\.com/.test(p.capture_explorer || '') && rel.ok, 'UC5 delivered, no claim → escrow released to Zoommer on devnet', p.capture_explorer);
// --- kill switch (also revokes the mandates), revoke, unlink, audit chain
r = await pay('revoke_mandate', {}); ok((await st()).mandates.filter(x => x.kind === 'spending').every(x => x.status !== 'ACTIVE'), 'revoke_mandate from chat revokes the spending authority', r);
{ const sol = await import('../src/solana.js'); const ms = await wait(async () => (await st()).mandates.find(x => x.id === mid && x.session_wallet?.swept), 90000, 'sweep').catch(() => null);
  const bal = await sol.balance('agent'); ok(ms && bal === 0, 'revoke empties the agent session wallet back to the user on devnet', `${bal} tGEL ${ms?.session_wallet?.sweep_explorer}`);
  const x = await pay('verify_stock_x402', { product_id: String(sc.charger.id) }); ok(x.status === 'blocked', 'after revoke the agent cannot pay x402 fees either', x.reasons); }
c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
ok(r.status === 'requires_escalation', 'after revoke even 39₾ needs approval', r.status);
const waitingForHuman = r.payment_id;
await api('/kill', { on: true }); c = await checkout(sc.charger.id); r = await pay('request_payment', { checkout_id: c.id, rail: 'flitt' });
{ const n = (await st()).sms.length; const ap = await api('/approve', { payment_id: waitingForHuman, approve: true });
  const code = await otpAfter(n).catch(() => null); const o = code ? await api('/otp', { kind: 'approve', id: waitingForHuman, code }) : null;
  const wp = await payment(waitingForHuman);
  ok(wp.status !== 'paid' && !wp.psp_reference && /kill/.test(JSON.stringify([ap, o, wp.reason, wp.reasons])), 'kill switch: the user approves a waiting payment with the SMS code → still not paid, no Flitt call', `${wp.status}: ${(wp.reasons || []).join("; ")}`); }
ok(r.status === 'blocked' && /kill switch/.test(r.reasons?.join(' ')), 'kill switch blocks every payment (even human-approved ones)', r.reasons); await api('/kill', { on: false });
const ch = await st(); ok(ch.audit.ok && ch.audit.entries > 50, 'audit hash chain verifies end to end', ch.audit);
r = await api('/identity/unlink', {}); ok(r.revoked !== false && !(await st()).linked, 'unlink: tokens revoked at Zoommer (RFC 7009)', r);
const after = await z('get_order', { id: String(chargerFlitt.order_id) });
ok(/identity|login/i.test(JSON.stringify(after)), 'after revocation Zoommer refuses order access (401 → login card)', JSON.stringify(after).slice(0, 80));

console.log(`\n${pass} passed, ${fail} failed`);
fs.mkdirSync('data/evidence', { recursive: true }); fs.writeFileSync('data/evidence/e2e-agent.txt', `# e2e-agent ${new Date().toISOString()}\n${out.join('\n')}\n\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);

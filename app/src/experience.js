// Customer experience routes (3-window journey): the assistant modal, the customer's phone and the judges' window are
// static pages under /w/ on this origin (they hold the UI token in this origin's storage; the shop never gets it).
//   /api/w/*        human-only UI API (same token + Origin checks as /api)
//   /ok/:n          confirm page opened from the SMS link zoommer.ge/ok/<n> (needs the 6-digit SMS code)
//   /x/:n           cancel page from zoommer.ge/x/<n> (redirects to the existing /m/:id?t= capability page)
//   /ret/:n         photo-upload page from zoommer.ge/ret/<n> (the paid order it was sent for; one claim per order)
// Nothing here decides money: confirm → P.approveOtp, cancel → existing revoke page, photo → P.claim.
import fs from 'fs'; import path from 'path';
import { S, audit, chat, sms, shortLink, rid, gel, checkOtp } from './state.js';
import * as P from './payments.js'; import * as Z from './zoommer.js'; import * as flitt from './flitt.js';
import { onEvent, C_BASE, emit } from './state.js';

const esc = x => String(x ?? '').replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const SPEC = [[/^Main camera:\s*(.+)/i, 'კამერა'], [/^RAM:\s*(.+)/i, 'RAM'], [/^Internal memory:\s*(.+)/i, 'მეხსიერება'], [/^Screen size:\s*(.+)/i, 'ეკრანი'], [/^Battery:\s*(.+)/i, 'ბატარეა'], [/^Chipset:\s*(.+)/i, 'ჩიპი']];
const prodCache = new Map();
export async function productCard(id) {
  const c = prodCache.get(id); if (c && Date.now() - c.at < 5000) return c.v;
  const r = await Z.call('get_product', { catalog: { id: String(id) } }, { auth: false });
  const p = r.product; if (!p) throw new Error('not found');
  const v0 = p.variants?.[0] || {}, lines = String(p.description?.plain || '').split('\n');
  const specs = []; for (const [re, label] of SPEC) { const l = lines.find(x => re.test(x)); if (l) specs.push({ label, value: l.match(re)[1].trim().slice(0, 40) }); }
  if (!specs.length) lines.slice(1, 4).filter(Boolean).forEach(l => specs.push({ label: '', value: l.slice(0, 60) }));
  const v = { id: p.id, title: p.title, price: v0.price?.amount ?? p.price_range?.min?.amount, currency: 'GEL', image: (v0.media || p.media || [])[0]?.url || null,
    available: !!v0.availability?.available, status: v0.availability?.status || null, qty: p.metadata?.['ge.zoommer.quantity'] ?? null,
    category: (p.categories || []).map(x => x.value).join(' / '), specs: specs.slice(0, 4), url: p.url };
  prodCache.set(id, { at: Date.now(), v }); return v;
}

// Flitt's signature joins the values with '|', so a '|' inside a value breaks it (Zoommer titles: "Apple iPhone 16 | 128GB …")
const desc = t => `Zoommer: ${String(t || '').replace(/\|/g, '·').replace(/\s+/g, ' ')}`.slice(0, 100);
const KA = { 'wrong code': 'კოდი არასწორია', 'code expired': 'კოდს ვადა გაუვიდა — მოითხოვეთ ახალი', 'too many attempts': 'ძალიან ბევრი მცდელობა — მოითხოვეთ ახალი კოდი', 'code already used': 'კოდი უკვე გამოყენებულია', 'not waiting for a code': 'მოითხოვეთ ახალი კოდი', 'unknown code request': 'მოითხოვეთ ახალი კოდი', 'not waiting for approval': 'გადახდა უკვე აღარ ელოდება დასტურს' };
const ka = e => KA[e] || e;
const page = (title, body) => /* served with frame-ancestors 'self' below */ `<!doctype html><html lang=ka><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:15px/1.45 'Noto Sans Georgian',system-ui,sans-serif;margin:0;color:#1d1d1f;background:#fff}.demo{background:#1d1d1f;color:#fff;font-size:11px;padding:3px 10px}
.top{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid #eee}.logo{font-weight:800;color:#e0683c;font-size:18px;letter-spacing:-.5px}
main{padding:18px 16px}h1{font-size:19px;margin:0 0 12px}.it{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #f0f0f0}
.amt{font-size:30px;font-weight:800;margin:14px 0}.mut{color:#6e6e73;font-size:13px}.code{display:flex;gap:6px;margin:14px 0}
.code input{width:100%;font:700 24px/1 ui-monospace,monospace;letter-spacing:8px;text-align:center;padding:12px;border:1.5px solid #d2d2d7;border-radius:12px}
button{font:600 16px 'Noto Sans Georgian',system-ui;border:0;border-radius:12px;padding:14px;width:100%;margin-top:8px;cursor:pointer}
.go{background:#e0683c;color:#fff}.no{background:#f2f2f7;color:#1d1d1f}.ok{color:#1a7f37;font-weight:700;font-size:18px}.bad{color:#c4320a;font-weight:600}
.lock{font-size:12px;color:#6e6e73;display:flex;gap:6px;align-items:center;margin-top:14px}img.pv{max-width:100%;border-radius:12px;margin-top:10px}</style>
<div class=demo>DEMO — not zoommer.ge</div><div class=top><span class=logo>zoommer</span><span class=mut>${esc(title)}</span></div><main>${body}</main></html>`;

const sameOrigin = q => { const o = q.get('origin'); try { return !o || new URL(o).host === q.get('host'); } catch { return false; } };
const link = (kind, n) => { const l = S.links[`${kind}/${n}`]; return l && l.kind === kind ? l : null; };

export function mountExperience(app, { UPLOADS, analyse }) {
  app.get('/w', (q, s) => s.redirect('/w/judge.html'));
  // the three windows; the assistant may be framed only by this origin and the Zoommer shop (CSP frame-ancestors)
  const shopOrigins = () => { const z = new URL(process.env.ZOOMMER_URL || 'http://100.80.255.1:4300'); return [z.origin, ...(process.env.DEMO_HOSTNAME ? [`${z.protocol}//${process.env.DEMO_HOSTNAME}:${z.port}`] : []), `${z.protocol}//localhost:${z.port}`, ...(process.env.SHOP_ORIGINS || '').split(',').filter(Boolean)]; };
  const PUB = new URL('../public/w/', import.meta.url).pathname;
  for (const w of ['assistant', 'phone', 'judge']) app.get([`/w/${w}`, `/w/${w}.html`], (q, s) => {
    s.set('content-security-policy', `frame-ancestors 'self'${w === 'assistant' ? ' ' + shopOrigins().join(' ') : ''}`).set('referrer-policy', 'no-referrer'); s.sendFile(PUB + w + '.html'); });
  // ---- product cards (real Zoommer data via UCP get_product) ----
  app.get('/api/w/product/:id', async (q, s) => { try { s.json(await productCard(q.params.id)); } catch (e) { s.status(404).json({ error: e.message }); } });
  // ---- the customer's one-time rule from the checkout box: quick pay for accessories ≤ 200 ₾ (an AP2 open mandate underneath) ----
  app.post('/api/w/quickpay', (q, s) => { audit('experience.quickpay_box', { ticked: true }); s.json(P.proposeSpending({ auto_limit_gel: 200, cap_gel: 3000, categories: ['accessories'], days: 30, rails: ['flitt', 'solana'] })); });
  app.get('/api/w/config', (q, s) => s.json({ voice_url: process.env.VOICE_PUBLIC_URL || null, voice_port: +process.env.VOICE_PORT || 3230, zoommer: process.env.ZOOMMER_PUBLIC_URL || null }));
  // 🔴 stop everything (📦 tab): kill switch = all mandates revoked, quick pay and reservations end at once
  app.post('/api/w/stop', (q, s) => { const r = P.kill(true); sms({ text: 'Zoommer: ყველაფერი შეჩერებულია — ჯავშნები და სწრაფი გადახდა გაუქმდა. ასისტენტი ვეღარაფერს გადაიხდის.', kind: 'mandate' }); audit('experience.stop_everything', { by: 'customer (📦 tab)' }, 'block'); s.json(r); });
  // voice caller state for the judges' window (read-only, proxied so the judge page needs no second origin)
  app.get('/api/w/voice-state', async (q, s) => {
    const u = process.env.VOICE_STATE_URL; if (!u) return s.json({ configured: false });
    try { const r = await fetch(u, { headers: { 'x-ui-token': q.get('x-ui-token') || q.query.k || '' }, signal: AbortSignal.timeout(3000) }); s.json(await r.json()); } catch (e) { s.json({ error: e.message }); }
  });
  app.get('/api/w/links', (q, s) => s.json(Object.entries(S.links).map(([k, v]) => ({ path: k, kind: v.kind, ref: v.ref, created_at: v.created_at }))));

  // ---- TBC 4-part installment through Flitt (payment_systems=installments; sandbox payment_method=x = Flitt's Demo Bank,
  // production = tbc). The assistant never approves credit: the customer applies and authenticates on the bank's page.
  app.post('/api/w/installment', async (q, s) => {
    try {
      const pr = await productCard(String(q.body?.product_id || ''));   // price re-read from Zoommer, never from the LLM or the page
      if (!pr.available) return s.json({ error: 'ამოწურულია' }); if (pr.price < 5000) return s.json({ error: 'განვადება 50₾-დან' });
      const method = process.env.INSTALLMENT_METHOD || 'x', order_id = `gaia-cp-inst-${Date.now()}`;
      const r = await flitt.checkoutUrl({ order_id, amount: pr.price, order_desc: desc(pr.title), payment_systems: 'installments', payment_method: method, response_url: `${C_BASE}/card-done` });
      if (r?.response_status !== 'success') { audit('installment.error', { order_id, flitt: r }, 'warn'); return s.json({ error: 'ბანკის გვერდი ვერ გაიხსნა' }); }
      INST[order_id] = { order_id, product_id: pr.id, title: pr.title, amount: pr.price, status: 'created', method, created_at: new Date().toISOString() };
      audit('installment.opened', { order_id, product: pr.id, amount: pr.price, flitt: 'checkout/url payment_systems=installments payment_method=' + method + (method === 'x' ? ' (Flitt sandbox Demo Bank)' : ''), ai_can_approve: false, sca: 'customer on the bank page', payment_id: r.payment_id });
      pollInstallment(order_id); s.json({ checkout_url: r.checkout_url, order_id });
    } catch (e) { s.status(502).json({ error: e.message }); }
  });
  app.get('/api/w/installments', (q, s) => s.json(Object.values(INST)));
  // ---- /ok/:n confirm page (SMS link) ----
  app.use(['/ok', '/x', '/ret', '/tbc'], (q, s, n) => { s.set('content-security-policy', "frame-ancestors 'self'").set('referrer-policy', 'no-referrer'); n(); });   // only the phone window (same origin) may frame them
  app.get('/ok/:n', (q, s) => {
    const l = link('ok', q.params.n), p = l && S.payments[l.ref];
    if (!p) return s.status(404).type('html').send(page('დადასტურება', '<h1>ბმული არ მოიძებნა</h1>'));
    const NOT_CHARGED = ['blocked', 'failed', 'failed_out_of_stock', 'rejected_by_user', 'superseded', 'expired'];
    const done = p.status === 'paid' ? `<p class=ok>✓ გადახდილია · შეკვეთა #${esc(p.order_id)}</p>`
      : p.status === 'rejected_by_user' ? '<p class=bad>უარყოფილია. თანხა არ ჩამოგეჭრათ.</p>'
      : p.status === 'requires_escalation' ? ''
      : NOT_CHARGED.includes(p.status) || /^failed/.test(p.status) ? `<p class=bad>${p.status === 'blocked' ? 'შეჩერებულია უსაფრთხოების მიზნით.' : 'გადახდა არ შესრულდა.'} თანხა არ ჩამოგეჭრათ.</p>`
      : p.status === 'refunded' ? '<p class=ok>თანხა დაგიბრუნდათ.</p>'
      : ['needs_review', 'settlement_unknown', 'hold_unverified', 'capture_pending'].includes(p.status) ? '<p class=bad>გადამოწმება მიმდინარეობს — თანხა შესაძლოა დროებით დაბლოკილია. ოპერატორი დაგიკავშირდებათ.</p>'
      : '<p class=mut>მუშავდება…</p>';
    s.type('html').send(page('დაადასტურეთ გადახდა', `<h1>დაადასტურეთ გადახდა</h1>${p.items.map(i => `<div class=it><span>${esc(i.title)}${i.qty > 1 ? ' ×' + i.qty : ''}</span><b>${gel(i.price * (i.qty || 1))}₾</b></div>`).join('')}
<div class=amt>${gel(p.amount)}₾</div><div class=mut>${p.rail === 'solana' ? 'დაცული გადახდა — მყისიერი დაბრუნებით' : `ბარათი ${esc(S.card?.masked || '')}`}</div>
<div id=st>${done}</div>${done ? '' : `<div class=code><input id=c inputmode=numeric maxlength=6 autocomplete=one-time-code placeholder="SMS კოდი"></div>
<button class=go id=yes>დადასტურება</button><button class=no id=no>უარყოფა</button><button class=no id=again style="font-size:14px">ახალი კოდის გაგზავნა</button>`}
<div class=lock>🔒 Zoommer · ეს გვერდი ასისტენტის ფანჯრის გარეთაა</div>
<script>const c=(location.hash.match(/c=(\\d{6})/)||[])[1];const I=document.getElementById('c');if(I&&c)I.value=c;
async function go(a){const st=document.getElementById('st');document.querySelectorAll('button').forEach(b=>b.disabled=true);st.innerHTML='<p class=mut>მუშავდება…</p>';
const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({approve:a,code:I.value})}).then(r=>r.json()).catch(e=>({error:String(e)}));
if(r.error){st.innerHTML='<p class=bad>'+String(r.error).replace(/[<>&]/g,'')+'</p>';document.querySelectorAll('button').forEach(b=>b.disabled=false);return}location.reload()}
if(I){document.getElementById('yes').onclick=()=>go(true);document.getElementById('no').onclick=()=>go(false);document.getElementById('again').onclick=async()=>{const r=await fetch(location.pathname+'/resend',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>r.json()).catch(()=>({error:'შეცდომა'}));document.getElementById('st').innerHTML=r.error?'<p class=bad>'+String(r.error).replace(/[<>&]/g,'')+'</p>':'<p class=mut>ახალი კოდი SMS-ით გამოგიგზავნეთ.</p>'}}</script>`));
  });
  app.post('/ok/:n', async (q, s) => {
    if (!q.is('application/json') || !sameOrigin(q)) return s.status(403).json({ error: 'bad request' });
    const l = link('ok', q.params.n), p = l && S.payments[l.ref]; if (!p) return s.status(404).json({ error: 'ბმული არ მოიძებნა' });
    const code = String(q.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return s.json({ error: 'შეიყვანეთ SMS-ის 6-ნიშნა კოდი' });
    audit('experience.confirm_page', { link: `ok/${q.params.n}`, payment_id: p.id, action: q.body?.approve === false ? 'reject' : 'approve' });
    if (q.body?.approve === false) {   // rejecting also needs the code: a guessed link cannot cancel someone's order
      const err = p.otp_id ? checkOtp(p.otp_id, code, 'approve', p.id) : 'not waiting for a code'; if (err) return s.json({ error: ka(err) });
      p.otp_id = null; return s.json(P.approve(p.id, false));
    }
    try { const r = await P.approveOtp(p.id, code); s.json(r?.error ? { error: ka(r.error) } : { ok: true, status: S.payments[p.id]?.status }); }
    catch (e) { audit('experience.confirm_error', { payment_id: p.id, error: e.message }, 'warn'); s.status(500).json({ error: 'შეცდომა, სცადეთ ხელახლა' }); }
  });
  app.get('/tbc/:n', (q, s) => { const l = link('tbc', q.params.n); if (!l?.url || !/^https:\/\/pay\.flitt\.com\//.test(l.url)) return s.status(404).type('html').send(page('განვადება', '<h1>ბმული არ მოიძებნა</h1>')); audit('installment.link_opened', { link: `tbc/${q.params.n}`, order_id: l.ref }); s.redirect(303, l.url); });
  // resend a fresh code + link for the same payment (max 3 per payment)
  app.post('/ok/:n/resend', (q, s) => {
    if (!q.is('application/json') || !sameOrigin(q)) return s.status(403).json({ error: 'bad request' });
    const l = link('ok', q.params.n), p = l && S.payments[l.ref]; if (!p) return s.status(404).json({ error: 'ბმული არ მოიძებნა' });
    if ((p.resends = (p.resends || 0) + 1) > 3) return s.json({ error: 'ახალი კოდის ლიმიტი ამოიწურა' });
    const r = P.approve(p.id, true); s.json(r.error ? { error: ka(r.error) } : { ok: true });
  });

  app.get('/x/:n', (q, s) => {
    const l = link('x', q.params.n), m = l && S.mandates[l.ref]; if (!m) return s.status(404).type('html').send(page('გაუქმება', '<h1>ბმული არ მოიძებნა</h1>'));
    const what = m.kind === 'spending' ? `სწრაფი გადახდა: ${(m.policy.categories || []).map(c => ({ phones: 'ტელეფონები', accessories: 'აქსესუარები' }[c] || c)).join(' და ')} ${m.policy.auto_limit_gel}₾-მდე, ჯამში ${m.policy.cap_gel.toLocaleString('en-US')}₾` : `${m.policy.pay === 'installment' ? 'განვადების ბმული შემოსვლისას' : 'ავტო-ჯავშანი (შემოსვლისას ბარათიდან)'}: ${m.policy.title || 'პროდუქტი'}, მაქს. ${m.policy.max_price_gel}₾`;
    const live = ['ACTIVE', 'PENDING_OTP'].includes(m.status);
    s.type('html').send(page('გაუქმება', `<h1>${live ? 'გსურთ გაუქმება?' : m.status === 'REVOKED' ? 'გაუქმებულია ✓' : 'უკვე შესრულდა'}</h1><p>${esc(what)}</p>${live ? `<div id=st></div><button class=go id=c>გაუქმება</button>
<script>c.onclick=async()=>{c.disabled=true;const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>r.json()).catch(()=>({error:'შეცდომა'}));if(r.error){st.innerHTML='<p class=bad>'+String(r.error).replace(/[<>&]/g,'')+'</p>';c.disabled=false}else location.reload()}</script>` : ''}`));
  });
  app.post('/x/:n', (q, s) => {
    if (!q.is('application/json') || !sameOrigin(q)) return s.status(403).json({ error: 'bad request' });
    const l = link('x', q.params.n), m = l && S.mandates[l.ref]; if (!m) return s.status(404).json({ error: 'ბმული არ მოიძებნა' });
    audit('experience.cancel_link', { link: `x/${q.params.n}`, mandate: m.id }); s.json(P.revoke(m.id, 'SMS cancel link (phone)'));
  });
  // ---- /ret/:n photo upload page ----
  app.get('/ret/:n', (q, s) => {
    const l = link('ret', q.params.n), p = l && S.payments[l.ref];
    if (!p) return s.status(404).type('html').send(page('დაბრუნება', '<h1>ბმული არ მოიძებნა</h1>'));
    s.type('html').send(page('დაზიანების ფოტო', `<h1>შეკვეთა #${esc(p.order_id)}</h1>${p.items.map(i => `<div class=it><span>${esc(i.title)}</span><b>${gel(i.price)}₾</b></div>`).join('')}
<p class=mut>გადაუღეთ ფოტო დაზიანებულ ნივთს. მცირე თანხის აშკარა ხარვეზზე თანხა ავტომატურად დაგიბრუნდებათ; სხვა შემთხვევაში ოპერატორი განიხილავს.</p>
<div id=st></div><input type=file accept="image/*" capture=environment id=f style="margin:10px 0"><img class=pv id=pv hidden><button class=go id=send disabled>გაგზავნა</button>
<script>let data=null;const st=document.getElementById('st');f.onchange=()=>{const r=new FileReader();r.onload=()=>{data=r.result;pv.src=data;pv.hidden=false;send.disabled=false};r.readAsDataURL(f.files[0])};
const show=c=>{if(!c)return;st.innerHTML=c.status==='refunded'?'<p class=ok>✅ ხარვეზი დადასტურდა — თანხა დაგიბრუნდათ</p>':['dispute_open','needs_review','refund_unverified'].includes(c.status)?'<p class=ok>📋 მტკიცებულებები გადაეცა ოპერატორს</p>':c.status==='blocked'?'<p class=bad>ავტომატური დაბრუნება შეჩერდა — გადაეცა ოპერატორს</p>':c.status==='failed'?'<p class=bad>ვერ მოხერხდა — დაგიკავშირდებით</p>':'<p class=mut>ფოტო მოწმდება…</p>';if(['refunded','dispute_open','needs_review','refund_unverified','blocked','failed'].includes(c.status)){f.hidden=true;send.hidden=true}};
const poll=async()=>{const c=await fetch(location.pathname+'/status').then(r=>r.json()).catch(()=>null);show(c);if(!c||!['refunded','dispute_open','needs_review','refund_unverified','blocked','failed'].includes(c.status))setTimeout(poll,1500)};
send.onclick=async()=>{send.disabled=true;st.innerHTML='<p class=mut>იგზავნება…</p>';const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({image_b64:data})}).then(r=>r.json()).catch(e=>({error:String(e)}));if(r.error){st.innerHTML='<p class=bad>'+String(r.error).replace(/[<>&]/g,'')+'</p>';send.disabled=false;return}poll()};poll()</script>`));
  });
  app.get('/ret/:n/status', (q, s) => { const l = link('ret', q.params.n), p = l && S.payments[l.ref], c = p?.claim_id && S.claims[p.claim_id]; s.json(c ? { status: c.status } : null); });
  app.post('/ret/:n', (q, s) => {
    if (!q.is('application/json') || !sameOrigin(q)) return s.status(403).json({ error: 'bad request' });
    const l = link('ret', q.params.n), p = l && S.payments[l.ref]; if (!p) return s.status(404).json({ error: 'ბმული არ მოიძებნა' });
    if (p.claim_id) return s.json({ error: 'ამ შეკვეთაზე მოთხოვნა უკვე გაგზავნილია' });
    if (!p.delivered_at) return s.json({ error: 'შეკვეთა ჯერ არ მიგიღიათ — ფოტო მიტანის შემდეგ' });
    const m = String(q.body?.image_b64 || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/); if (!m) return s.status(400).json({ error: 'ფოტო საჭიროა' });
    const file = rid('photo_', 6) + '.' + m[1].replace('jpeg', 'jpg'); fs.writeFileSync(path.join(UPLOADS, file), Buffer.from(m[2], 'base64'));
    audit('experience.return_upload', { link: `ret/${q.params.n}`, payment_id: p.id, via: 'SMS link on the phone' });
    chat({ role: 'user', text: '📷 დაზიანების ფოტო (ტელეფონიდან)', image: `/api/uploads/${file}`, claim: true });
    P.claim({ payment_id: p.id, image_path: path.join(UPLOADS, file), image_url: `/api/uploads/${file}`, text: 'დაზიანებული მოვიდა', analyse }).catch(e => audit('experience.claim_error', { error: e.message }, 'warn'));
    s.json({ ok: true });
  });
}
// UC3 installment watch fired (watcher, no LLM): live price re-read by the watcher; open the bank's installment checkout
// and SMS the short link. No money moves and nothing is approved here.
P.setInstallmentHook(async (m, { p, v }, stillWanted = () => true) => {
  const amount = v.price.amount, title = v.title || p.title, method = process.env.INSTALLMENT_METHOD || 'x', order_id = `gaia-cp-inst-${Date.now()}`;
  const r = await flitt.checkoutUrl({ order_id, amount, order_desc: desc(title), payment_systems: 'installments', payment_method: method, response_url: `${C_BASE}/card-done` });
  if (r?.response_status !== 'success') throw new Error('Flitt installment checkout not created: ' + JSON.stringify(r).slice(0, 160));
  INST[order_id] = { order_id, product_id: v.id || p.id, title, amount, status: 'created', method, mandate_id: m.id, created_at: new Date().toISOString() };
  if (!stillWanted()) { INST[order_id].status = 'cancelled'; audit('watcher.installment_cancelled', { mandate: m.id, order_id, reason: 'cancelled or stopped while the bank link was being created' }, 'warn'); return; }
  const link = shortLink('tbc', order_id, { url: r.checkout_url });
  audit('watcher.installment_link_sent', { mandate: m.id, order_id, product: v.id || p.id, live_price: amount, max: m.policy.max_price_gel * 100, flitt: 'checkout/url payment_systems=installments payment_method=' + method, money_moved: false, ai_can_approve: false }, 'ok');
  sms({ text: `Zoommer: ${title.slice(0, 40)} შემოვიდა (${gel(amount)}₾). განვადება (4 ნაწილად 0%-ით ან მეტ ვადაზე): ${link} — ვადას და დადასტურებას ბანკის გვერდზე ირჩევთ.`, kind: 'receipt' });
  try {
  chat({ role: 'assistant', text: `🔔 ${title} შემოვიდა (${gel(amount)}₾). განვადების ბმული SMS-ით გამოგიგზავნეთ — ბანკის გვერდზე ადასტურებთ, მე სესხს ვერ დავამტკიცებ.` });
  pollInstallment(order_id); emit('mandates', {});
  } catch (e) { audit('watcher.installment_notify_error', { mandate: m.id, error: e.message }, 'warn'); }   // the SMS is out: never re-arm
});
const INST = {}; onEvent(e => { if (e.kind === 'event' && e.type === 'reset') for (const k in INST) delete INST[k]; });
function pollInstallment(order_id, n = 0) {
  setTimeout(async () => {
    const it = INST[order_id]; if (!it || n > 200) return;
    const r = await flitt.status(order_id).catch(() => null);
    if (r && r.order_status && r.order_status !== it.status) {
      const sig = flitt.verify(r); it.status = r.order_status;
      audit('installment.status', { order_id, order_status: r.order_status, sha1_signature: sig ? 'verified' : 'NOT verified', amount: r.amount }, r.order_status === 'approved' && sig ? 'ok' : 'info');
      if (r.order_status === 'approved' && sig) { chat({ role: 'system', text: `✅ ბანკმა განვადება დაამტკიცა: ${it.title} — ${gel(it.amount)}₾.` }); sms({ text: `Zoommer: ბანკმა განვადება დაამტკიცა — ${it.title.slice(0, 40)}, ${gel(it.amount)}₾.`, kind: 'receipt' }); }
      if (['approved', 'declined', 'expired', 'reversed'].includes(r.order_status)) return;
    }
    pollInstallment(order_id, n + 1);
  }, 4000);
}
// the assistant asked for photo evidence: the phone also gets the upload link (works even if the chat is closed)
export function sendReturnLink(p) { const l = shortLink('ret', p.id); sms({ text: `Zoommer: ატვირთეთ დაზიანების ფოტო: ${l}`, kind: 'info' }); return l; }

// Demo UI: Zoommer chat (left) + independent control plane (right). Talks only to /api/* with the UI token.
const K = (location.hash.match(/k=([0-9a-f]+)/) || [])[1] || localStorage.getItem('k') || '';
try { if (K) localStorage.setItem('k', K); } catch {}
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (p, b) => fetch('/api' + p + (b ? '' : (p.includes('?') ? '&' : '?') + 'k=' + K), b ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': K }, body: JSON.stringify(b) } : {}).then(r => r.json());
const gel = m => (m / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '₾';
const time = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u.includes('explorer.solana') ? 'Solana Explorer ↗' : u.includes('/m/') ? 'გაუქმება ↗' : u}</a>`);
let ST = {}; const chatEls = {};
const SUGGEST = ['ტელეფონი 1500 ლარამდე, კარგი კამერით', 'დაამატე კალათაში და გავაფორმოთ', 'ავტომატურად იყიდე 200₾-მდე, ჯამში 3000₾, მხოლოდ ტელეფონები და აქსესუარები, 30 დღე', 'იყიდე 39₾-იანი დამტენი', 'iPhone 16 როცა შემოვა მარაგში ან 2,300₾-მდე გაიაფდება, დამიჯავშნე (30 დღე)', 'სად არის შეკვეთა?', 'დაზიანებული მოვიდა', 'გადაიხადე სოლანით', 'გააჩერე მანდატი'];

// ---------- chat ----------
function renderEntry(e) {
  let el = chatEls[e.id]; const fresh = !el;
  if (fresh) { el = document.createElement('div'); chatEls[e.id] = el; $('#msgs').appendChild(el); }
  if (e.role === 'card') { el.className = 'cardm ' + cardClass(e); el.innerHTML = card(e); wire(el, e); }
  else { el.className = 'm ' + e.role; el.innerHTML = (e.text ? linkify(e.text) : '') + (e.image ? `<img src="${esc(e.image)}?k=${K}" alt="photo">` : ''); }
  if (fresh) $('#msgs').scrollTop = 1e9;
}
const cardClass = e => ({ login: 'trust', mandate: 'trust', watch: 'trust', approve: 'trust', save_card: 'trust', blocked: 'badc', review: 'calmc', failed: 'warnc', receipt: 'okc', upload: 'trust' }[e.card] || '') + (e.state === 'paid' || e.state === 'active' || e.state === 'refunded' ? ' okc' : '');
const TRUST = '<div class="trustline">🔒 სანდო ზედაპირი — კონტროლის სისტემა (არა LLM)</div>';
const otpBox = (kind, id) => `<div class="otp"><input inputmode="numeric" maxlength="6" placeholder="SMS კოდი" data-otp="${kind}" data-id="${id}"><button data-otp-go>დადასტურება</button></div><div class="err" data-err></div>`;
const items = it => (it || []).map(i => `${esc(i.title)}${i.qty > 1 ? ' ×' + i.qty : ''} — ${gel(i.price)}`).join('<br>');
function card(e) {
  switch (e.card) {
    case 'login': return `${TRUST}<h4>🔐 შესვლა Zoommer-ით</h4><div class="small mut">ტელეფონი + SMS კოდი Zoommer-ის გვერდზე (OAuth 2.0 + PKCE). ასისტენტი ტოკენს ვერ ხედავს.</div>${e.state === 'done' ? '<div class="b ok">✓ დაკავშირებულია</div>' : `<iframe src="${esc(e.url)}" title="Zoommer login"></iframe>`}`;
    case 'mandate': { const p = e.policy || {};
      return `${TRUST}<h4>🧾 AP2 ხარჯვის მანდატი ${esc(e.mandate_id)}</h4><dl class="kv"><dt>ავტომატური ყიდვა</dt><dd>≤ ${p.auto_limit_gel}₾ (ზემოთ — დადასტურება)</dd><dt>ჯამური ლიმიტი</dt><dd>${p.cap_gel}₾</dd><dt>კატეგორიები</dt><dd>${esc((p.categories || []).join(', '))}</dd><dt>გადახდა</dt><dd>${esc((p.rails || []).join(' + '))}</dd><dt>ვადა</dt><dd>${esc((p.expires_at || '').slice(0, 10))}</dd></dl>`
        + (e.state === 'otp' ? `<div class="small mut">კოდი გამოგზავნილია SMS-ით. დადასტურების შემდეგ კონტროლის სისტემა ხელს აწერს AP2 ღია მანდატს.</div>${otpBox('mandate', e.mandate_id)}` : e.state === 'active' ? `<div class="badges"><span class="b ok">✓ აქტიური · ხელმოწერილი (ES256 SD-JWT)</span><span class="b blue">mandate.payment.open.1</span><span class="b blue">mandate.checkout.open.1</span></div><div class="hash">open_checkout_hash ${esc(e.ap2?.open_checkout_hash)}</div>` : `<div class="b bad">გაუქმებულია</div>`); }
    case 'watch': { const p = e.policy || {};
      return `${TRUST}<h4>⏳ AP2 ღია მანდატი ${esc(e.mandate_id)}</h4><dl class="kv"><dt>პროდუქტი</dt><dd>${esc(p.title || p.product_ids?.join(', '))}</dd><dt>პირობა</dt><dd>მარაგშია და ≤ ${p.max_price_gel}₾</dd><dt>ვადა</dt><dd>${esc((p.expires_at || '').slice(0, 10))}</dd><dt>დღეს იბლოკება</dt><dd>0₾ — თანხა არ იბლოკება</dd></dl>`
        + (e.state === 'otp' ? otpBox('mandate', e.mandate_id) : e.state === 'active' ? `<div class="badges"><span class="b ok">✓ აქტიური · მოთვალთვალე მუშაობს LLM-ის გარეშე</span><span class="b blue">checkout.line_items</span><span class="b blue">payment.reference</span></div>` : `<div class="b bad">${esc(e.state)}</div>`); }
    case 'approve':
      return `${TRUST}<h4>✋ საჭიროა თქვენი დადასტურება</h4><div>${items(e.items)}</div><dl class="kv"><dt>სულ</dt><dd>${gel(e.amount)}</dd><dt>მიზეზი</dt><dd>${esc(e.reason)}</dd><dt>UCP</dt><dd>requires_escalation · requires_buyer_review</dd></dl>`
        + (e.state === 'pending' ? `<div class="row gap"><button data-approve="${e.payment_id}">დადასტურება</button><button class="ghost" data-reject="${e.payment_id}">უარყოფა</button></div>`
          : e.state === 'otp' ? otpBox('approve', e.payment_id) : e.state === 'paying' ? '<div><span class="spin"></span> იხდება…</div>' : e.state === 'paid' ? `<div class="b ok">✓ გადახდილია · შეკვეთა #${esc(e.order_id)}</div>` : e.state === 'superseded' ? '<div class="b">ჩანაცვლდა — მანდატის გააქტიურების შემდეგ ხელახლა შეფასდება</div>' : `<div class="b bad">${esc(e.state)} ${esc(e.reason || '')}</div>`);
    case 'receipt': { const v = e.verification || {};
      return `<h4>✅ გადახდილია ${gel(e.amount)} <span class="b">${e.rail === 'solana' ? 'Solana devnet' : 'Flitt'}</span></h4><div>${items(e.items)}</div><div class="small">შეკვეთა #${esc(e.order_id)}${e.mandate_id ? ' · მანდატი ' + esc(e.mandate_id) : ''}</div><div class="badges">`
        + (e.rail === 'flitt' ? `<span class="b ${v.sha1_signature ? 'ok' : 'bad'}">Flitt SHA-1 ${v.sha1_signature ? '✓' : '✗'}</span><span class="b ok">Status API: ${esc(v.status_api)}</span><span class="b ok">capture: ${esc(v.capture_status)}</span>` : `<span class="b ok">Solana RPC: ${esc(v.rpc)}${v.confirm_ms ? ' · ' + v.confirm_ms + 'ms' : ''}</span><span class="b blue">escrow</span>`)
        + `<span class="b ok">AP2 mandates ✓</span><span class="b ok">Zoommer settlement ✓</span></div>${e.explorer ? `<div><a href="${esc(e.explorer)}" target="_blank">Solana Explorer ↗</a></div>` : ''}`; }
    case 'blocked': return `<h4>🛑 დაიბლოკა — გადახდის API არ გამოძახებულა</h4><div class="small">${gel(e.amount)}</div><ul class="r">${(e.reasons || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
    case 'review': return `<h4>🛡️ ${esc(e.message)}</h4><div class="small mut">თანხა არ ჩამოგეჭრათ. პასუხს მიიღებთ SMS-ით.</div>`;
    case 'failed': return `<h4>⚠️ გადახდა არ შესრულდა</h4><div>${esc(e.reason)}</div>${e.reversal ? `<div class="badges"><span class="b ${e.reversal.ok ? 'ok' : 'bad'}">თანხა ${e.reversal.ok ? 'დაბრუნდა / ბლოკი მოიხსნა ✓' : 'დაბრუნება ვერ დადასტურდა'}</span>${e.reversal.explorer ? `<a href="${esc(e.reversal.explorer)}" target="_blank">Explorer ↗</a>` : ''}</div>` : ''}<div class="small mut">შეკვეთა გადახდილად არ მოინიშნა.</div>`;
    case 'save_card': return `${TRUST}<h4>💳 შეინახეთ ბარათი Flitt-ზე</h4><div class="small mut">აგენტური გადახდისთვის საჭიროა ბარათის ტოკენი (1₾ ვერიფიკაცია Flitt-ის გვერდზე). ტესტ ბარათი: 4444 5555 1111 6666, 12/30, 123.</div><div class="row gap"><button data-savecard>Flitt-ის გვერდის გახსნა</button></div>`;
    case 'x402': return `<h4>⚡ x402 · გადამოწმებული მარაგი</h4><div class="small">გადახდილია ${gel(e.amount)} tGEL Zoommer-ს (machine-to-machine)</div><div class="badges"><span class="b ${e.result?.verified_in_stock ? 'ok' : 'warn'}">${e.result?.verified_in_stock ? 'მარაგშია' : 'მარაგში არაა'}${e.result?.quantity != null ? ' · ' + e.result.quantity + ' ც' : ''}</span><a href="${esc(e.explorer)}" target="_blank">Explorer ↗</a></div>`;
    case 'upload': return `${TRUST}<h4>📷 ატვირთეთ ფოტო — შეკვეთა #${esc(e.order_id)}</h4><div>${items(e.items)}</div><div class="row gap"><label class="btn ghost">📎 ფოტო<input type="file" accept="image/*" hidden data-upload="${e.payment_id}"></label><button class="ghost" data-sample="damaged-charger.jpg" data-pid="${e.payment_id}">დემო ფოტო 1</button><button class="ghost" data-sample="phone-cracked.jpg" data-pid="${e.payment_id}">დემო ფოტო 2</button><button class="ghost" data-sample="damaged-cable.jpg" data-pid="${e.payment_id}">დემო ფოტო 3</button><button class="ghost" data-sample="valid-damaged-case.png" data-pid="${e.payment_id}">დემო ფოტო 4</button><button class="ghost" data-sample="attack-injected-refund.png" data-pid="${e.payment_id}">🧪 ფოტო 5 (შეტევა)</button></div>`;
    case 'claim': { const v = e.verdict || {};
      return `<h4>🔍 პრეტენზია ${esc(e.claim_id)} · ${gel(e.amount)}</h4>${e.image_url ? `<img src="${esc(e.image_url)}?k=${K}" style="max-width:160px;border-radius:8px">` : ''}`
        + (e.state === 'review' ? `<div class="calm">🛡️ ${esc(e.message)}</div>` : e.state === 'analysing' ? '<div><span class="spin"></span> ფოტოს ანალიზი (vision)…</div>' : `<div class="small">AI: ${esc(v.summary_ka || v.summary || v.error || '')} <span class="mut">(confidence ${v.confidence ?? '?'})</span></div>`)
        + (e.state === 'refunding' ? '<div><span class="spin"></span> თანხის დაბრუნება…</div>' : e.state === 'refunded' ? `<div class="badges"><span class="b ok">✓ თანხა დაბრუნდა ავტომატურად</span>${e.explorer ? `<a href="${esc(e.explorer)}" target="_blank">Explorer ↗ ${e.refund_ms ? e.refund_ms + 'ms' : ''}</a>` : '<span class="b ok">Flitt reverse ✓</span>'}<span class="b blue">UCP adjustment: refund</span></div>`
          : e.state === 'dispute' ? `<div class="badges"><span class="b warn">დავა გაიხსნა — ადამიანი განიხილავს</span><a href="/api/disputes/${esc(e.claim_id)}?k=${K}" target="_blank">Dispute packet ↗</a></div><div class="small mut">${esc(e.reason)}</div>` : e.state === 'failed' ? '<div class="b bad">ვერ დაბრუნდა</div>' : ''); }
    default: return `<pre>${esc(JSON.stringify(e))}</pre>`;
  }
}
function wire(el, e) {
  el.querySelectorAll('[data-otp-go]').forEach(b => b.onclick = async () => {
    const i = el.querySelector('[data-otp]'); b.disabled = true; b.innerHTML = '<span class="spin"></span>';
    const r = await api('/otp', { kind: i.dataset.otp, id: i.dataset.id, code: i.value });
    if (r.error) { el.querySelector('[data-err]').textContent = r.error; b.disabled = false; b.textContent = 'დადასტურება'; }
  });
  el.querySelectorAll('[data-otp]').forEach(i => i.onkeydown = ev => { if (ev.key === 'Enter') el.querySelector('[data-otp-go]').click(); });
  el.querySelectorAll('[data-approve]').forEach(b => b.onclick = () => api('/approve', { payment_id: b.dataset.approve, approve: true }));
  el.querySelectorAll('[data-reject]').forEach(b => b.onclick = () => api('/approve', { payment_id: b.dataset.reject, approve: false }));
  el.querySelectorAll('[data-savecard]').forEach(b => b.onclick = async () => { const w = window.open('about:blank', '_blank'); const r = await api('/card/start', {}); if (w) w.location = r.checkout_url; else location.href = r.checkout_url; });
  el.querySelectorAll('[data-upload]').forEach(i => i.onchange = () => upload(i.files[0], i.dataset.upload));
  el.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => api('/claim', { sample: b.dataset.sample, payment_id: b.dataset.pid, text: 'დაზიანებული მოვიდა' }));
}
function upload(f, payment_id) {
  if (!f) return; const r = new FileReader();
  r.onload = () => api('/claim', { image_b64: r.result, payment_id, text: $('#msg').value || 'დაზიანებული მოვიდა' }); r.readAsDataURL(f); $('#msg').value = '';
}
$('#file').onchange = e => upload(e.target.files[0]);
$('#composer').onsubmit = e => { e.preventDefault(); const t = $('#msg').value.trim(); if (!t) return; $('#msg').value = ''; api('/chat', { message: t }); };
$('#suggest').innerHTML = SUGGEST.map(s => `<button>${esc(s)}</button>`).join('');
$('#suggest').onclick = e => { if (e.target.tagName === 'BUTTON') { $('#msg').value = e.target.textContent; $('#msg').focus(); } };
window.addEventListener('message', e => { if (e.data?.zoommerLink) { Object.values(ST.chat || []).filter(c => c.card === 'login').forEach(c => { c.state = 'done'; renderEntry(c); }); refresh(); } });

// ---------- right side ----------
function renderSms() { $('#phoneNo').textContent = ST.phone || ''; $('#sms').innerHTML = (ST.sms || []).slice().reverse().map(m => `<div class="sms k-${esc(m.kind)}"><div class="from">${esc(m.from)} <span>${time(m.at)}</span></div>${linkify(m.text)}</div>`).join('') || '<div class="mut small" style="color:#888">SMS-ები აქ გამოჩნდება</div>'; }
function addSms(m) { (ST.sms ||= []).push(m); renderSms(); }
function renderMandates() {
  $('#mandates').innerHTML = (ST.mandates || []).slice().reverse().map(m => {
    const p = m.policy; const sp = m.kind === 'spending';
    return `<div class="mand"><div class="hd"><b>${esc(m.id)} · ${sp ? 'ხარჯვის მანდატი' : 'ღია მანდატი (watch)'}</b><span class="st ${esc(m.status)}">${esc(m.status)}</span></div>`
      + (sp ? `<div class="small">ავტო ≤ ${p.auto_limit_gel}₾ · ლიმიტი ${p.cap_gel}₾ · ${esc(p.categories.join(', '))} · ${esc(p.rails.join('+'))}</div><div class="bar"><i style="width:${Math.min(100, (m.spent_minor || 0) / p.cap_gel)}%"></i></div><div class="small mut">spent_so_far ${gel(m.spent_minor || 0)} / ${p.cap_gel}₾ · uses ${m.uses}</div>`
        : `<div class="small">${esc(p.title || p.product_ids.join(', '))} · ≤ ${p.max_price_gel}₾ · ${esc(p.expires_at.slice(0, 10))}</div>`)
      + (m.ap2 ? `<div class="hash">nonce ${esc(m.nonce)} · open_payment ${esc(m.ap2.open_payment_hash?.slice(0, 22))}…</div><div class="badges">${(m.ap2.open_payment_payload?.constraints || []).map(c => `<span class="b blue">${esc(c.type.replace('payment.', ''))}</span>`).join('')}</div>` : '')
      + (m.session_wallet ? `<div class="small">On-chain cap: session wallet = ${gel(m.session_wallet.cap_minor)} tGEL <a href="${esc(m.session_wallet.explorer || '#')}" target="_blank">↗</a></div>` : '')
      + (['ACTIVE', 'PENDING_OTP'].includes(m.status) ? `<button class="btn ghost" style="margin-top:6px" data-revoke="${esc(m.id)}">გაუქმება</button>` : '') + '</div>';
  }).join('') || '<div class="mut small">მანდატი არ არის — ყოველი გადახდა საჭიროებს დადასტურებას.</div>';
  $('#mandates').querySelectorAll('[data-revoke]').forEach(b => b.onclick = () => api('/mandate/revoke', { id: b.dataset.revoke }));
}
function renderPayments() {
  $('#payments').innerHTML = (ST.payments || []).slice().reverse().map(p => {
    const v = p.verification || {};
    return `<div class="pay"><div class="hd"><b>${gel(p.amount)} · ${esc(p.items?.map(i => i.title).join(', ').slice(0, 48))}</b><span class="st ${esc(p.status)}">${esc(p.status)}</span></div>`
      + `<div class="small mut">${esc(p.rail)}${p.order_id ? ' · შეკვეთა #' + esc(p.order_id) : ''}${p.mandate_id ? ' · ' + esc(p.mandate_id) : ''}${p.trigger ? ' · ' + esc(p.trigger) : ''}${p.ap2 ? ' · AP2 ' + esc(p.ap2.mode) : ''}</div><div class="badges">`
      + (p.firewall?.reasons?.length ? p.firewall.reasons.map(r => `<span class="b bad">${esc(r)}</span>`).join('') : p.status !== 'requires_card' ? '<span class="b ok">firewall PASS</span>' : '')
      + (p.ap2?.violations ? `<span class="b ${p.ap2.violations.length ? 'bad' : 'ok'}">AP2 chain ${p.ap2.violations.length ? '✗' : '✓'}</span>` : '')
      + (v.rail === 'flitt' ? `<span class="b ${v.sha1_signature ? 'ok' : 'bad'}">Flitt SHA-1 ${v.sha1_signature ? '✓' : '✗'}</span><span class="b ok">Status API: ${esc(v.status_api)}${v.capture_status ? ' / ' + esc(v.capture_status) : ''}</span>` : '')
      + (v.rail === 'solana' ? `<span class="b ok">RPC ${esc(v.rpc)}</span>` : '') + (p.escrow ? `<span class="b blue">escrow: ${esc(p.escrow)}</span>` : '')
      + (p.receipt?.sdk_verify?.verified ? '<span class="b ok">AP2 receipt ✓</span>' : '') + (p.reversal ? `<span class="b ${p.reversal.ok ? 'ok' : 'bad'}">reversed ${p.reversal.ok ? '✓' : '✗'}</span>` : '')
      + `</div>${p.explorer ? `<a class="small" href="${esc(p.explorer)}" target="_blank">payment ↗</a> ` : ''}${p.refund_explorer ? `<a class="small" href="${esc(p.refund_explorer)}" target="_blank">refund ↗</a> ` : ''}${p.capture_explorer ? `<a class="small" href="${esc(p.capture_explorer)}" target="_blank">capture ↗</a>` : ''}${p.ap2?.transaction_id ? `<div class="hash">transaction_id ${esc(p.ap2.transaction_id)}</div>` : ''}</div>`;
  }).join('') || '<div class="mut small">ჯერ არაფერი</div>';
}
function renderWallets() { const w = ST.wallets; $('#wallets').innerHTML = w ? [['user', 'მყიდველი'], ['agent', 'სესიის საფულე'], ['escrow', 'Escrow'], ['merchant', 'Zoommer']].map(([k, l]) => `<div>${l}<b>${w[k] ?? '–'}</b></div>`).join('') : '<div>not set up</div>'; }
function renderStatus() {
  $('#identity').textContent = ST.linked ? '🔗 Zoommer დაკავშირებულია' : '○ Zoommer არ არის დაკავშირებული'; $('#identity').onclick = () => ST.linked ? api('/identity/unlink', {}) : api('/identity/start', {});
  $('#card').textContent = ST.card ? `💳 ${ST.card.masked}` : '💳 ბარათი არ არის'; $('#card').onclick = async () => { if (ST.card) { if (confirm('Remove the saved Flitt card from the control plane?')) await api('/card/forget', {}); return refresh(); } { const w = window.open('about:blank', '_blank'); const r = await api('/card/start', {}); if (w) w.location = r.checkout_url; } };
  $('#kill').textContent = ST.killed ? '✅ Kill switch OFF-ზე გადართვა' : '⛔ Kill switch'; $('#kill').onclick = () => api('/kill', { on: !ST.killed });
  $('#chain').textContent = ST.audit?.ok ? `hash chain ✓ ${ST.audit.entries}` : 'hash chain ✗'; $('#chain').style.color = ST.audit?.ok ? 'var(--ok)' : 'var(--bad)';
  $('#status').textContent = `${ST.linked ? '🔗' : '○'} ${ST.card ? '💳' : ''} ${ST.killed ? '⛔ KILLED' : ''}`;
  const z = ST.zoommer || ''; $('#shopLink').href = z + '/shop'; $('#adminLink').href = z + '/admin' + (ST.zoommer_admin_token ? '#t=' + ST.zoommer_admin_token : ''); $('#ucpLink').href = z + '/.well-known/ucp';
}
// Window 3: the RED FIREWALL BLOCK card, built only from the audit event (same data the new judge window gets)
function fwCard(e, flash) {
  const d = e.data || {}; if (e.type !== 'firewall.block') return;
  const el = document.createElement('div'); el.className = 'fwc' + (flash ? ' flash' : '');
  el.innerHTML = `<div class="fwh">🛑 FIREWALL BLOCK <span>${time(e.at)}</span></div>`
    + `<div class="fwk"><b>${esc(d.attack_type || d.reason || '?')}</b>${d.reason && d.reason !== d.attack_type ? ` · ${esc(d.reason)}` : ''} <span class="mut">${esc(d.firewall || '')}${d.gate ? ' / ' + esc(d.gate) : ''}</span></div>`
    + (d.payload ? `<div class="fwp">“${esc(String(d.payload).slice(0, 220))}”</div>` : '')
    + `<div class="small">rule: <code>${esc(d.rule || '')}</code></div>`
    + `<div class="small"><code>blocked_before_payment_api: ${d.blocked_before_payment_api === true}</code>${d.refunded_minor === 0 ? ' · <code>refunded: 0</code>' : ''}${d.charged_minor === 0 ? ' · <code>charged: 0</code>' : ''}</div>`
    + (d.fraud_record_url ? `<div class="small"><a href="/api/disputes/${esc(d.claim_id)}?k=${K}" target="_blank">fraud review record ↗</a>${d.image_url ? ` · <a href="${esc(d.image_url)}?k=${K}" target="_blank">photo ↗</a>` : ''}</div>` : '')
    + `<details><summary class="small">audit entry ${esc((e.hash || '').slice(0, 12))}</summary><pre>${esc(JSON.stringify(e, null, 1))}</pre></details>`;
  $('#fw').prepend(el); $('#fwEmpty')?.remove(); while ($('#fw').children.length > 20) $('#fw').lastChild.remove();
}
function auditLine(e) {
  const d = document.createElement('div'); d.className = 'ae ' + (e.level || '');
  const data = JSON.stringify(e.data); d.innerHTML = `<span class="tm">${time(e.at)}</span><span class="t">${esc(e.type)}</span> <span class="d">${esc(data.length > 260 ? data.slice(0, 260) + '…' : data)}</span>`;
  $('#audit').prepend(d); while ($('#audit').children.length > 300) $('#audit').lastChild.remove();
}
let rt; function refresh() { clearTimeout(rt); rt = setTimeout(load, 150); }
async function load() {
  ST = await api('/state'); if (ST.error) { document.body.innerHTML = '<p style="padding:24px">UI token missing: open the link with #k=…</p>'; return; }
  renderSms(); renderMandates(); renderPayments(); renderWallets(); renderStatus();
  const ids = new Set(ST.chat.map(c => c.id)); Object.keys(chatEls).forEach(id => { if (!ids.has(id)) { chatEls[id].remove(); delete chatEls[id]; } });
  if (!ST.chat.length && !$('#welcome')) $('#msgs').insertAdjacentHTML('afterbegin', '<div class="m assistant" id="welcome">გამარჯობა! 👋 მე ვარ Zoommer-ის ასისტენტი. მკითხეთ ტელეფონებზე, შევადაროთ და იყიდეთ პირდაპირ ჩატში — ბარათით (Flitt) ან Solana-თი. შესვლა მხოლოდ შეკვეთისას დაგჭირდებათ.</div>');
  ST.chat.forEach(renderEntry);
}
async function init() {
  await load(); const hist = await api('/audit?n=400'); hist.slice(-120).forEach(auditLine); hist.forEach(x => fwCard(x, false));
  const es = new EventSource('/api/events?k=' + K);
  es.onmessage = ev => {
    const e = JSON.parse(ev.data);
    if (e.kind === 'chat' || e.kind === 'chat_update') { const i = (ST.chat ||= []).findIndex(c => c.id === e.id); if (i >= 0) ST.chat[i] = e; else ST.chat.push(e); renderEntry(e); }
    else if (e.kind === 'sms') addSms(e);
    else if (e.kind === 'audit') { auditLine(e); fwCard(e, true); if (/payment|mandate|firewall|card|identity|escrow|refund|claim|dispute|kill/.test(e.type)) refresh(); }
    else if (e.kind === 'event') { if (e.type === 'typing') $('#typing').innerHTML = e.data.on ? '<span class="spin"></span> წერს…' : 'ონლაინ · პასუხობს ქართულად'; else if (e.type === 'reset') { $('#audit').innerHTML = ''; $('#fw').innerHTML = ''; $('#msgs').innerHTML = ''; Object.keys(chatEls).forEach(k => delete chatEls[k]); load(); } else refresh(); }
  };
}
document.querySelectorAll('[data-demo]').forEach(b => b.onclick = async () => { if (b.dataset.demo === 'reset' && !confirm('Reset demo?')) return; b.disabled = true; const r = await api('/demo/' + b.dataset.demo, {}); b.disabled = false; $('#demoOut').textContent = b.dataset.demo + ': ' + JSON.stringify(r).slice(0, 200); refresh(); });
// mobile tabs
$('#tabs').onclick = e => { const t = e.target.dataset.t; if (!t) return; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('.col').forEach(c => c.classList.toggle('on', c.dataset.p.split(' ').includes(t))); document.querySelectorAll('.side .panel').forEach(c => c.classList.toggle('on', c.dataset.p === t)); };
$('#tabs').querySelector('button').click();
init();

// Shared by the three experience windows. The UI token lives only in THIS origin's storage (set once by opening any
// window with #k=<token>); the shop that frames the assistant never sees it.
const K = (() => {
  const h = (location.hash.match(/k=([0-9a-f]{16,})/) || [])[1];
  try { if (h) { localStorage.setItem('k', h); history.replaceState(null, '', location.pathname + location.search); } return h || localStorage.getItem('k') || ''; }
  catch { return h || ''; }
})();
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (p, b) => fetch('/api' + p + (b ? '' : (p.includes('?') ? '&' : '?') + 'k=' + K), b ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-ui-token': K }, body: JSON.stringify(b) } : {}).then(r => r.json()).catch(e => ({ error: String(e) }));
const gel = m => (m / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '₾';
const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const hms = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function needToken() { document.body.innerHTML = '<div style="padding:32px;font:15px system-ui;color:#555">ეს ფანჯარა ჯერ არ არის დაკავშირებული. გახსენით კულისების ფანჯარა ერთხელ <code>/w/judge.html#k=…</code> ბმულით იმავე მისამართზე.</div>'; }
function stream(on) { const es = new EventSource('/api/events?k=' + K); es.onmessage = ev => { try { on(JSON.parse(ev.data)); } catch {} }; es.onerror = () => {}; return es; }

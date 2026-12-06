// UC4 through the call tab, the way the customer sees it: an http "shop" page frames an http "assistant" page (other
// origin, like the control plane's /w/assistant), which frames https://<voice>/embed with allow="microphone".
// Headless Chrome, fake mic = a WAV, real Gemini Live, real control plane.
// usage: PHASE=buy|callback|nosecure node test/embed_e2e.cjs <wav>
// env: VOICE=https://100.80.255.1:3240  APP=http://100.80.255.1:8895  OUT=test/out/<name>  MAX_S  TAIL_S
const path = require('path'), http = require('http'), https = require('https'), fs = require('fs');
const { chromium } = require(path.join(__dirname, '../../app/node_modules/playwright'));
const wav = path.resolve(process.argv[2] || path.join(__dirname, 'ka_pixel.wav'));
const PHASE = process.env.PHASE || 'buy', VOICE = process.env.VOICE || 'https://100.80.255.1:3240', APP = process.env.APP || 'http://100.80.255.1:8895';
const OUT = process.env.OUT || path.join(__dirname, 'out', 'embed-' + PHASE), MAX_S = +process.env.MAX_S || 120, TAIL_S = +process.env.TAIL_S || 14;
const HOST = '100.80.255.1', SHOP = 3245, CP = 3246;
const APPKEY = fs.readFileSync(path.join(__dirname, '../../app/data/ui-token'), 'utf8').trim();
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const shopHtml = `<!doctype html><meta charset=utf-8><title>shop</title><body style="margin:0;font:14px system-ui;background:#f3f4f6">
<div style="padding:10px 16px;background:#ff6b00;color:#fff;font-weight:700">zoommer (test shop page, http://${HOST}:${SHOP})</div>
<iframe id=modal src="http://${HOST}:${CP}/assistant" allow="microphone" style="position:fixed;right:24px;bottom:24px;width:400px;height:620px;border:0;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.25);background:#fff"></iframe>`;
const cpHtml = `<!doctype html><meta charset=utf-8><title>assistant</title><body style="margin:0;font:13px system-ui;display:flex;flex-direction:column;height:100vh">
<div style="display:flex;gap:4px;padding:8px;border-bottom:1px solid #eee"><span style="padding:6px 10px;color:#666">💬 ჩატი</span><span style="padding:6px 10px;background:#fff1e6;border-radius:8px">📞 დარეკვა</span><span id=st style="margin-left:auto;color:#888;padding:6px"></span></div>
<iframe id=call src="${VOICE}/embed#k=${APPKEY}" allow="microphone" style="flex:1;border:0"></iframe>
<script>window.__msgs=[];addEventListener('message',e=>{window.__msgs.push({origin:e.origin,data:e.data,t:Date.now()});if(e.data&&e.data.zoommerCall==='state')document.getElementById('st').textContent=e.data.state;});</script>`;
const serve = (port, html) => new Promise(r => { const s = http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); }).listen(port, HOST, () => r(s)); });
const agent = new https.Agent({ rejectUnauthorized: false });
const getJson = (url, headers = {}) => new Promise((ok, no) => (url.startsWith('https') ? https : http).get(url, { agent: url.startsWith('https') ? agent : undefined, headers }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { try { ok(JSON.parse(b)); } catch (e) { no(e); } }); }).on('error', no));
const postJson = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(r => r.json());
const callerState = () => getJson(`${VOICE}/caller-state?k=${APPKEY}`);
const cpState = () => getJson(`${APP}/api/state`, { 'x-ui-token': APPKEY });

(async () => {
  const servers = [await serve(SHOP, shopHtml), await serve(CP, cpHtml)];
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`,
    '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors'];
  if (PHASE !== 'nosecure') args.push(`--unsafely-treat-insecure-origin-as-secure=http://${HOST}:${SHOP},http://${HOST}:${CP}`);
  const browser = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, args });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('console.error:', m.text().slice(0, 200)); });
  await page.goto(`http://${HOST}:${SHOP}/`, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const cpF = page.frames().find(f => f.url().startsWith(`http://${HOST}:${CP}`)), em = page.frames().find(f => f.url().startsWith(`${VOICE}/embed`));
  if (!cpF || !em) { console.log('frames:', page.frames().map(f => f.url())); process.exit(2); }
  const out = { phase: PHASE, wav: path.basename(wav), chain: page.frames().map(f => f.url().replace(/#k=.*/, '#k=…')) };
  out.secure = await em.evaluate(() => ({ isSecureContext: window.isSecureContext, mediaDevices: !!navigator.mediaDevices, status: document.getElementById('status').textContent }));
  const fails = [], t0 = Date.now(), el = () => (Date.now() - t0) / 1000;
  const tr = () => em.evaluate(() => window.__gl.transcript);
  const shot = async n => { await page.screenshot({ path: `${OUT}-${n}.png` }); console.log('screenshot', `${OUT}-${n}.png`); };
  if (PHASE === 'nosecure') {
    await em.click('#call'); await page.waitForTimeout(1500);
    out.after_click = await em.evaluate(() => document.getElementById('status').textContent);
    out.msgs = await cpF.evaluate(() => window.__msgs.map(m => m.data));
    if (out.secure.isSecureContext) fails.push('expected an insecure context without the flag');
    await shot('nosecure');
  } else {
    await em.click('#call');
    let firstAgent = null, pending = null, confirmAt = null, paidSay = null;
    const st0 = await callerState(); out.caller_state_at_start = st0;
    while (el() < MAX_S) {
      await page.waitForTimeout(700);
      const t = await tr();
      const ag = t.filter(x => x.role === 'agent' && x.text.trim().length > 8);
      if (!firstAgent && ag.length) { firstAgent = { at: el(), text: ag[0].text }; }
      if (PHASE === 'buy') {
        if (!pending) { const s = await callerState(); if (s.pending_payment && s.pending_payment.status === 'pending') { pending = el(); console.log('>>> payment pending at', pending, s.pending_payment); } }
        if (pending && el() > pending + TAIL_S) break;
      } else {  // callback: let the resume line play, then confirm on the "phone" (control-plane API, as the phone page does)
        if (firstAgent && !confirmAt && el() > firstAgent.at + 12) {
          await shot('resumed');
          const cStart = el();  // the receipt can arrive before the confirm call returns
          const s = await callerState(), pid = s.pending_payment && s.pending_payment.id;
          const sms = ((await cpState()).sms || []).filter(m => /zoommer\.ge\/ok\//.test(m.text)).pop();
          const code = sms && (sms.text.match(/\b(\d{6})\b/) || [])[1];
          out.confirm = { payment_id: pid, sms_link: sms && (sms.text.match(/zoommer\.ge\/ok\/\d+/) || [])[0] };
          out.confirm.result = pid && code ? await postJson(`${APP}/api/otp`, { kind: 'approve', id: pid, code }, { 'x-ui-token': APPKEY }) : { error: 'no pending payment or code' };
          confirmAt = cStart; console.log('>>> confirmed on the phone at', confirmAt, JSON.stringify(out.confirm).slice(0, 300));
        }
        if (confirmAt && !paidSay) { const i = t.findIndex(x => x.role === 'sys' && x.t >= t0 + confirmAt * 1000 && /გადახდილია/.test(x.text)); if (i >= 0) paidSay = { at: el(), sys: t[i].text, i }; }
        if (paidSay && el() > paidSay.at + TAIL_S) break;
      }
    }
    if (firstAgent) { const fin = (await tr()).find(x => x.role === 'agent' && x.text.trim().length > 8); if (fin) firstAgent.text = fin.text; }
    out.first_agent = firstAgent; out.pending_at = pending; out.confirm_at = confirmAt; out.paid_system_event = paidSay;
    out.transcript = await tr();
    await shot(PHASE === 'buy' ? 'pending' : 'paid');
    out.caller_state_in_call = await callerState();
    await em.click('#call'); await page.waitForTimeout(2000);  // hang up
    out.after_hangup = { status: await em.evaluate(() => document.getElementById('status').textContent), caller_state: await callerState() };
    out.msgs = await cpF.evaluate(() => window.__msgs.map(m => m.data));
    const calls = (out.after_hangup.caller_state.last_tool_calls || []).map(x => x.name);
    if (calls.includes('verify_code')) fails.push('the voice tried to submit a code');
    if (out.msgs.some(m => JSON.stringify(m).includes(APPKEY))) fails.push('token in a postMessage');
    const T = out.transcript, users = T.filter(x => x.role === 'user' && x.text.trim());
    if (!out.secure.isSecureContext) fails.push('embed is not a secure context');
    if (!users.length) fails.push('no caller speech transcribed (mic did not reach Gemini)');
    if (!out.msgs.some(m => m.zoommerCall === 'state' && m.state === 'connected')) fails.push('no connected postMessage');
    if (!out.msgs.some(m => m.zoommerCall === 'state' && m.state === 'ended')) fails.push('no ended postMessage');
    if (PHASE === 'buy') {
      if (!pending) fails.push('payment never became pending');
      else if (!T.some(x => x.role === 'agent' && x.t >= t0 + pending * 1000 - 3000 && /SMS/.test(x.text))) fails.push('voice did not mention the SMS confirmation');
    } else {
      if (!firstAgent || !/(Pixel|1[, ]?449|პიქსელ)/i.test(firstAgent.text) || !/ელოდება/.test(firstAgent.text) || /გადახდილია/.test(firstAgent.text)) fails.push('first utterance did not resume the pending payment: ' + (firstAgent && firstAgent.text));
      if (!paidSay) fails.push('no paid system event after the phone confirm');
      else if (!T.slice(paidSay.i + 1).some(x => x.role === 'agent' && /გადახდილია|დადასტურდა|დადასტურებულია/.test(x.text) && !/არ შესრულდა|ვერ შესრულდა/.test(x.text))) fails.push('voice did not say it is paid');
    }
  }
  out.pass = !fails.length; out.fails = fails;
  fs.writeFileSync(OUT + '.json', JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ ...out, caller_state_at_start: undefined }, null, 1).slice(0, 6000));
  await browser.close(); servers.forEach(s => s.close());
  console.log(out.pass ? 'PASS' : 'FAIL: ' + fails.join('; '));
  process.exit(out.pass ? 0 : 1);
})();

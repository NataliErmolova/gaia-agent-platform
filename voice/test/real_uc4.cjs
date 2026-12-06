// UC4 through the REAL nesting: shop http://<host>:4310/shop#assistant → modal iframe http://<host>:8895/w/assistant →
// 📞 tab → https://<host>:3240/embed. Phone confirm through http://<host>:8895/w/phone.html (tap the zoommer.ge/ok/… link,
// press დადასტურება). Screens of shop modal, phone and judge page saved to SHOTS.
// usage: PHASE=buy|callback node test/real_uc4.cjs <wav>
const path = require('path'), https = require('https'), fs = require('fs');
const { chromium } = require(path.join(__dirname, '../../app/node_modules/playwright'));
const wav = path.resolve(process.argv[2]), PHASE = process.env.PHASE || 'buy';
const HOST = '100.80.255.1', SHOP = `http://${HOST}:4310`, CP = `http://${HOST}:8895`, VOICE = `https://${HOST}:3240`;
const SHOTS = process.env.SHOTS || '/home/widger/worktrees/gaia-exp-app/data/experience/voice', OUT = path.join(__dirname, 'out', 'real-' + PHASE);
const AK = fs.readFileSync(path.join(__dirname, '../../app/data/ui-token'), 'utf8').trim();
const MAX_S = +process.env.MAX_S || 120, TAIL_S = +process.env.TAIL_S || 18;
fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(path.dirname(OUT), { recursive: true });
const agent = new https.Agent({ rejectUnauthorized: false });
const callerState = () => new Promise((ok, no) => https.get(`${VOICE}/caller-state`, { agent, headers: { 'x-ui-token': AK } }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => ok(JSON.parse(b))); }).on('error', no));

(async () => {
  const browser = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, args: [
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required',
    '--ignore-certificate-errors', `--unsafely-treat-insecure-origin-as-secure=http://${HOST}:4310,http://${HOST}:8895`] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const judge = await ctx.newPage(); await judge.goto(`${CP}/w/judge.html#k=${AK}`); await judge.waitForTimeout(1200);   // pairs the CP origin
  const phone = await ctx.newPage(); await phone.setViewportSize({ width: 520, height: 900 }); await phone.goto(`${CP}/w/phone.html`); await phone.waitForTimeout(800);
  const shop = await ctx.newPage(); shop.on('pageerror', e => console.log('pageerror:', e.message));
  await shop.goto(`${SHOP}/shop#assistant`); await shop.waitForTimeout(3000);
  const asst = () => shop.frames().find(f => f.url().startsWith(`${CP}/w/assistant`));
  await asst().click('#tabs button[data-t="call"]'); await shop.waitForTimeout(2500);
  const em = shop.frames().find(f => f.url().startsWith(`${VOICE}/embed`));
  const out = { phase: PHASE, chain: shop.frames().map(f => f.url().replace(/#k=.*/, '#k=…')),
    secure: await em.evaluate(() => ({ isSecureContext: window.isSecureContext, status: document.getElementById('status').textContent })) };
  const shots = async tag => { for (const [n, p] of [['shop', shop], ['phone', phone], ['judge', judge]]) { await p.bringToFront(); await p.screenshot({ path: `${SHOTS}/${tag}-${n}.png` }); } await shop.bringToFront(); console.log('shots', tag); };
  const tr = () => em.evaluate(() => window.__gl.transcript);
  const t0 = Date.now(), el = () => (Date.now() - t0) / 1000, fails = [];
  await em.click('#call');
  let first = null, pending = null, conf = null, paid = null;
  while (el() < MAX_S) {
    await shop.waitForTimeout(700);
    const t = await tr();
    if (!first && t.some(x => x.role === 'agent' && x.text.trim().length > 8)) first = el();
    if (PHASE === 'buy') {
      if (!pending) { const s = await callerState(); if (s.pending_payment && s.pending_payment.status === 'pending') { pending = el(); console.log('pending', s.pending_payment); } }
      if (pending && el() > pending + TAIL_S) break;
    } else {
      if (first && !conf && el() > first + 13) {
        await shots('resumed');
        await phone.bringToFront();
        const links = await phone.$$('#list a[data-k="ok"]'); if (!links.length) { fails.push('no ok link on the phone'); break; }
        conf = el(); await links[links.length - 1].click(); await phone.waitForTimeout(1500);
        const f = phone.frames().find(x => /\/ok\/\d+/.test(x.url())); await f.click('#yes'); console.log('confirmed on the phone page at', conf);
        await phone.waitForTimeout(1500); await shop.bringToFront();
      }
      if (conf && !paid) { const i = t.findIndex(x => x.role === 'sys' && x.t >= t0 + conf * 1000 && /გადახდილია/.test(x.text)); if (i >= 0) { paid = { at: el(), i, sys: t[i].text }; console.log('paid line at', paid.at); } }
      if (paid && el() > paid.at + TAIL_S) break;
    }
  }
  await shots(PHASE === 'buy' ? 'pending' : 'paid');
  out.first_agent_at = first; out.pending_at = pending; out.confirm_at = conf; out.paid = paid; out.transcript = await tr();
  await em.click('#call'); await shop.waitForTimeout(2000);
  out.caller_state = await callerState();
  const T = out.transcript;
  if (!out.secure.isSecureContext) fails.push('embed not secure');
  if (!T.some(x => x.role === 'user' && x.text.trim())) fails.push('no caller speech');
  if (PHASE === 'buy' && !pending) fails.push('no pending payment');
  if (PHASE === 'callback') {
    const fa = T.find(x => x.role === 'agent' && x.text.trim().length > 8);
    if (!fa || !/ელოდება/.test(fa.text) || /გადახდილია/.test(fa.text)) fails.push('first utterance is not the resume line: ' + (fa && fa.text));
    if (!paid) fails.push('no paid system line');
    else if (!T.slice(paid.i + 1).some(x => x.role === 'agent' && /გადახდილია|დადასტურდა|დადასტურებულია/.test(x.text))) fails.push('voice did not say paid');
  }
  if ((out.caller_state.last_tool_calls || []).some(x => x.name === 'verify_code')) fails.push('voice submitted a code');
  out.pass = !fails.length; out.fails = fails;
  fs.writeFileSync(OUT + '.json', JSON.stringify(out, null, 1));
  for (const x of T) console.log(' ', x.role, ':', x.text.slice(0, 200));
  await browser.close();
  console.log(out.pass ? 'PASS' : 'FAIL: ' + fails.join('; ')); process.exit(out.pass ? 0 : 1);
})();

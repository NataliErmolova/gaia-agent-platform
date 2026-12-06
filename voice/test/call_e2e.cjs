// Headless Chrome "phone call" against the real page: fake mic = a WAV file, real Gemini Live, real tool runner.
// usage: node test/call_e2e.cjs <wav> [phone]
// env: UNTIL=<tool name to wait for>  CLICK=<sms action to tap when it appears, e.g. verify>  MAX_S=<timeout>  TAIL_S=<seconds after>
//      OUT=<json path>  URL=<page>  SAY_MODE=client|realtime
const path = require('path');
const { chromium } = require(path.join(__dirname, '../../app/node_modules/playwright'));
const wav = path.resolve(process.argv[2]), phone = process.argv[3] || '+995555123456';
const URL = process.env.URL || 'https://100.80.255.1:3230/';
const UNTIL = process.env.UNTIL || 'cart_add', CLICK = process.env.CLICK || '', MAX_S = +process.env.MAX_S || 75, TAIL_S = +process.env.TAIL_S || 12;
(async () => {
  const browser = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('console.error:', m.text().slice(0, 200)); });
  const KEY = require('fs').readFileSync(path.join(__dirname, '../data/ui-token'), 'utf8').trim();
  await page.goto(`${URL}?phone=${encodeURIComponent(phone)}#k=${KEY}`, { waitUntil: 'load' });
  if (process.env.SAY_MODE) await page.evaluate(m => { window.__sayMode = m; }, process.env.SAY_MODE);
  await page.waitForTimeout(800);  // SSE delivers the saved inbox first: everything in it is "old"
  const oldIds = new Set(await page.evaluate(() => [...document.querySelectorAll('#inbox .sms')].map(x => x.dataset.id)));
  const t0 = Date.now(), el = s => (Date.now() - t0) / 1000;
  await page.click('#call');
  let seenUntil = null, clicked = null, sysAt = null;
  const tools = () => page.evaluate(() => window.__events.filter(e => e.type === 'tool').map(e => ({ name: e.name, args: e.args, backend: e.backend, result: e.result })));
  while (el() < MAX_S) {
    await page.waitForTimeout(500);
    const t = await tools();
    if (!seenUntil && t.some(x => x.name === UNTIL)) { seenUntil = el(); console.log(`>>> ${UNTIL} called at ${seenUntil}s`); }
    if (CLICK && !clicked) {
      const fresh = seenUntil ? await page.$$(`#inbox .sms button[data-act="${CLICK}"]`) : [];
      let b = null;
      for (const x of fresh) { const id = await x.evaluate(n => n.closest('.sms').dataset.id); if (!oldIds.has(id)) b = x; }  // only an SMS that arrived in this call
      if (b) { await page.waitForTimeout(1500); await b.click(); clicked = el(); console.log(`>>> tapped ${CLICK} on the phone at ${clicked}s`); }
    }
    if (clicked && !sysAt) { const tr = await page.evaluate(() => window.__gl.transcript); const i = tr.findIndex(x => x.role === 'sys' && x.t >= t0 + clicked * 1000); if (i >= 0) sysAt = el(); }
    if (UNTIL === '-' && el() > TAIL_S) break;
    if (seenUntil && (!CLICK || sysAt) && el() > (sysAt || seenUntil) + TAIL_S) break;
  }
  const out = {
    wav: path.basename(wav), phone, seconds: el(), until: UNTIL, until_at: seenUntil, clicked: CLICK || null, clicked_at: clicked,
    resume_note: await page.evaluate(() => document.getElementById('resume').hidden ? '' : document.getElementById('resume').textContent),
    transcript: await page.evaluate(() => window.__gl.transcript),
    tools: await tools(),
    raw: await page.evaluate(() => { const r = window.__raw, o = []; for (const x of r) { if (o.length && o[o.length-1][0] === x) o[o.length-1][1]++; else o.push([x, 1]); } return o.map(([x, n]) => n > 1 ? `${x} ×${n}` : x); }),
    inbox: await page.evaluate(() => [...document.querySelectorAll('#inbox .sms')].map(s => s.innerText.replace(/\s+/g, ' ').slice(0, 200))),
  };
  await page.screenshot({ path: (process.env.OUT || '/tmp/x').replace(/\.json$/, '') + '.png', fullPage: true }).catch(() => {});
  await page.click('#hang'); await page.waitForTimeout(1500);
  out.after_hangup = await page.evaluate(() => ({ status: document.getElementById('status').textContent, state: window.__state }));
  // assertions: the awaited tool ran; after a tap, a system line arrived and the voice spoke after it
  const tr = out.transcript, fails = [];
  if (UNTIL !== '-' && !seenUntil) fails.push(`tool ${UNTIL} never called`);
  if (CLICK) {
    if (!clicked) fails.push(`no new ${CLICK} button appeared`);
    const si = tr.findIndex(x => x.role === 'sys' && x.t >= t0 + (clicked || 1e9) * 1000);
    if (si < 0) fails.push('no system event after the tap');
    else if (!tr.slice(si + 1).some(x => x.role === 'agent' && x.text.trim().length > 3)) fails.push('voice did not speak after the system event');
    out.system_event = si >= 0 ? tr[si].text : null;
  }
  if (UNTIL === '-' && !tr.some(x => x.role === 'agent' && x.text.trim().length > 3 && tr.indexOf(x) > tr.findIndex(y => y.role === 'user'))) fails.push('no agent answer after the caller spoke');
  out.pass = !fails.length; out.fails = fails;
  console.log(JSON.stringify(out, null, 1));
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
  await browser.close();
  console.log(out.pass ? 'PASS' : 'FAIL: ' + fails.join('; '));
  process.exit(out.pass ? 0 : 1);
})();

// Plays the HUMAN: opens a Flitt hosted checkout and pays with a Flitt test card. Usage: node scripts/flitt-pay.js <url> [card]
import { chromium } from 'playwright';
const [url, card = '4444555511116666'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/home/widger/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell' }); const p = await b.newPage();
await p.goto(url, { waitUntil: 'networkidle' });
await p.getByText('Card', { exact: true }).first().click(); await p.waitForTimeout(1500);
if (process.env.DUMP) { console.log(await p.evaluate(() => [...document.querySelectorAll('input,button')].map(e => e.tagName + ' ' + e.name + ' ' + e.id + ' ' + e.type + ' ' + (e.innerText||'').slice(0,20)).join('\n'))); } await p.screenshot({ path: 'data/flitt-1.png' });
const fr = p; const fill = async (sel, v) => { const l = fr.locator(sel).first(); await l.fill(v); };
await fill('input[name=f-card_number]', card);
await fill('input[name=f-expiry_date]', '1230');
await fill('input[name=f-cvv2]', '123');
await p.screenshot({ path: 'data/flitt-2.png' });
await p.getByRole('button', { name: /^Pay\s+[0-9]/ }).click();
await p.waitForTimeout(8000); await p.screenshot({ path: 'data/flitt-3.png' }); console.log('final url', p.url()); await b.close();

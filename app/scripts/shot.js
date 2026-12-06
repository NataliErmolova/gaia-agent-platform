// Screenshot the demo UI. Usage: node scripts/shot.js [out.png] [width]
import { chromium } from 'playwright'; import fs from 'fs';
const T = fs.readFileSync(new URL('../data/ui-token', import.meta.url), 'utf8').trim();
const [out = 'data/ui.png', w = '1440'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await b.newPage({ viewport: { width: +w, height: +w < 800 ? 844 : 900 } });
p.on('pageerror', e => console.log('pageerror', e.message)); p.on('console', m => m.type() === 'error' && console.log('console', m.text()));
await p.goto(`${process.env.BASE || 'http://127.0.0.1:8880'}/#k=${T}`, { waitUntil: 'load' }); await p.waitForTimeout(1500);
await p.screenshot({ path: out, fullPage: false }); await b.close(); console.log('saved', out);

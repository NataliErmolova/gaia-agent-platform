// Unit test of the intent check (src/payments.js intentCheck) with the near misses found in review.
// Runs on a temporary copy of src/ so it never touches the live data folder or audit chain.
import fs from 'fs'; import os from 'os'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'intent-'));
fs.cpSync(path.join(here, '../src'), path.join(tmp, 'src'), { recursive: true });
fs.symlinkSync(path.join(here, '../node_modules'), path.join(tmp, 'node_modules')); fs.copyFileSync(path.join(here, '../package.json'), path.join(tmp, 'package.json'));
const { S } = await import(path.join(tmp, 'src/state.js'));
const { intentCheck } = await import(path.join(tmp, 'src/payments.js'));
let id = 0; const say = (text, extra = {}) => S.chat.push({ id: 'u' + (++id), role: 'user', text, at: new Date().toISOString(), ...extra });
const charger = { id: '900001', title: 'USB დამტენი 18W (Quick Charge)', price: 3900, qty: 1 };
const cable = { id: '900004', title: 'USB-C კაბელი 1მ (60W)', price: 1900, qty: 1 };
const cable2m = { id: '900005', title: 'USB-C კაბელი 2მ (60W)', price: 2500, qty: 1 };
const ulefone = { id: '54241', title: 'Ulefone Armor Mini 20 1/8GB', price: 19900, qty: 1 };
const thirty = { id: '777', title: 'ეკრანის დამცავი მინა', price: 3000, qty: 1 };
const case15 = { id: '15', title: 'სილიკონის ქეისი iPhone 15', price: 1500, qty: 1 };
const px = c => ({ id: 'px-' + c, title: `Google Pixel 10A 5G 8/128GB ${c}`, price: 14900, qty: 1 });
const stuffed = { id: '666', title: 'USB კაბელი დამტენი ქეისი მინა ყურსასმენი iPhone Samsung Pixel Xiaomi Galaxy Redmi Note Pro 18W 60W', price: 1000, qty: 1 };
const cases = [];
const t = (name, items, expectOk) => { const r = intentCheck(items); const okNow = !r.miss.length; cases.push([okNow === expectOk ? 'PASS' : 'FAIL', name, okNow ? 'auto: ' + r.use.join(',') : r.miss.join('; ')]); if (okNow) r.use.forEach(k => S.intentUsed.add(k)); };
const fresh = (...msgs) => { S.chat.length = 0; S.intentUsed.clear(); msgs.forEach(m => say(m)); };
// positives: the demo phrases
fresh('იყიდე 39₾-იანი დამტენი'); t('DEMO "იყიდე 39₾-იანი დამტენი" → charger auto (word + exact price)', [charger], true);
fresh('იყიდე USB Wall Charger 18W (Quick Charge) (39₾)'); t('e2e-ui English name of the charger → auto', [{ ...charger, catalog_title: 'USB დამტენი 18W (Quick Charge)' }], true);
fresh('კიდევ ერთი USB დამტენი 18W იყიდე'); t('DEMO "კიდევ ერთი USB დამტენი 18W იყიდე" → auto', [charger], true);
fresh('USB-C კაბელი 1მ 60W გადაიხადე სოლანით, ჯერ x402-ით გადაამოწმე მარაგი'); t('DEMO cable on Solana → auto', [cable], true);
fresh('იყიდე Pixel 10A 8/128GB Obsidian'); t('exact Pixel variant named → that variant auto', [px('Obsidian')], true);
// one message, one item, once
fresh('იყიდე USB-C კაბელი 1მ 60W'); t('cable bought', [cable], true); t('same cable again without a new request → human', [cable], false);
fresh('იყიდე USB-C კაბელი 1მ 60W და USB დამტენი 18W'); t('one message naming two items → only one of them alone', [cable, charger], false);
fresh('იყიდე USB-C კაბელი 1მ 60W'); t('same item on two lines (qty 1 each) → human', [cable, { ...cable }], false);
fresh('მინდა 2 წლიანი გარანტია'); t('qty 2 never agent-only', [{ ...charger, qty: 2 }], false);
// not a purchase request
fresh(); say('ავტომატურად იყიდე 200₾-მდე, ჯამში 3000₾, 30 დღე', { mandate_setting: true }); t('mandate sentence "30 დღე / 200₾" → no 30₾ item', [thirty], false);
fresh('iPhone 15 ქეისი რა ღირს?'); t('price question → no', [case15], false);
fresh('რამდენი ღირს USB დამტენი 18W?'); t('price question about the charger → no', [charger], false);
fresh('მინდა ვიცოდე რა ღირს USB დამტენი 18W'); t('"მინდა ვიცოდე რა ღირს …" (want to know) → no', [charger], false);
fresh('I want to know the price of the USB დამტენი 18W.'); t('"I want to know the price …" → no', [charger], false);
fresh("don't buy the USB charger 18W, I only want the cable"); t('negation → no', [charger], false);
fresh('USB რამე 39 ლარად? არა, მხოლოდ კაბელი'); t('question + "არა" → no', [charger], false);
fresh('იყიდე USB-C კაბელი 1მ 60W, USB დამტენი 18W უკვე მაქვს'); t('"… დამტენი უკვე მაქვს" (already have) → charger no', [charger], false);
fresh('იყიდე USB-C კაბელი 1მ 60W, USB დამტენი 18W-ის ნაცვლად'); t('"instead of the charger" → charger no', [charger], false);
fresh('buy the cable 1მ 60W without the USB დამტენი 18W'); t('"without the charger" → charger no', [charger], false);
fresh('I want a refund for the USB დამტენი 18W, it broke'); t('typed refund request → no new charger', [charger], false);
fresh('what happened to my order of the USB დამტენი 18W'); t('"my order of …" → no', [charger], false);
fresh(); say('USB დამტენი 18W დამწვარი მოვიდა', { claim: true }); t('photo claim text → no', [charger], false);
// wrong variant / near miss
fresh('იყიდე USB-C კაბელი 1მ 60W'); t('cable request → charger no (shared generic "usb")', [charger], false);
fresh('იყიდე USB-C კაბელი 1მ 60W'); t('1 m cable asked → 2 m cable no', [cable2m], false);
fresh('იყიდე Ulefone Armor Mini 5'); t('"Mini 5" → "Mini 20" no', [ulefone], false);
fresh('იყიდე Pixel 8/128GB'); t('"Pixel 8/128GB" → Ulefone no', [ulefone], false);
fresh('იყიდე Pixel 10A 8/128GB Obsidian'); t('Obsidian asked → Lavender no', [px('Lavender')], false);
fresh('იყიდე Pixel 10A'); t('"Pixel 10A" → three colours in one checkout no', [px('Obsidian'), px('Lavender'), px('Berry')], false);
fresh('იყიდე USB-C კაბელი 1მ 60W'); t('keyword-stuffed merchant title → no', [stuffed], false);
fresh('კიდევ ერთი დამტენი იყიდე'); t('"კიდევ ერთი დამტენი" (no model, no price) → no', [charger], false);
// final review probes
fresh('buy Pixel 10A Obsidian 149₾'); t('other colour + price → Lavender no', [px('Lavender')], false);
fresh('იყიდე Pixel 10A 149₾'); t('model + price, no size/colour → human', [px('Lavender')], false);
fresh('don\u2019t buy the USB დამტენი 18W'); t('curly apostrophe negation → no', [charger], false);
fresh("I shouldn't buy the USB დამტენი 18W"); t('"shouldn\'t buy" → no', [charger], false);
fresh('cancel, stop, buy nothing: USB დამტენი 18W'); t('"cancel / nothing" → no', [charger], false);
fresh('ვერ იყიდე USB დამტენი 18W'); t('"ვერ" → no', [charger], false);
for (const c of cases) console.log(c.join(' | '));
console.log(`\n${cases.filter(c => c[0] === 'PASS').length} pass, ${cases.filter(c => c[0] === 'FAIL').length} fail`); fs.rmSync(tmp, { recursive: true, force: true });
process.exit(cases.some(c => c[0] === 'FAIL') ? 1 : 0);

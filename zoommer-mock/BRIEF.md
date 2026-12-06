# Brief: Zoommer mock + real Flitt sandbox — buy as a real customer would

Owner: Gaioz. Hackathon: GAIA Agentic Payments (deadline 6 Dec). Work only in this folder; commit on a branch, stage files by name.

## Goal
A person opens http://100.80.255.1:4300/shop and buys exactly like on zoommer.ge: browse → product → add to cart →
checkout (შეკვეთის დეტალები) → შემდეგი → pay on the **real Flitt sandbox page** with a test card → back to the shop →
order shows paid. Then cancel/return → refund through Flitt. Declined card shows a failed payment.

## Sources (use these, do not invent)
- `zoommer-swagger.json` — real Zoommer API. Mirror paths, params, field names exactly. Return the full field sets
  (null where unknown), not subsets.
- `reference/zoommer-home.png`, `reference/zoommer-checkout.png` — real zoommer.ge UI. Match layout, colours, texts in
  Georgian: orange top bar (*7007, links, flag), logo, ნავიგაცია, search, კალათა, პროფილი, %, left category menu, banner
  slider, product cards (BEST PRICE badge, price + crossed old price, "თვეში: X ₾-დან", compare, დამატება), chat avatar
  bottom right. Checkout: ფიზიკური/იურიდიული პირი, ადგილზე მომიტანეთ / ჩემით წავიღებ, city, add address, recipient
  name/surname/personal number/phone, summary (თანხა, მიწოდების ღირებულება, გადასახდელი თანხა), შემდეგი, promo code.
- Catalog: the real scraped Zoommer phones in `../catalog/zoommer/phones.jsonl` (schema `../catalog/SCHEMA.md`);
  use their real image_url (hotlink, don't download). Replace the invented seed products.
- Flitt client that already works on the real sandbox: `../app/src/flitt.js` (merchant 1549901, secret "test";
  checkoutUrl, status, reverse, capture, signature). Docs: docs.flitt.com. Proven facts: `../app/GATES.md`.
  Test cards: 4444555511116666 approve, 4444111155556666 decline. Prefix order ids `gaia-zm-` (shared test merchant).
  Amounts in tetri; result is `order_status`, never trust the redirect alone — re-read status from Flitt.

## Payments, the Zoommer way
Real Zoommer pays via `/v1/Payments/start` (returns payRedirectUrl) and the bank returns via `/v1/Payments/result/...`
(see swagger, also tbcresult). Implement exactly those routes: start → Flitt `checkout/url` (response_url back to
/v1/Payments/result, server_callback_url optional) → payRedirectUrl = Flitt page; result → read Flitt status → order paid
or failed. Cancel / return-order of a paid order → Flitt `reverse`. This is Zoommer's own payment integration (Flitt as
its gateway), NOT the agent layer.

## Remove
All agent/AP2 parts: `/internal/*`, HMAC hooks, `external_ucp`, simulate-payment/refund, injection product and vip
bundle, scenario cards, `scripts/sign.ts`. (The agent + control plane live in `../app`; they will later call these same
Zoommer routes.)

## Also build
Swagger routes the checkout needs: Deliveries (slots), Shops/branches, Shops/cities, Content/cities, PromoCodes
check/set, Orders/check-cart, Products/check-availability, Orders/return-order. Values not in the swagger (enum values,
statuses, fees) are **assumptions** — list each one in README "Assumptions".
Admin (our own design, swagger has none): orders with status + Flitt order id/status, actions ship / accept return /
refund, activity log.
Mark every page with a thin "DEMO — not zoommer.ge" bar. Never collect real credentials; OTP stays a demo code.

## Done = seen working
Drive it with Playwright (headless chromium at ~/.cache/ms-playwright/chromium_headless_shell-1255; see
`../app/scripts/flitt-pay.js` for filling Flitt's page): approve purchase → paid; decline → failed; return → refunded
(Flitt status `reversed`). Screenshot shop vs reference images and compare. Report what you did NOT observe.
Server runs in Herdr terminal t58 (`npm start`, HOST=100.80.255.1 PORT=4300); restart it there after changes.

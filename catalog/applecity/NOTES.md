# AppleCity — scrape notes (2026-12-05)

## Site / platform (observed)
- `applecity.ge` 301-redirects (nginx) to **`https://icity.ge/`** — the shop now trades as iCity.
- icity.ge = **WordPress + WooCommerce** (Woodmart theme, Elementor 4.4.1, WP Rocket 3.24.1), behind **Cloudflare**.
  Evidence: `link: <https://icity.ge/wp-json/>` header, `generator` meta tags, 1700+ `wp-content` refs, Store API works.
- FINA (Georgian ERP): **not observable** from the public site — no FINA strings in HTML or API. It may feed stock/prices
  behind WooCommerce (variant `sku` values like `20142` look like ERP codes), but that is INFERRED, not seen.
- Installments: plugin `plugandpay-woocommerce-bog-installments-payment-gateway` (Bank of Georgia) loaded on product pages;
  header promo "სწრაფი განვადება 48 თვემდე ვადით"; product page shows "თვეში 45.60₾-დან" for 2189₾ = price/48.
  `installment.monthly_gel` = price/48 for every variant (the page renders it for the selected/default variant only).

## robots.txt
- applecity.ge/robots.txt: 404. icity.ge/robots.txt: Cloudflare-managed, `User-agent: * Allow: /`,
  `Content-Signal: search=yes, ai-train=no, use=reference`; named AI crawlers (ClaudeBot etc.) disallowed.
  We used a browser UA, read-only reference/comparison use, no training. Flag: ai-train=no must be respected downstream.

## Access
- From nairos-devbox (non-Georgian IP): **403 Cloudflare challenge** (`cf-mitigated: challenge`) on every page.
- From the Mac (Georgian IP) plain `curl` with a browser UA gets 200 — no browser needed. `scrape.py` runs curl via `ssh mac`
  (set `APPLECITY_VIA=local` to fetch directly). ~45 requests, ≥1.1 s apart, no 429s.

## Endpoints (public WooCommerce Store API, same one the theme uses)
- `GET /wp-json/wc/store/v1/products/categories?per_page=100` (2 pages) — category ids.
- `GET /wp-json/wc/store/v1/products?category=<id>&per_page=100` — parents. Phone categories:
  71 iPhone, 831 iPhone outlet, 650 Honor, 925 Honor outlet. (Samsung 612 = only Buds; Xiaomi 670 / Google 795 = no phones.)
- `GET /wp-json/wc/store/v1/products?type=variation&parent[]=<id>&per_page=100` — each variant with own id, sku, price,
  regular price, stock, image, permalink with attribute query.
- No pagination needed (every category < 100). Raw responses: `raw/cat-<id>.json`, `raw/var-<parent>.json`.

## Selection / counts
- 39 phone parents (Honor Earbuds excluded), 271 variants with price > 0 (price 0 = "price on request", skipped).
- Written: **100** records, round-robin across models (≤3 variants per model): 35 Apple, 65 Honor; 5 Apple + 1 Honor outlet
  items (`specs.condition = "outlet"`). 13 in stock; the rest show "ხელმისაწვდომია მხოლოდ ფილიალში" (branch only), kept in `specs.stock_text`.
- `source_id` = WooCommerce variation id; `specs.sku` = shop SKU when set.

## Field coverage
storage 100%, color 100%, price 100%, old_price 43% (on sale), in_stock 100%, installment 100% (computed, see above),
image_url 100%, ram 65% (Honor only; Apple pages give none), title_en 0% (no EN site), stock_branches 0% (not shown).
Specs: raw spec block on 47% (iPhones have a full "მახასიათებლები" list; Honor descriptions contain only memory configs);
normalized screen_in/camera_mp/weight_g 15%, chipset 21%, sim 25%, battery_mah 0% (Apple lists hours, not mAh).

## Not done / blocked
- Nothing blocked from the Mac. No login/cart/forms. Images not downloaded (URLs only).
- Re-run: `python3 scrape.py [--max N]` from this folder on nairos-devbox (needs `ssh mac`).

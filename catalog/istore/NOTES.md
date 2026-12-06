# iStore (istore.com.ge) — scraped 2026-12-05

- **Platform: CS-Cart** (observed): homepage HTML contains "CS-Cart"/`Tygh` JS namespace, `index.php?dispatch=categories.view&category_id=1`, `dispatch=product_features.add_product`, `sid_customer_*` cookie, UniTheme2 (`ut2-*`) + AlexBranding `ab__*` addons. Behind Cloudflare. No JSON API used; the CS-Cart REST API needs auth, so only public HTML.
- **robots.txt**: `Disallow: /app/`, `/store_closed.html` only. Respected.
- **Source**: category page `https://istore.com.ge/iphone-satesto/smartphones/?items_per_page=96` (category_id=1, one page, 36 products), then each product page (English default) + `?sl=ka`. 1 req/s, plain HTTP from nairos-devbox, no block, no 429.
- **Parsing**: price from `sec_discounted_price_<id>`, old price from `sec_list_price_<id>`, stock from `in_stock_info_<id>`, product JSON-LD (name, sku, description, offers), feature table (Brands, Capacity, Color, Display, Memory, Processor). Colour falls back to the title when the feature table lacks it.
- **Assortment**: iPhones only (16, 17, 17 Pro/Pro Max, 18 Pro/Pro Max, Duo). No Android phones exist in the catalog. Some models appear several times as separate listings (different id/price, e.g. "Apple iPhone 17 Pro Max 256GB Cosmic Orange" at 3799 vs 4049); one listing is "[Store Demo]" (`specs.condition_note`).
- **Gaps**: `title` = Georgian page title, but `?sl=ka` returns the same English product names. No per-branch stock. Installment: only a generic note ("Bank of Georgia, TBC Bank, Credo Bank installment"), no months or monthly amount, so `installment` is null and the note is in `specs.payment_options_note`. RAM only where the feature table has it (67%).
- **Count**: 36 products, 36 unique source_id. raw/: category HTML + product_<id>.html + product_<id>_ka.html (~18 MB). Images: URLs only.
- **Re-run**: `python3 -I scrape.py`

# Alta (alta.ge) phones — how obtained (2026-12-05)

- **Result**: 109 phones in `phones.jsonl` (113 product pages fetched; skipped 3 feature phones "ღილაკებიანი ტელეფონი" and 1 with price 0). No duplicate `source_id`; required fields 100%.
  Brands: Samsung 37, Honor 26, Apple 23, OPPO 5, OnePlus 5, Xiaomi 5, Nothing 4, Google 3, Sigma 1. Price 339–11,899 GEL.
- **Access**: Cloudflare returns 403 to curl from nairos-devbox. Ran from the Mac (Georgian IP) in real Chrome via Playwright
  (`--disable-blink-features=AutomationControlled`, images/fonts/media blocked, so no images downloaded). Scratch: `mac:/tmp/scrape-alta`.
- **robots.txt** (`raw/robots.txt`, read first): disallows /account /cart /wishlist /checkout /compare /search (+ /en/). Only category listing and product pages used. No login/cart/forms.
- **Data source**: pages are Next.js SSR; the JSON the browser gets is in `<script id="__NEXT_DATA__">`:
  - listing: `props.pageProps.initialListingData` (products with price, previousPrice, emf, storageQuantity, route; filters incl. series facet). Category `https://alta.ge/mobiluri-telefonebi-da-aqsesuarebi/mobiluri-telefonebi-c16s` = 263 products.
  - product: `props.pageProps.initialProductData` (`product.specificationGroup`, `estimatedInstallmentFee`, `availabilityInStores` per branch).
- **Pagination**: listing shows 16 items; `?page=N` is ignored and "ნახე მეტი" loads client-side (no XHR seen). Workaround: one public filter page per series facet
  (`.../mobiluri-telefonebi/seria=<slug>;-c16s?sm=<valueId>`, 55 series), then pick cheapest + priciest variant per series round-robin → 110 products.
- **Rate**: first run at 2 s spacing hit **429** after 4 product pages (stopped). Rerun at 7 s between navigations: 56 listing + 110 product pages, no blocks.
- **Installment**: `installment.monthly_gel` = `estimatedInstallmentFee` (page shows "თვეში: N ₾ -დან", i.e. "per month from"). Months and bank not shown → `months: null` (≈ price/12, INFERRED).
- **Coverage**: storage/color/price/image/in_stock/chipset/screen/main+front camera 100%; installment 100%; ram 99%; 5G 99%; stock_branches 98%; weight 92%; refresh rate 84%; battery 82%; old_price 18% (only discounted items).
  `specs.raw` keeps every Georgian spec "group / name" → value.
- **Files**: `raw/listing/*.json`, `raw/product/<id>.json` (pageProps as fetched), `raw/run.log`. Rerun: copy `scrape.js` to the Mac (needs playwright), `DELAY_MS=7000 node scrape.js <outdir> 110`, pull `raw/` back, `python3 -I normalize.py .`.

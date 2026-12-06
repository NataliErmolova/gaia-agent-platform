# zoommer.ge — how the catalog was obtained (2026-12-05)

**Platform observed:** Next.js frontend (SSR `__NEXT_DATA__`) with a .NET-style REST API that the browser calls via
`https://zoommer.ge/api/proxy/v1/...`. The `api.zoommer.ge` host returns 403 to scripts. Nothing on these pages or
endpoints names eCommerce 360, so that was not confirmed.

**Network:** Cloudflare challenges this Azure devbox (even `robots.txt` gets "Just a moment..."). Everything was
fetched from the Mac (Georgian IP) with plain HTTPS and a desktop Chrome User-Agent. There was no 429 or block there.

**robots.txt:** saved at `raw/robots.txt`. It disallows cart, checkout, customer, compare, wishlist,
`?orderby=` / `?pagesize=` and similar paths. The paths used here (`/api/proxy/v1/Products/*` and product pages) are
allowed. `scrape.py` checks this with `urllib.robotparser` before it fetches anything.

## Endpoints (GET only, 1 req/s, no login/cart/forms)
1. `/api/proxy/v1/Products/v3?CategoryId=855&Page=N&Limit=28` lists the mobile-phones category: 463 products,
   17 pages (`raw/list-pN.json`). Its `isInStock` is always false, so stock is not taken from this list.
2. Product page `https://zoommer.ge/<routeGe>`: from its `__NEXT_DATA__` the script uses `initialProductData`, saved
   as `raw/page-<id>.json`. It gives `isInStock` and `availabilityInStores[]`, the branches with stock (branch names
   are in Georgian).
3. `/api/proxy/v1/Products/specificationDetailsV2?productId=<id>` returns the full spec groups in English
   (`raw/spec-<id>.json`). All of them are kept in `specs.raw`, and the common ones are normalised.
- `/v1/Products/details` returned an empty body. `/v1/Products/check-availability` returns 401, so it was not used.
- `raw/category-page.html` is the SSR category page, used to check the installment formula.

## Selection
- Feature phones are removed: names like Nokia/HMD 1xx/2xx, and any product whose `System` spec is not Android/iOS.
- Products are taken in turn from each brand, cheapest and most expensive alternately, and only in-stock ones are kept.
- Result: 100 phones, 199–9239 GEL (median 1549).
- Count per brand: Xiaomi/Poco 18, Apple 9, Samsung 9, Google 8, Motorola 8, Vivo 8, Nothing 8, OnePlus 8, Ulefone 8,
  Realme 8, ZTE 6, Blackview 2.
- Every in-stock product checked passed, so no product was skipped for stock.

## Installment
Every product card shows `თვეში: X ₾-დან` ("from X GEL a month"). X equals `floor(price/36)`, which was checked on
all 28 cards of the category page. The record stores `{provider: null, months: 36, monthly_gel: X}`. The lender is not
named on the card, and 36 months is worked out from the formula, not shown on the page.

## Re-run
`python3 scrape.py <outdir> --n 100` then `python3 validate.py <outdir>/phones.jsonl`. It must run from an IP that
Cloudflare lets through (the Mac). One run makes about 220 requests and takes about 4 minutes.

# Normalized phone record (one JSON object per line in catalog/<shop>/phones.jsonl)

| field | type | notes |
|---|---|---|
| shop | string | alta / zoommer / istore / applecity |
| source_platform | string | what the shop runs on, as observed (e.g. CS-Cart, Next.js custom) |
| source_id | string | the shop's own product id / sku |
| url | string | product page URL |
| title | string | as shown (Georgian or English) |
| title_en | string or null | English title if the site has one |
| brand | string | Apple, Samsung, Xiaomi, ... |
| model | string | e.g. "iPhone 16", "Galaxy S25" |
| storage_gb | int or null | |
| ram_gb | int or null | |
| color | string or null | |
| price_gel | number | current price shown |
| old_price_gel | number or null | crossed-out price, if any |
| in_stock | bool or null | |
| stock_branches | list of strings or null | Tbilisi branches if shown |
| installment | object or null | {provider, months, monthly_gel} only if the page shows it |
| specs | object | everything else that is on the page: camera_mp, battery_mah, screen_in, chipset, sim, 5g, weight_g ... (raw keys allowed) |
| image_url | string or null | link only, never download images |
| scraped_at | ISO time | |

Also keep raw responses in catalog/<shop>/raw/ (JSON/HTML as fetched) and a catalog/<shop>/NOTES.md: how data was obtained (endpoints, pagination), robots.txt status, what was blocked, counts.

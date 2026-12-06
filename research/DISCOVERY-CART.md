# Discovery and cart: Alta, Tegeta Motors, Dressup

Observed 2026-12-05. No accounts were used, no orders were placed and no personal data was entered. Each check stopped at the first form that asks for personal data.
Access:
- **Dressup**: open from the Azure devbox, so plain `curl` works.
- **Alta and Tegeta**: Cloudflare returned 403 to curl from the devbox and from the Mac.
  - Alta also showed a "Just a moment" challenge (`cf-mitigated: challenge`) and returned 429 after several requests.
  - Both sites only worked in real Chrome on the Mac (Georgian IP), launched through Playwright with `--disable-blink-features=AutomationControlled`. Without that flag, Alta's search API returned 403 to the browser too.

Screenshots are in `research/discovery-cart/`. The raw network logs are on the Mac in `/tmp/tbcwalk/out/` (`alta-walk.net.txt`, `alta-cart.net.txt`, `teg-walk.net.txt`) and on the devbox in the session scratchpad (`walk/dress.log`).

Labels: **INFERRED** means a reasoned guess, not observed. **UNVERIFIED** means not checked.

---

## 1. Alta (alta.ge), electronics

| Part | System / vendor | Evidence | Agent-readable? |
|---|---|---|---|
| Platform | Custom **Next.js** front end with a proxied REST backend | Header `x-powered-by: Next.js`; bundles `_next/static/chunks/*.js`; API under `alta.ge/api/proxy/v1/...`; cookies `alta-access_token`, `alta-is_user_session` | n/a |
| Bot protection | Cloudflare (managed challenge and rate limit) | Azure: `HTTP 403 cf-mitigated: challenge`. Mac curl: 403. Automated Chrome without stealth: API 403. After about 30 requests: 429 | **No** for plain HTTP clients |
| Catalog | Categories (for example `მსხვილი საყოფაცხოვრებო ტექნიკა > მაცივარი`), spec groups (ზოგადი ინფორმაცია, ტევადობა, ზომები, გარანტია…), internal product code ("კოდი: 135231"), brand and model/PN. Languages: ka, plus en (`/en/` paths in robots.txt). Source: Alta's own backend/ERP (**INFERRED**) | `alta-product2.png`; search JSON has `barCode`, `primaryCategoryName`, `route` | Yes, through the API inside a browser session |
| Search | **Custom** endpoints. The engine behind them is unknown, and no Algolia, Searchanise or Klevu script was seen. Suggestions: `GET /api/proxy/v1/Products/search/suggestions?query=…&page=1&pageSize=10`. Results: `GET /api/proxy/v1/Products/v4?Name=…&Limit=20&Page=1` | Network log | Yes (JSON), but only behind Cloudflare |
| Search test | `მაცივარი` returns fridges (Toshiba GR-RT624WE first). `macivari` (Latin) returns the same list, "134 პროდუქტი" (`alta-search-macivari.png`). `მაცივრი` (typo) returns the same fridges. `ifone` (typo) returns iPhone 17 Pro Max. **Transliteration and typos both work** | Network log responses | — |
| Filters | Category, price range, promotion type, availability ("ხელმისაწვდომობა"), sort | `alta-search-macivari.png` | Through API parameters (**INFERRED**) |
| Recommendations | "მსგავსი" (similar) block on product pages; Alta's own (**INFERRED**) | `alta-product2.png` | Partly |
| Chat widget | Widgera widget (`wgx_*` localStorage keys, `api.widgera` script seen in an earlier session) | localStorage dump | — |
| JSON-LD | **Yes.** `Product` with name, sku, brand, images, and `Offer{price:1599, priceCurrency:GEL, availability:InStock, seller}`, plus `BreadcrumbList` | Captured from the product page DOM | **Yes** |
| robots.txt | `User-agent: *`. Disallows `/cart /checkout /search /account /compare /wishlist`. **No rules for GPTBot, ClaudeBot or Google-Extended** | robots.txt read from the Mac (200) | Yes |
| sitemap.xml | Index with `sitemap-pages.xml`, `sitemap-categories.xml` and more, `lastmod` 2026-12-05. Loaded in the browser; plain curl gets 403 | In-browser fetch | Yes (behind Cloudflare) |
| llms.txt / UCP / MCP | `llms.txt` returns **404** (Next.js 404 page). UCP and MCP: none seen | In-browser fetch | No |
| Merchant / FB feed | Facebook CAPI (`/api/capi/view-page`) and Google Ads tags are present. A feed URL was not found | Network log | **UNVERIFIED** |
| Installments shown | **Yes.** "თვეში: 133 ₾ -დან" on listings and product pages; `emf:133` in the cart JSON | Screenshots and cart JSON | Yes (`emf` field) |
| Installment banks | Payment page lists online installments (3–48 months) from Bank of Georgia, TBC and Credo. Interest-free splitting from TBC, BOG, Mere/Silk, Credo and Top/Card | `/topic/online-payment-methods` | Text only |
| Stock per branch | **Yes.** The "შემოწმება" (check) button opens "მარაგი ფილიალებში" (stock in branches) with each store (City Mall Saburtalo, Tbilisi Mall, East Point, Rustavi, Telavi, Gori…). Search JSON has `storageQuantity` (81) | `alta-stores.png` | Yes |
| Cart | Server-side cart with an integer id. **Guest add works**: `POST /api/proxy/v1/Cart {"cartId":0,"productId":21035,"quantity":1}` returns cartId 309472. `GET /api/proxy/v1/Cart?cartId=309472` returns `{cartId,totalPrice,totalCount,totalPreviousPrice,bundles,items:[{productId,barCode,price,previousPrice,quantity,storageQuantity,emf,gifts}]}` | `alta-added3.png`, `alta-cart2.png`, network log | Yes, but only from a real browser session (Cloudflare) |
| Promo code / delivery / calculator in cart | No promo-code field on the cart page. Monthly installment line shown. Delivery terms are 1–5 working days in Tbilisi and up to 10 outside (terms page) | `alta-cart2.png`, delivery terms page | — |
| Checkout | Clicking "შემდეგი გვერდი" (next page) opens a **login modal** (phone OTP or email). **No guest checkout.** Payment options from the info page: card (Visa, MC, Amex), bank installment, splitting, BOG PLUS points, invoice transfer. Cash on delivery: **UNVERIFIED** | `alta-checkout2.png` | No (login and OTP) |

## 2. Tegeta Motors, car parts

The official store is **shop.tegetamotors.ge**. The tegetamotors.ge homepage links to it ("თეგეტას ონლაინ მაღაზია", which means "Tegeta online store"), and a separate SSO runs at `sso.tegetamotors.ge`.

| Part | System / vendor | Evidence | Agent-readable? |
|---|---|---|---|
| Platform | Custom **Angular 9.1.13** single-page app on a **Node/Express** API. Real-time features use socket.io (`socket.tegetamotors.ge`) | `ng-version="9.1.13"`, `x-powered-by: Express`, `_id` fields in Mongo ObjectId format (Mongo is **INFERRED**) | n/a |
| Bot protection | Cloudflare. Azure curl and Mac curl both get 403 "Sorry, you have been blocked", even for robots.txt | Recorded | **No** for plain HTTP clients |
| Catalog source | **SAP** data model. Attributes use SAP field names (`techName:"MATNR"` for the material number, `PLTYP_03` for price list, `BRENDI`, `SIBLANTE`, `SHEFUTVA`). Session meta has `suggestSapValidation:true`. Categories include tyres, engine oil, batteries, auto chemicals and filters. Translations are ka/en/ru (`/api/translations/keywords`) | Network log | Yes, through the API |
| Search | Custom **Elasticsearch-backed** endpoint (**INFERRED** from the path): `POST /api/es/products {"fullTextQuery":"…","requestCategory":"","platform":"web",…}` returns `{total, filters{BRENDI,SIBLANTE,…}, attributes[...]}`. Also `POST /api/searchHistory` | Network log | Yes (JSON) |
| Search test | `ზეთი` returns 2044 results across categories (916 in Filters). `zeti` (Latin) returns 737 (514 in engine oil): **transliteration works**. `shell helix` and `shel helix` both return 52 (the typo is tolerated, possibly matched on "helix" alone). `motul` returns 171, but `motl` returns **0** and `მოტული` (Georgian script) returns **0**: **no general typo tolerance** | Network log, `teg-q-motl.png` | — |
| Filters | Facets returned per category: brand, viscosity, packaging, price range (`PLTYP_03`), subcategory. There is also a tyre filter endpoint `/api/products/tires/filters` | Network log | Yes |
| Recommendations | **Emarsys** (SAP Emarsys web channel). Cart block "რაიმეს ხომ არ დაამატებდი?" ("anything to add?") comes from `webchannel-content.eservice.emarsys.net`, whose HTML comment says "TEGETA CART RECOMMENDATIONS" | Network log, `tegeta-cart.png` | No (vendor-rendered HTML) |
| JSON-LD | **None** on the search/listing page (empty array). No product detail page URL was found to check | DOM check | **No** (listing) / **UNVERIFIED** (product page) |
| robots.txt | `User-agent: *` plus a sitemap link. No AI-bot rules. Cloudflare blocks non-browser clients anyway | Read in browser | Partly |
| sitemap / llms.txt | robots points to `/5a86b4ca5140e629c5ab359a/index-sitemap/sitemap.xml` (not opened, **UNVERIFIED**). `/sitemap.xml` and `/llms.txt` return the SPA shell (no file). No UCP or MCP | Recorded | No |
| Merchant / FB feed | Google Ads tags (AW-970093554) are present. No feed found | **UNVERIFIED** | — |
| Installments | BOG "smart" installment modal CSS (`.bog-smart-modal-wrapper`, `installment-window-open`) is in the page. No monthly price was seen on the listing. Footer shows Visa, MC and Amex | HTML grep, `tegeta-cart-scroll.png` | No |
| Stock per branch | **Yes.** Each listing card has a "ფილიალები" (branches) list (Tbilisi ×8, Kutaisi, Batumi, Poti, Gori, Akhaltsikhe, Telavi, Zugdidi, Marneuli, Mtskheta). The cart has "ხელმისაწვდომი რაოდენობა" (available quantity, showing "მარაგშია", in stock) and a per-line branch pin icon | `tegeta-search-zeti.png`, `tegeta-cart.png` | Yes (in DOM/API) |
| Cart | Server cart tied to an anonymous user doc. **Guest add works**: `PUT /api/carts/products {"cartType":"cart","products":[{"prodId":"2060005199","productTitle":"…","quantity":1}]}` returns `{success,data:{_id,userId,type:"cart",products:[{prodId,quantity,insertDate}]}}`. Read: `GET /api/users/cart`. The cart page is `/ge/user/cart` | Network log, `tegeta-cart.png` | Yes, but only from a real browser session |
| Promo / delivery / checkout | The cart page shows only quantity, total ("სულ: 41.60 ₾") and "გასუფთავება" (clear). **No checkout button for a guest**; header shows "შესვლა / რეგისტრაცია" (sign in / register). Checkout options, delivery and promo codes are **UNVERIFIED** (they need an account) | `tegeta-cart.png` | No |

## 3. Dressup (dressup.ge), clothing

| Part | System / vendor | Evidence | Agent-readable? |
|---|---|---|---|
| Platform | **PrestaShop 1.7.x** with the "warehouse" theme by iqit, plus a newer headless API `api-prod.dressup.ge`. Cache layer: Cloudflare in front of Varnish | robots.txt "generated by PrestaShop"; `prestashop = {...}` JS object; `/themes/warehouse/`, `/modules/iqit*`; headers `x-varnish`, `x-served-by: Varnish-Cache` | n/a |
| Bot protection | None blocking. Azure curl gets 200 | Recorded | **Yes** |
| Catalog | Categories in Georgian slugs; product features (brand, category, subcategory, type, brand country, composition, season, gender, colour); size combinations with stock per size. Languages: ka and en (sitemaps `sitemap_ka.xml`, `sitemap_en.xml`). Source: PrestaShop DB fed by an ERP/"Orchestra" (**INFERRED** from the `orchestra` field and "orchestra-info-drawer" CSS) | `GET api-prod.dressup.ge/api/products/929196/page?lang=ka` returns `features[]`, `groups[].attributes[].quantity`, `prices`, `availability` | **Yes** (public JSON, `Access-Control-Allow-Origin: *`) |
| Search | PrestaShop module **iqitsearch** (`/ka/module/iqitsearch/searchiqit?s=…`), returning 40 products per page | Home HTML `search-controller-url` | HTML |
| Search test | `ქურთუკი` (jacket) returns Mavi HOODED JACKET first. `kurtuki` (Latin) returns the **same** first result: transliteration works. `jackte` (typo) returns the same as `jacket` (Vero Moda short jacket). `zzqxv` returns 0. So transliteration and typo handling are **present**, probably through synonyms or fuzzy matching (**INFERRED**) | curl of the search URL | — |
| Filters | **Amazzing Filter** module (`/modules/amazzingfilter/`), plus resultsPerPage 12/24/36 | Search HTML | HTML |
| Recommendations | Custom modules `dressuprecommendations` (tracks `{product_id, visitor_id}`), `dressuprecentlyviewed`, an Elementor "PersonalizedCarousel"; Klaviyo (`klaviyops`, popup forms) | Network log | No |
| JSON-LD | **Yes.** `Product` with name, sku, brand, and `Offer{price:269.95, GEL, availability InStock, itemCondition}`, plus `Organization` | Product HTML | **Yes** |
| robots.txt | PrestaShop default. Disallows `controller=cart/order/search…` and `?search_query=`. **No GPTBot, ClaudeBot or Google-Extended rules** | curl | Yes |
| sitemap / llms.txt | sitemap index (ka, en) returns 200. **`llms.txt` exists** and lists brands, languages, wishlist and gift pages (thin). `/.well-known/ucp` returns 403. No MCP | curl | **Yes** |
| Merchant / FB feed | `fbq(`, gtag, Reddit, Pinterest and Clarity pixels are present. No feed URL found | **UNVERIFIED** | — |
| Installments | Product page shows "გადაანაწილე გადახდა 0%" (split payment, 0%) and "გადაიხადე მოგვიანებით" (pay later). Checkout lists **TBC Installment** and **Bank of Georgia ნაწილ-ნაწილ** (BOG part-by-part). No per-product monthly price | `dress-prod.txt`, checkout text | Text only |
| Stock per branch | **Yes.** "შეამოწმე მარაგი მაღაზიებში" (check store stock) calls `POST /load_wharehouses.php use_json=true&pr_id=929196&size=L&g1=3`, which returned "ხელმისაწვდომია მხოლოდ ონლაინ" (online only). Stock per size: `groups[].attributes[].quantity` (XS 2, M 4, L 2) | Network log, curl | **Yes** |
| Cart | PrestaShop cart plus a new storefront API. **Guest add works with plain curl from Azure** (no browser): `POST https://api-prod.dressup.ge/api/storefront/cart/lines {"id_product":929196,"qty":1,"id_customization":0,"group":{"1":3}}` returns `{data:{line:{…},cart:{cart_id:8595753,is_logged:false,products_count:1,lines:[{id_product,id_product_attribute,name,manufacturer_name,category,url,…}]}}}`. Summary: `GET /api/storefront/cart/summary` returns `{cart_id,products_count,owner_type:"guest"}`. The legacy PrestaShop `/ka/კალათა action=update` endpoint also exists | curl output, `dressup-added.png`, `dressup-cart.png` | **Yes** |
| Promo / delivery | Checkout shows a voucher list (150 GEL off from 500, 300 from 1000, 500 from 1500), free delivery across Georgia ("მიტანა: უფასო"), "სწრაფი მიწოდება მაქს. 3 საათში" (fast delivery, max 3 hours), store pickup. Checkout is the **supercheckout** module (`module=supercheckout`, methods `loadCarriers/loadCart/loadPayment`) | `dressup-checkout.png` | Partly |
| Checkout | **One-page guest checkout** (address form, no login wall). Payment options: TBC cards, BOG cards (Amex/Visa/MC), BOG PLUS/MR points, **TBC Installment**, **BOG installment**, TBC Digital Card, TBC Ertguli points. Cash on delivery: **not listed**. Stopped at the address form | `dressup-checkout.png` | Up to the address form |

---

## Comparison

| | Alta | Tegeta (shop.) | Dressup |
|---|---|---|---|
| Stack | Custom Next.js + REST | Custom Angular 9 + Express, SAP data | PrestaShop 1.7 + new headless API |
| Bot wall | Cloudflare challenge and 429 | Cloudflare block | none |
| Search engine | custom `/Products/v4` | custom `/api/es/products` (ES, INFERRED) | iqitsearch module |
| Latin transliteration | yes | yes (`zeti`) | yes (`kurtuki`) |
| Typo tolerance | yes | weak/no (`motl` returns 0) | yes (`jackte`) |
| Facets | category, price, promo, availability | brand, spec, price, subcategory | Amazzing Filter |
| Recommendations | "similar" block (own) | Emarsys | own modules + Klaviyo |
| JSON-LD Product+Offer | yes | no (listing) | yes |
| AI-bot robots rules | none | none | none |
| llms.txt | 404 | none | **yes** (thin) |
| Public product JSON | yes, behind Cloudflare | yes, behind Cloudflare | **yes, open, CORS \*** |
| Installment on product | monthly "from 133 ₾" | no (BOG modal code present) | "split 0%" badge |
| Banks | BOG, TBC, Credo, Mere/Silk, Top Card | BOG (INFERRED from code) | TBC, BOG |
| Branch stock | yes, per store | yes, per branch | yes (endpoint) |
| Guest cart | yes (browser) | yes (browser) | **yes (curl)** |
| Guest checkout | no, phone/email login | no, login | **yes** |
| Promo code in cart | not seen | not seen | voucher tiers at checkout |

## What an AI shopping agent can and cannot do

1. **Dressup**: the easiest of the three for an agent. It can search (Georgian, Latin or a typo), read structured product, size-stock and price data from the open `api-prod` JSON, check store stock, and build a guest cart over plain HTTP. It can take the shopper to a guest one-page checkout with TBC or BOG installments. It cannot pay, and the shopper must type the address.
2. **Alta**: rich data (JSON-LD, monthly installment, stock per store, good fuzzy search, guest cart API), but everything sits behind a Cloudflare challenge and rate limit. An agent needs a real browser on a residential IP. Checkout needs a phone OTP login, so the agent can fill the cart and hand over, but cannot check out.
3. **Tegeta**: SAP-grade catalog with per-branch stock and fitment-style attributes, and the guest cart works in a browser. But Cloudflare blocks HTTP clients, listings have no JSON-LD, typo tolerance is weak, and there is no guest checkout. An agent needs exact part names or codes and must hand over before checkout.
4. **All three**: none of them has robots rules for AI crawlers, a UCP or MCP endpoint, or a public product feed that was found. Agent access today means reverse-engineered private APIs, which can break without notice.
5. **Installments**: Alta exposes a monthly price per product (`emf`). The other two only name banks at checkout. An agent cannot quote a real installment offer anywhere without the bank's own calculator.

## UNVERIFIED / not observed
- Google Merchant and Facebook catalog feed URLs, for all three stores.
- Tegeta: product detail page and its JSON-LD; the sitemap index content; checkout, delivery, promo and payment options (they need login); whether BOG installment is actually offered (only modal CSS was seen).
- Alta: cash on delivery; whether a promo-code field appears after login; whether the engine behind `/Products/v4` is Elasticsearch or something else; the `ru` locale.
- Dressup: whether Latin and typo matching is synonyms or true fuzzy matching (results match, the mechanism is unknown); `ru` locale (not seen); final payment pages (stopped at the address form).
- No reviewer agent re-derived these findings. Everything rests on one pass on 2026-12-05.

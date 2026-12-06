#!/usr/bin/env python3
"""iStore (istore.com.ge, CS-Cart) phone scraper. Public pages only, 1 req/s, stops on 429/403.
Usage: python3 scrape.py   (writes phones.jsonl + raw/ next to this file)"""
import re, json, html, time, sys, pathlib, datetime, urllib.request, urllib.error
BASE = "https://istore.com.ge"
CAT = BASE + "/iphone-satesto/smartphones/?items_per_page=96"   # CS-Cart dispatch=categories.view&category_id=1
OUT = pathlib.Path(__file__).resolve().parent; RAW = OUT / "raw"; RAW.mkdir(exist_ok=True)
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
_last = [0.0]
def get(url):
    wait = 1.05 - (time.time() - _last[0])
    if wait > 0: time.sleep(wait)
    _last[0] = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=40) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        if e.code in (403, 429): sys.exit(f"blocked {e.code} on {url}; stopping")
        raise
def num(s):
    s = re.sub(r"[^\d.]", "", s or ""); return float(s) if s else None
def clean(s): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()

cat = get(CAT); (RAW / "category_smartphones.html").write_text(cat)
cards = re.findall(r'name="product_data\[(\d+)\]\[product_id\]".*?class="product_icon_lnk" href="([^"]+)"', cat, re.S)
seen, rows = set(), []
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
for pid, url in cards:
    if pid in seen: continue
    seen.add(pid)
    h = get(url); (RAW / f"product_{pid}.html").write_text(h)
    ka = get(url + ("&" if "?" in url else "?") + "sl=ka"); (RAW / f"product_{pid}_ka.html").write_text(ka)
    ld = {}
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', h, re.S):
        try:
            j = json.loads(m.group(1))
            if "Product" in str(j.get("@type")): ld = j
        except Exception: pass
    feats = {clean(a): clean(b) for a, b in re.findall(
        r'ty-product-feature__label"><span>(.*?)</span>.*?ty-product-feature__value">(.*?)</div>', h, re.S)}
    title_en = ld.get("name") or clean(re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S).group(1))
    mk = re.search(r'<h1[^>]*>(.*?)</h1>', ka, re.S); title_ka = clean(mk.group(1)) if mk else None
    price = num((re.search(rf'id="sec_discounted_price_{pid}"[^>]*>(.*?)</span>', h, re.S) or [None, ""])[1])
    offer = (ld.get("offers") or [{}])[0]
    if price is None: price = offer.get("price")
    old = re.search(rf'id="sec_list_price_{pid}"[^>]*>(.*?)</span>', h, re.S); old = num(old.group(1)) if old else None
    instock = True if f'id="in_stock_info_{pid}"' in h else (False if "ty-qty-out-of-stock" in h else
              ({"InStock": True, "OutOfStock": False}.get(offer.get("availability"))))
    cap = feats.get("Capacity", "") or ""
    st = re.search(r"(\d+)\s*(TB|GB)", cap or title_en, re.I)
    storage = (int(st.group(1)) * (1024 if st.group(2).upper() == "TB" else 1)) if st else None
    ram = re.search(r"(\d+)\s*GB", feats.get("Memory", "")); 
    model = re.sub(r"\s*\d+\s*(GB|TB).*$", "", title_en, flags=re.I).replace("Apple ", "").strip()
    specs = {k: v for k, v in feats.items() if k not in ("Brands", "Capacity", "Color", "Memory")}
    scr = re.search(r"([\d.]+)\s*inch", feats.get("Display", ""))
    if scr: specs["screen_in"] = float(scr.group(1))
    if feats.get("Processor"): specs["chipset"] = feats["Processor"]
    mm = re.search(r"Model\s+(A\d{4})", title_en); 
    if mm: specs["model_number"] = mm.group(1)
    if ld.get("sku"): specs["sku"] = ld["sku"]
    if ld.get("description"): specs["description_raw"] = ld["description"].strip()[:3000]
    if "TBC Bank, Credo Bank installment" in h or "installment" in h:
        specs["payment_options_note"] = "Page lists 'Bank of Georgia, TBC Bank, Credo Bank installment' (no months/monthly amount shown)"
    color = feats.get("Color") or None
    if not color:
        mc = re.search(r"\d+\s*(?:GB|TB)\s*[-,]?\s*(.*?)\s*(?:,|\bModel\b|\bA\d{4}\b|\[|$)", title_en, re.I)
        color = (mc.group(1).strip(" ,-") or None) if mc else None
    if "demo" in title_en.lower(): specs["condition_note"] = "Store Demo (per title)"
    img = re.search(r'<meta property="og:image" content="([^"]+)"', h)
    rows.append({"shop": "istore", "source_platform": "CS-Cart (UniTheme2 / ab__ addons)", "source_id": pid,
        "url": url, "title": title_ka or title_en, "title_en": title_en, "brand": feats.get("Brands") or (ld.get("brand") or {}).get("name") or "Apple",
        "model": model, "storage_gb": storage, "ram_gb": int(ram.group(1)) if ram else None,
        "color": color, "price_gel": price, "old_price_gel": old if old and old != price else None,
        "in_stock": instock, "stock_branches": None, "installment": None, "specs": specs,
        "image_url": img.group(1) if img else None, "scraped_at": now})
    print(pid, title_en, price, file=sys.stderr)
(OUT / "phones.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
print(len(rows), "products")

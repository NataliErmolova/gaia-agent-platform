#!/usr/bin/env python3
"""Zoommer.ge phone catalog scraper (public JSON the site's own frontend calls via /api/proxy).

Usage: python3 scrape.py [outdir] [--n 100]
Must run from an IP Cloudflare lets through (worked from the Mac / Georgian IP; the Azure devbox
gets a CF challenge). 1 request/second, stops on 403/429.
"""
import json, math, os, re, sys, time, urllib.request, urllib.error, datetime, urllib.robotparser

BASE = "https://zoommer.ge"
API = BASE + "/api/proxy/v1"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
CATEGORY = 855  # მობილური ტელეფონები / Mobile Phones
OUT = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else "."
N = int(sys.argv[sys.argv.index("--n") + 1]) if "--n" in sys.argv else 100
RAW = os.path.join(OUT, "raw"); os.makedirs(RAW, exist_ok=True)
_last = [0.0]

def get(url, raw_name=None):
    wait = 1.05 - (time.time() - _last[0])
    if wait > 0: time.sleep(wait)
    _last[0] = time.time()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json, text/plain, */*",
                                               "Accept-Language": "en", "Referer": BASE + "/"})
    for attempt in range(3):
        try:
            body = urllib.request.urlopen(req, timeout=45).read(); break
        except urllib.error.HTTPError as e:
            if e.code in (403, 429, 503): sys.exit(f"STOP: HTTP {e.code} on {url} (blocked / rate limited)")
            raise
        except (TimeoutError, urllib.error.URLError):
            if attempt == 2: raise
            time.sleep(10)
    if raw_name:
        open(os.path.join(RAW, raw_name), "wb").write(body)
    return body

def robots_ok(paths):
    txt = get(BASE + "/robots.txt", "robots.txt").decode()
    if "<html" in txt.lower(): sys.exit("STOP: robots.txt returned HTML (Cloudflare challenge)")
    rp = urllib.robotparser.RobotFileParser(); rp.parse(txt.splitlines())
    for p in paths:
        if not rp.can_fetch(UA, BASE + p): sys.exit(f"STOP: robots.txt disallows {p}")

def num(s):
    m = re.search(r"(\d+(?:[.,]\d+)?)", s or ""); return float(m.group(1).replace(",", ".")) if m else None

def gb(s):
    if not s: return None
    m = re.search(r"(\d+(?:\.\d+)?)\s*(TB|GB|MB)", s, re.I)
    if not m: return None
    v = float(m.group(1)) * {"tb": 1024, "gb": 1, "mb": 1 / 1024}[m.group(2).lower()]
    return int(v) if v >= 1 else None

def main():
    robots_ok(["/api/proxy/v1/Products/v3", "/api/proxy/v1/Products/specificationDetailsV2", "/mobiluri-telefonebi-c855"])
    # 1) list every product in the category (28 per page, as the site does)
    items, page = [], 1
    while True:
        d = json.loads(get(f"{API}/Products/v3?CategoryId={CATEGORY}&Page={page}&Limit=28", f"list-p{page}.json"))
        items += d["products"]
        if page * 28 >= d["productsCount"] or not d["products"]: break
        page += 1
    print(f"listed {len(items)} of category {CATEGORY}", file=sys.stderr)
    # 2) choose N: in-stock first, round-robin across brands, spread over price range
    # list API reports isInStock=false for everything; real stock comes from the product page below.
    # Smartphones only: drop feature phones (Nokia 1xx/2xx, HMD 1xx, etc.).
    pool = [p for p in items if not re.search(r"\b(Nokia|HMD)\s+\d{3}\b", p["name"], re.I)]
    by = {}
    for p in sorted(pool, key=lambda p: p["price"]): by.setdefault(p.get("categoryName") or "?", []).append(p)
    for k, v in by.items():  # interleave cheap/expensive inside each brand
        v[:] = [v[i // 2] if i % 2 == 0 else v[-1 - i // 2] for i in range(len(v))]
    order = sorted(by, key=lambda k: -len(by[k]))
    chosen, seen = [], set()
    while any(by.values()):
        for k in order:
            if by[k]:
                p = by[k].pop(0)
                if p["id"] not in seen: seen.add(p["id"]); chosen.append(p)
    # 3) specs per product
    out = open(os.path.join(OUT, "phones.jsonl"), "w")
    kept = 0
    for p in chosen:
        if kept >= N: break
        h = get(f"{BASE}/{p['route']}").decode()
        nd = json.loads(re.search(r'__NEXT_DATA__[^>]*>(.*?)</script>', h, re.S).group(1))["props"]["pageProps"]["initialProductData"]
        open(os.path.join(RAW, f"page-{p['id']}.json"), "w").write(json.dumps(nd, ensure_ascii=False))
        prod = nd.get("product") or {}
        if not prod.get("isInStock"): continue  # keep the demo catalog to buyable phones
        branches = [b["branchName"] for b in nd.get("availabilityInStores") or [] if b.get("inStock")]
        sd = json.loads(get(f"{API}/Products/specificationDetailsV2?productId={p['id']}", f"spec-{p['id']}.json"))
        flat = {}
        for g in sd.get("specificationGroups") or []:
            for s in g.get("specifications") or []:
                flat[s["name"].strip()] = s["meaning"]
        f = lambda *ks: next((flat[k] for k in flat for q in ks if k.lower() == q.lower()), None)
        specs = {
            "screen_in": num(f("Screen size")), "chipset": f("Chipset"),
            "camera_mp": num(f("Main camera", "Camera", "Rear camera", "Back camera")),
            "battery_mah": num(f("Battery capacity", "Battery")),
            "front_camera_mp": num(f("Front camera", "Selfie camera")),
            "5g": (f("5G") or "").lower().startswith("yes") if f("5G") is not None else None,
            "sim": f("SIM card"), "os": f("System Version", "System"), "nfc": f("NFC"),
            "refresh_rate_hz": num(f("Refresh rate")), "weight_g": num(f("Weight")),
            "release": f("Release date"), "raw": flat,
        }
        if not re.search(r"android|ios", f("System") or "", re.I): continue  # not a smartphone
        kept += 1
        name = p["name"]
        brand = f("Brand") or p.get("categoryName")
        model = re.split(r"\s*[|(]|\s+(?:\d+/)?\d+\s*(?:GB|TB)\b", name)[0]
        model = re.sub(r"^" + re.escape(brand or "") + r"\s+", "", model, flags=re.I).strip()
        price = float(p["price"]); old = p.get("previousPrice")
        rec = {
            "shop": "zoommer", "source_platform": "Next.js frontend + .NET API (/api/proxy/v1)",
            "source_id": str(p["id"]), "url": f"{BASE}/{prod.get('routeGe') or p['route']}", "title": name, "title_en": name,
            "brand": brand, "model": model,
            "storage_gb": gb(f("Internal memory", "Internal storage", "Storage")) or gb((re.search(r"(\d+\s*(?:GB|TB))\s*(?:[A-Za-z ]*)$", name.split("|")[-1]) or [None])[0] if "|" in name else None),
            "ram_gb": gb(f("RAM", "Operative memory", "Operating memory")),
            "color": f("Color", "Colour"),
            "price_gel": price, "old_price_gel": float(old) if old else None,
            "in_stock": True, "stock_branches": branches or None,
            # Every product card shows "თვეში: X ₾-დან" (monthly from X GEL); X = floor(price/36), lender not named.
            "installment": {"provider": None, "months": 36, "monthly_gel": math.floor(price / 36),
                            "note": "card text 'თვეში: X ₾-დან' (from X GEL/month); months inferred from price/X"},
            "specs": specs, "image_url": prod.get("imageUrl") or p.get("imageUrl"),
            "scraped_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        }
        out.write(json.dumps(rec, ensure_ascii=False) + "\n")
    out.close()
    print(f"wrote {kept} records", file=sys.stderr)

if __name__ == "__main__":
    main()

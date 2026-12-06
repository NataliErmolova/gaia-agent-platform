#!/usr/bin/env python3
"""AppleCity (applecity.ge -> 301 -> icity.ge) phone scraper.

Uses the public WooCommerce Store API the site's own front end exposes:
  /wp-json/wc/store/v1/products?category=<id>&per_page=100          (parent products)
  /wp-json/wc/store/v1/products?type=variation&parent[]=<id>&per_page=100  (variants, own id/sku/price)
Cloudflare challenges non-Georgian IPs, so by default every GET is run on the Mac
(`ssh mac curl ...`). Set APPLECITY_VIA=local to fetch directly.
Rate limit: >=1.1 s between requests; stops on 403/429/challenge.

Usage: python3 scrape.py [--max 100]
"""
import argparse, html, json, os, re, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://icity.ge/wp-json/wc/store/v1"
HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"
# smartphone categories: iPhone, iPhone outlet, Honor, Honor outlet
PHONE_CATS = {71: "Apple", 831: "Apple", 650: "Honor", 925: "Honor"}
NON_PHONE = re.compile(r"buds|earbuds|watch|band|power ?bank|case|charger", re.I)
INSTALLMENT_MONTHS = 48  # page shows "თვეში X₾-დან" = price/48 (verified 2189 -> 45.60)

_last = [0.0]


def get(url, rawname):
    wait = 1.1 - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    cmd = ["curl", "-s", "-A", UA, "-w", "\n%{http_code}", url]
    if os.environ.get("APPLECITY_VIA", "mac") == "mac":
        cmd = ["ssh", "mac", " ".join("'" + c.replace("'", "'\\''") + "'" for c in cmd)]
    out = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout
    body, code = out.rsplit("\n", 1)
    if code != "200" or "cf-mitigated" in body[:2000] or body.lstrip().startswith("<"):
        sys.exit(f"STOP: HTTP {code} for {url} (blocked/challenged?)")
    (RAW / rawname).write_text(body)
    return json.loads(body)


def text(h):
    h = re.sub(r"<(br|/p|/li|/div|/h\d|/tr|/strong|/b)[^>]*>", "\n", h or "", flags=re.I)
    return html.unescape(re.sub(r"<[^>]+>", "", h))


def parse_specs(desc):
    """'key: value' lines after 'მახასიათებლები' in the description."""
    t = text(desc)
    i = t.find("მახასიათებლები")
    t = t[i:] if i >= 0 else t
    specs, key = {}, None
    for line in (l.strip() for l in t.splitlines()):
        if not line:
            continue
        m = re.match(r"^([^:]{1,40}):\s*(.*)$", line)
        if m:
            key = m.group(1).strip()
            if m.group(2).strip():
                specs[key] = m.group(2).strip(); key = None
        elif key:
            specs[key] = line; key = None
    return specs


def num(pat, s, f=float):
    m = re.search(pat, s or "", re.I)
    return f(m.group(1).replace(",", ".")) if m else None


def normalize(specs):
    out = {}
    for k, v in specs.items():
        kl = k.lower()
        if "ეკრანი" == k or kl.startswith("ეკრან") and "ფუნქც" not in kl:
            out.setdefault("screen_in", num(r"(\d+(?:[.,]\d+)?)\s*(?:-?\s*inch|\"|”|ინ|დიუმ)", v))
        if k in ("ჩიპი", "პროცესორი", "ჩიპსეტი") and "chipset" not in out:
            out["chipset"] = v
        if "ბატარ" in kl:
            mah = num(r"(\d{4,5})\s*mAh", v, int)
            if mah: out["battery_mah"] = mah
        if "კამერა" in kl and "წინა" not in kl and "camera_mp" not in out:
            out["camera_mp"] = num(r"(\d+)\s*MP", v, int)
        if "წონა" in kl:
            out["weight_g"] = num(r"(\d+(?:[.,]\d+)?)\s*g", v)
        if "კავშირ" in kl or "ქსელ" in kl:
            if re.search(r"5G", v): out["5g"] = True
    return {k: v for k, v in out.items() if v is not None}


def gb(s):
    m = re.search(r"(\d+)\s*(TB|GB)", s or "", re.I)
    return None if not m else int(m.group(1)) * (1024 if m.group(2).upper() == "TB" else 1)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--max", type=int, default=100)
    a = ap.parse_args()
    RAW.mkdir(exist_ok=True)
    parents = {}
    for cid, brand in PHONE_CATS.items():
        for p in get(f"{BASE}/products?category={cid}&per_page=100", f"cat-{cid}.json"):
            cats = {c["slug"] for c in p["categories"]}
            if NON_PHONE.search(p["name"]) or cats & {"headphones", "audio-accessories", "samsung-headphone"}:
                continue
            p["_brand"], p["_outlet"] = brand, cid in (831, 925)
            parents[p["id"]] = p
    per_parent = {}
    for pid, p in parents.items():
        vs = get(f"{BASE}/products?type=variation&parent%5B%5D={pid}&per_page=100", f"var-{pid}.json")
        per_parent[pid] = [v for v in vs if int(v["prices"]["price"] or 0) > 0]
    # round-robin across models so the sample covers every model before repeating
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    recs, seen, queues = [], set(), [list(v) for v in per_parent.values() if v]
    keys = [k for k, v in per_parent.items() if v]
    spec_cache = {k: parse_specs(parents[k]["description"]) for k in keys}
    while queues and len(recs) < a.max:
        for k, q in list(zip(keys, queues)):
            if not q or len(recs) >= a.max: continue
            v = q.pop(0); p = parents[k]
            if v["id"] in seen: continue
            seen.add(v["id"])
            attrs = dict(re.findall(r"([^:,]+):\s*([^,]+)", v["variation"]))
            attrs = {x.strip(): y.strip() for x, y in attrs.items()}
            color = attrs.get("ფერი")
            mem = re.match(r"(\d+)\s*GB\s*/\s*(\d+)\s*(GB|TB)", attrs.get("მეხსიერება", ""), re.I)
            storage = gb(attrs.get("მოცულობა") or (mem.group(2) + mem.group(3) if mem else v["name"]))
            ram = gb(attrs.get("ოპერატიული მეხსიერება") or attrs.get("RAM") or "")
            m = re.search(r"(\d+)\s*GB\s*\+\s*(\d+)\s*(GB|TB)", v["variation"] + " " + v["name"], re.I)
            if m and not ram: ram = int(m.group(1))
            if mem and not ram: ram = int(mem.group(1))
            pr = v["prices"]; price = int(pr["price"]); reg = int(pr["regular_price"] or 0)
            raw_specs = spec_cache[k]
            specs = {**normalize(raw_specs), "raw": raw_specs, "variant_attributes": attrs}
            if "სიმ ბარათის ტიპი" in attrs: specs["sim"] = attrs["სიმ ბარათის ტიპი"]
            if p["_outlet"]: specs["condition"] = "outlet"
            model = re.sub(r"\s+", " ", p["name"].replace("\xa0", " "))
            model = re.sub(r"\s*(Dual Sim|\d+\s*GB.*)$", "", model, flags=re.I).strip()
            if p["_brand"] == "Honor" and not model.lower().startswith("honor"): model = "Honor " + model
            recs.append({
                "shop": "applecity", "source_platform": "WordPress + WooCommerce (Woodmart theme, Elementor, WP Rocket) behind Cloudflare",
                "source_id": str(v["id"]), "url": html.unescape(v["permalink"]),
                "title": f'{v["name"]} ({v["variation"]})' if v["variation"] else v["name"], "title_en": None,
                "brand": p["_brand"], "model": model, "storage_gb": storage, "ram_gb": ram, "color": color,
                "price_gel": price, "old_price_gel": reg if reg > price else None,
                "in_stock": bool(v["is_in_stock"]), "stock_branches": None,
                "installment": {"provider": "BOG installments (site plugin)", "months": INSTALLMENT_MONTHS,
                                "monthly_gel": round(price / INSTALLMENT_MONTHS, 2), "note": "site shows 'თვეში X₾-დან' (from X GEL/month) = price/48"},
                "specs": {**specs, "sku": v["sku"] or None, "stock_text": text(v["stock_availability"]["text"]).strip() or None},
                "image_url": (v["images"] or p["images"] or [{}])[0].get("src"), "scraped_at": now,
            })
        queues = [q for q in queues]
        if not any(queues): break
    with open(HERE / "phones.jsonl", "w") as f:
        for r in recs: f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"parents={len(parents)} priced_variants={sum(map(len, per_parent.values()))} written={len(recs)}")


if __name__ == "__main__":
    main()

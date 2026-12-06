#!/usr/bin/env python3
"""Turn raw Alta product JSON (raw/product/*.json, from scrape.js) into phones.jsonl per catalog/SCHEMA.md.
Usage: python3 -I normalize.py <alta dir>   (reads <dir>/raw/product, writes <dir>/phones.jsonl)"""
import json, re, sys, glob, os
D = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
YES = {"დიახ": True, "არა": False}
# Georgian spec name -> normalized key
KEYS = {
    "გამოშვების წელი": "release_year", "მოდელი/PN": "model_pn", "სერია": "series", "ტიპი": "type",
    "SIM ტიპი": "sim", "5G": "5g", "eSIM": "esim", "დიაგონალი": "screen_in", "გარჩევადობა": "screen_resolution",
    "ეკრანის ტიპი": "screen_type", "სიკაშკაშე": "screen_brightness", "განახლების სიხშირე": "refresh_rate",
    "პროცესორის/ჩიპსეტის ტიპი": "chipset", "RAM მოცულობა": "ram", "შიდა მეხსიერება": "storage",
    "მეხსიერების ბარათის მხარდაჭერა": "memory_card", "ძირითადი კამერის რაოდენობა": "rear_camera_count",
    "მთავარი კამერა MP": "camera_mp", "მე-2 კამერა MP": "camera2_mp", "მე-3 კამერა MP": "camera3_mp",
    "მე-4 კამერა MP": "camera4_mp", "ვიდეო გარჩევადობა": "video", "სელფის ძირითადი კამერა, MP": "front_camera_mp",
    "3.5 mm Audio Jack": "audio_jack_3_5mm", "თითის ანაბეჭდი": "fingerprint", "წყალგამძლეობის სტანდარტი": "ip_rating",
    "სწრაფი დამუხტვა": "fast_charging", "ოპერაციული სისტემის ვერსია": "os_version", "ოპერაციული სისტემა": "os",
    "Bluetooth": "bluetooth", "NFC": "nfc", "Wi-Fi": "wifi", "ფერი": "color",
    "ზომები (სიმაღლე x სიგანე x სიღრმე)": "dimensions", "წონა": "weight", "ელემენტის მოცულობა": "battery",
    "ბატარეის მოცულობა": "battery", "უსადენო დამუხტვა": "wireless_charging", "დამუხტვის სიმძლავრე": "charging_power",
}
def num(s, pat=r"(\d+(?:[.,]\d+)?)"):
    m = re.search(pat, s or "")
    return float(m.group(1).replace(",", ".")) if m else None
def gb(s):
    if not s: return None
    v = num(s);
    if v is None: return None
    return int(v * 1024) if re.search(r"TB", s, re.I) else int(v)
out, skipped = [], []
for f in sorted(glob.glob(os.path.join(D, "raw/product/*.json"))):
    raw = json.load(open(f)); pd = raw["next"]["initialProductData"]; p = pd["product"]
    specs, rawspecs = {}, {}
    for g in p.get("specificationGroup") or []:
        for s in g["specifications"]:
            n, v = s["specificationName"], (s["specificationMeaning"] or "").strip()
            rawspecs[f'{g["groupName"]} / {n}'] = v
            k = KEYS.get(n)
            if k: specs[k] = v
    typ = specs.get("type", "")
    # keep smartphones/foldables; some listings lack the type spec, so fall back to "has a chipset"
    if "ღილაკ" in typ or ("სმარტფონ" not in typ and not specs.get("chipset")) or not p.get("price"):
        skipped.append((p["id"], p["name"], typ)); continue
    norm = {}
    for k, v in specs.items():
        if v in YES: norm[k] = YES[v]
        elif k in ("camera_mp", "camera2_mp", "camera3_mp", "camera4_mp", "front_camera_mp") and num(v) is not None: norm[k] = num(v)
        elif k == "battery" and num(v) is not None: norm["battery_mah"] = int(num(v))
        elif k == "weight" and num(v) is not None: norm["weight_g"] = num(v)
        elif k == "screen_in" and num(v) is not None and "გაშლილი" not in v: norm[k] = num(v)
        elif k in ("ram", "storage", "color", "type"): continue
        else: norm[k] = v
    if "screen_in" in specs and "screen_in" not in norm: norm["screen_raw"] = specs["screen_in"]
    if "5g" in norm and isinstance(norm["5g"], bool): pass
    norm["warranty_days"] = p.get("warranty"); norm["barcode"] = p.get("barCode")
    norm["raw"] = rawspecs
    stores = pd.get("availabilityInStores") or []
    emf = p.get("estimatedInstallmentFee")
    url = p.get("shareRoute") or raw["url"]
    out.append({
        "shop": "alta", "source_platform": "Next.js custom (SSR __NEXT_DATA__, REST backend api.alta.ge)",
        "source_id": str(p["id"]), "url": url, "title": p["name"].strip(), "title_en": p["name"].strip(),
        "brand": p.get("brandName"), "model": specs.get("series") or p["name"],
        "storage_gb": gb(specs.get("storage")), "ram_gb": gb(specs.get("ram")), "color": specs.get("color"),
        "price_gel": p["price"], "old_price_gel": p.get("previousPrice"),
        "in_stock": (p.get("storageQuantity") or 0) > 0 and not p.get("disableBuyButton"),
        "stock_branches": [s["branchName"] for s in stores if s.get("inStock")] or ([] if stores else None),
        "installment": {"provider": "alta (estimatedInstallmentFee/emf, bank not named)", "months": None, "monthly_gel": emf} if emf else None,
        "specs": norm, "image_url": p.get("imageUrl"), "scraped_at": raw["fetched_at"],
    })
with open(os.path.join(D, "phones.jsonl"), "w") as fh:
    for r in out: fh.write(json.dumps(r, ensure_ascii=False) + "\n")
print("written", len(out), "skipped", skipped)

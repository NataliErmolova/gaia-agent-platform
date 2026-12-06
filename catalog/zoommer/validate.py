import json,sys,collections
rs=[json.loads(l) for l in open(sys.argv[1])]
req=["shop","source_platform","source_id","url","title","brand","model","price_gel","specs","scraped_at"]
ids=[r["source_id"] for r in rs]
print("count",len(rs),"dupes",len(ids)-len(set(ids)))
print("missing required",[ (r["source_id"],k) for r in rs for k in req if r.get(k) in (None,"")][:10])
for k in ["title_en","storage_gb","ram_gb","color","old_price_gel","in_stock","stock_branches","installment","image_url"]:
    print(f"{k:16}{100*sum(r.get(k) is not None for r in rs)/len(rs):5.0f}%")
for k in ["screen_in","chipset","camera_mp","front_camera_mp","battery_mah","5g","sim","os","nfc","refresh_rate_hz","weight_g","release"]:
    print(f"specs.{k:12}{100*sum(r['specs'].get(k) is not None for r in rs)/len(rs):5.0f}%")
print(collections.Counter(r["brand"] for r in rs))
p=sorted(r["price_gel"] for r in rs); print("price",p[0],p[len(p)//2],p[-1])
for r in rs[:12]: print(r["brand"],"|",r["model"],r["storage_gb"],r["ram_gb"],r["color"],r["price_gel"])

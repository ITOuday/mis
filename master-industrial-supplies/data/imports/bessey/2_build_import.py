import sys, json, csv, re, unicodedata
sys.path.insert(0, sys.argv[2])
from translations import NAMES, TYPES
models = json.load(open(sys.argv[1]))
EXCLUDE_DISPLAYS = {"ZW1", "ZW2", "KLI-D"}
def slugify(v):
    v = unicodedata.normalize("NFKD", v).encode("ascii", "ignore").decode().lower()
    return re.sub(r"-+$", "", re.sub(r"[^a-z0-9]+", "-", v).strip("-")[:80])
PLACEHOLDER_PRICE = "0.100"   # owner's marker: price to be set / verified
rows, products = [], []
for m in models:
    if set(m["rubriques"]) <= {"Supports de vente"} or m["ref"] in EXCLUDE_DISPLAYS:
        continue
    en, ar = NAMES[m["ref"]]
    rubs = set(m["rubriques"])
    cat = ("cutting-tools" if "Technique de coupe" in rubs
           else "tool-storage" if m["subcat"] == "Chariot de serrage" else "hand-tools")
    t = TYPES.get(m["subcat"] or "")
    specs = ([{"label_en": "Type", "label_ar": "النوع", "value_en": t[0], "value_ar": t[1]}] if t else []) + [
        {"label_en": "Manufacturer reference", "label_ar": "مرجع الشركة المصنعة", "value_en": m["ref"], "value_ar": m["ref"]}]
    skus = [a.strip().upper() for a in m["articles"]]
    default = m["ref"].upper() if m["ref"].upper() in skus else skus[0]
    slug = slugify("bessey-" + m["ref"])
    p = {"slug": slug, "brand": "bessey", "category": cat, "name_en": en, "name_ar": ar,
         "summary_en": "Official BESSEY product. Sizes, prices and availability to be confirmed — request a quote.",
         "summary_ar": "منتج BESSEY أصلي. المقاسات والأسعار والتوفر قيد التأكيد — اطلب عرض سعر.",
         "specs": specs, "image_file": m["file"], "source_url": m["url"],
         "variants": [{"sku": s, "price_lyd": PLACEHOLDER_PRICE, "unit": "piece", "min_order_qty": 1,
                       "stock": 0, "is_default": s == default} for s in skus]}
    products.append(p)
    for v in p["variants"]:
        rows.append({"product_slug": slug, "brand": "bessey", "category": cat, "name_en": en, "name_ar": ar,
                     "sku": v["sku"], "price_lyd": v["price_lyd"], "unit": v["unit"], "min_order_qty": 1,
                     "stock": 0, "is_default": "yes" if v["is_default"] else "", "image_file": m["file"],
                     "type_en": t[0] if t else "", "type_ar": t[1] if t else "", "source_url": m["url"] or ""})
slugs = [p["slug"] for p in products]
assert len(slugs) == len(set(slugs)), "duplicate slugs"
assert all(sum(v["is_default"] for v in p["variants"]) == 1 for p in products)
json.dump(products, open(sys.argv[3] + "/bessey-products.json", "w"), ensure_ascii=False, indent=1)
with open(sys.argv[3] + "/bessey-products.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
from collections import Counter
print("products", len(products), "variants", len(rows), Counter(p["category"] for p in products))
print("longest slug", max(map(len, slugs)), "max name", max(len(p["name_en"]) for p in products))

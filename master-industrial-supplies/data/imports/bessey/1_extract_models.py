import sys, json, re, collections, openpyxl
wb = openpyxl.load_workbook(sys.argv[1], data_only=True)
def table(name):
    ws = wb[name]; rows = list(ws.iter_rows(values_only=True)); hdr = rows[4]
    return [(i + 6, dict(zip(hdr, r))) for i, r in enumerate(rows[5:]) if any(c is not None for c in r)], ws
imgs, wsi = table("Images"); arts, wsa = table("Articles")
SKU = re.compile(r"^[A-Z0-9][A-Z0-9._/-]{0,63}$")
models = []
for rowno, i in imgs:
    rubs = [r.strip() for r in (i["Rubrique(s)"] or "").split(";")]
    link = wsi.cell(row=rowno, column=7).hyperlink
    articles = [a["Référence d’article"] for _, a in arts if a["Référence du fichier"] == i["Référence du fichier"]]
    models.append({
        "file": i["Fichier"], "ref": i["Référence du fichier"], "type": i["Type de référence"],
        "fr": i["Désignation BESSEY"], "rubriques": rubs, "subcat": i["Sous-catégorie de la fiche"],
        "url": link.target if link else None, "articles": articles})
bad = [(m["ref"], a) for m in models for a in m["articles"] if not SKU.match(str(a).strip().upper())]
print("models", len(models), "articles", sum(len(m["articles"]) for m in models), "bad skus", bad[:10], len(bad))
print("models without articles", [m["ref"] for m in models if not m["articles"]])
excl = [m for m in models if set(m["rubriques"]) <= {"Supports de vente", "Promotions", "Nouveautés"}]
print("only displays/promo/new:", [(m["ref"], m["rubriques"], m["fr"]) for m in excl])
dupsku = [k for k, n in collections.Counter(str(a).upper() for m in models for a in m["articles"]).items() if n > 1]
print("dup skus", dupsku)
json.dump(models, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)

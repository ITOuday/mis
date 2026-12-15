# BESSEY import (2026-12-15)

Source: `bessey-fr-catalogue-index.xlsx` (owner's Google Drive folder "Bessey"): 254 official
product images named after the model reference, 895 article references, French designations and
BESSEY categories. No prices, stock or per-size data.

Result on hosted (applied 2026-12-15 at the owner's request): **241 products, 870 references**
(variants). Excluded: 13 sales displays (Supports de vente, ZW1, ZW2, KLI-D).

Placeholders to replace once real data exists (owner's convention):

| Field | Placeholder | Meaning |
| --- | --- | --- |
| `price_lyd` | `0.100` | price to be set / verified; the storefront shows "Price on request" and nothing can be ordered |
| stock | `0` | stock to be set through the admin stock adjustment |
| names | drafts | English and Arabic translated from the French designations; review before launch |

Mapping: clamping tools and accessories → Tooling / Hand tools; cutting tools → Tooling / Cutting
tools; one model = one product (slug `bessey-<model ref>`), each article reference = one variant
(SKU = BESSEY reference). Specs: "Type" (BESSEY sub-category) and "Manufacturer reference".

Files:
- `bessey-products.csv` — one row per reference (the standard import layout for other brands).
- `bessey-products.json` — the same, grouped by product, as imported.
- `1_extract_models.py` (xlsx → models.json), `translations.py` (EN/AR names and types),
  `2_build_import.py` (models.json → CSV/JSON), `3_make_sql.py` (JSON → guarded SQL transaction).

Images: upload them from `/admin` → Catalog → "Upload photos by reference" (files are matched to
products by name, e.g. `TG-2K.jpg` → `bessey-tg-2k`).

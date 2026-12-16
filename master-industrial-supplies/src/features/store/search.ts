import type { Product } from "./catalog";
import { T } from "./translations";

// Storefront search: normalization, matching and ranking. Pure functions, shared by the search
// page, the shop filters and the header suggestions, so every place finds the same products.

const ARABIC_DIACRITICS = /[ً-ٰٟـ]/g; // harakat, superscript alef, tatweel
const ARABIC_DIGITS = /[٠-٩]/g;

/**
 * Folds text for matching: lowercase, no Latin accents, Arabic letter variants unified
 * (أ إ آ → ا, ة → ه, ى → ي, ؤ → و, ئ → ي), no Arabic diacritics, Arabic-Indic digits → 0-9,
 * and punctuation turned into spaces.
 */
export function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Search words: normalized, de-duplicated, at most 10. */
export function tokenize(query: string) {
  return [...new Set(normalize(query).split(" ").filter(Boolean))].slice(0, 10);
}

/** Everything a customer might type to find this product, normalized once. */
function haystack(p: Product) {
  const fields = [
    p.name.en,
    p.name.ar,
    p.sku,
    ...p.references.map((r) => r.sku),
    p.brand,
    p.brandSlug ?? "",
    p.brandParentSlug ?? "",
    T.en.catList[p.category] ?? "",
    T.ar.catList[p.category] ?? "",
    T.en.subcategories[p.category]?.[p.subcategory] ?? "",
    T.ar.subcategories[p.category]?.[p.subcategory] ?? "",
    ...p.specs.flatMap((s) => [s.value.en, s.value.ar]),
  ];
  const text = normalize(fields.join(" "));
  // "50ml" should find "50 ml" and "mis0002" should find "MIS-0002".
  return `${text} ${text.replace(/ /g, "")}`;
}

/** True when every search word appears somewhere in the product. */
export function matches(p: Product, tokens: string[]) {
  if (!tokens.length) return true;
  const text = haystack(p);
  return tokens.every((t) => text.includes(t));
}

/** Higher is more relevant: exact reference, then name starts with / contains the words. */
export function score(p: Product, query: string) {
  const q = normalize(query);
  const tokens = tokenize(query);
  if (!q) return 0;
  const names = [normalize(p.name.en), normalize(p.name.ar)];
  const compact = q.replace(/ /g, "");
  let s = 0;
  if (
    [p.sku, ...p.references.map((r) => r.sku)].some(
      (ref) => normalize(ref).replace(/ /g, "") === compact,
    )
  )
    s += 200;
  if (names.some((n) => n.startsWith(q))) s += 100;
  else if (names.some((n) => n.includes(q))) s += 60;
  for (const t of tokens) {
    if (names.some((n) => n.split(" ").some((w) => w.startsWith(t)))) s += 10;
    if (normalize(p.brand) === t) s += 8;
  }
  return s;
}

/** Products matching the query, most relevant first (stable for equal scores). */
export function searchProducts(items: Product[], query: string) {
  const tokens = tokenize(query);
  if (!tokens.length) return items;
  return items
    .filter((p) => matches(p, tokens))
    .map((p, i) => ({ p, i, s: score(p, query) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}

export type CategorySuggestion = {
  category: number;
  subcategory?: number;
  name: { en: string; ar: string };
};

/** Departments and subcategories whose English or Arabic name contains every search word. */
export function searchCategories(query: string, limit = 3) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const found: CategorySuggestion[] = [];
  const hit = (en: string, ar: string) => {
    const text = normalize(`${en} ${ar}`);
    return tokens.every((t) => text.includes(t));
  };
  T.en.catList.forEach((en, category) => {
    const ar = T.ar.catList[category] ?? en;
    if (hit(en, ar)) found.push({ category, name: { en, ar } });
    T.en.subcategories[category]?.forEach((subEn, subcategory) => {
      const subAr = T.ar.subcategories[category]?.[subcategory] ?? subEn;
      if (hit(subEn, subAr))
        found.push({ category, subcategory, name: { en: subEn, ar: subAr } });
    });
  });
  return found.slice(0, limit);
}

export const searchHref = (q: string) => `/search?q=${encodeURIComponent(q)}`;
export const categoryHref = (c: CategorySuggestion) =>
  c.subcategory === undefined
    ? `/shop?category=${c.category}`
    : `/shop?category=${c.category}&subcategory=${c.subcategory}`;

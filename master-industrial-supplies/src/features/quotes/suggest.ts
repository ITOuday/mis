import type { Product } from "@/features/store/catalog";
import { searchProducts } from "@/features/store/search";

// Product suggestions inside the quote "requirements" text. Pure helpers (no React).

/** Lines inserted from a suggestion look like "REF — Name × 2"; they are not searched again. */
const INSERTED_LINE = / × \d+\s*$/;

/** The text typed on the caret's line, if it is worth searching for (2+ characters). */
export function currentQuery(value: string, caret: number) {
  const start = value.lastIndexOf("\n", caret - 1) + 1;
  const end = value.indexOf("\n", caret);
  const line = value.slice(start, end === -1 ? value.length : end);
  const typed = value.slice(start, caret).trim();
  if (typed.length < 2 || INSERTED_LINE.test(line)) return null;
  return { start, end: end === -1 ? value.length : end, query: typed };
}

/** Matching products for a quote: out of stock first (what people mostly ask about). */
export function quoteSuggestions(
  products: Product[],
  query: string,
  limit = 6,
) {
  const found = searchProducts(products, query);
  const outOfStock = found.filter((p) => p.availability === "out_of_stock");
  const inStock = found.filter((p) => p.availability !== "out_of_stock");
  return [...outOfStock, ...inStock].slice(0, limit);
}

/** The line written for a chosen product. */
export function suggestionLine(product: Product, lang: "en" | "ar") {
  return `${product.sku} — ${product.name[lang]} × 1`;
}

/**
 * Replaces the caret's line with the chosen product and moves the caret to a fresh line, so the
 * customer can keep typing. Returns the new text and caret position.
 */
export function insertSuggestion(
  value: string,
  caret: number,
  line: string,
  maxLength = 6000,
) {
  const at = currentQuery(value, caret);
  const start = at?.start ?? value.lastIndexOf("\n", caret - 1) + 1;
  const end = at?.end ?? caret;
  const before = value.slice(0, start);
  const after = value.slice(end).replace(/^\n/, "");
  const next = `${before}${line}\n${after}`.slice(0, maxLength);
  return {
    value: next,
    caret: Math.min(next.length, before.length + line.length + 1),
  };
}

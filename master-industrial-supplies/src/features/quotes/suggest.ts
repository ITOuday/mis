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

/**
 * Removes what was typed on the caret's line to find a product (once it is in the quotation
 * cart), and the line itself if nothing else is left on it. Returns the new text and caret.
 */
export function removeTyped(value: string, caret: number) {
  const at = currentQuery(value, caret);
  if (!at) return { value, caret };
  const lineStart = at.start;
  const typedStart = value.lastIndexOf(at.query, caret);
  const from = typedStart >= lineStart ? typedStart : lineStart;
  let before = value.slice(0, from);
  let after = value.slice(caret);
  // The line is now empty: drop it (and one line break) so no blank line is left behind.
  if (
    !before.slice(lineStart).trim() &&
    !after
      .slice(0, after.indexOf("\n") === -1 ? after.length : after.indexOf("\n"))
      .trim()
  ) {
    before = value.slice(0, lineStart);
    const nl = after.indexOf("\n");
    after = nl === -1 ? "" : after.slice(nl + 1);
    if (!after && before.endsWith("\n")) before = before.slice(0, -1);
  }
  return { value: before + after, caret: before.length };
}

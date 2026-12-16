import { useSyncExternalStore } from "react";
import type { Product } from "@/features/store/catalog";

// The "quotation cart": products a customer wants a quote for, kept apart from the shopping cart
// and saved in the browser (localStorage) so it survives going from a product to the quote form.
// It holds a snapshot (reference and names), so the quote page shows it without loading the
// catalog. Nothing here is trusted by the server: submit_quote_request() re-validates the lines.

export type QuoteLine = {
  productId: string;
  sku: string;
  name: { en: string; ar: string };
  quantity: number;
};

export const QUOTE_LIST_KEY = "mis-quote-list";
export const MAX_QUOTE_LINES = 100;
export const MAX_QUOTE_QUANTITY = 100000;

export function parseQuoteList(value: string | null): QuoteLine[] {
  try {
    const data: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    const lines: QuoteLine[] = [];
    for (const raw of data) {
      const line = raw as Partial<QuoteLine> | null;
      if (
        !line ||
        typeof line.productId !== "string" ||
        typeof line.sku !== "string" ||
        !line.sku ||
        line.sku.length > 64 ||
        typeof line.name?.en !== "string" ||
        typeof line.name?.ar !== "string" ||
        !Number.isInteger(line.quantity) ||
        (line.quantity as number) < 1 ||
        seen.has(line.productId)
      )
        continue;
      seen.add(line.productId);
      lines.push({
        productId: line.productId,
        sku: line.sku,
        name: {
          en: line.name.en.slice(0, 200),
          ar: line.name.ar.slice(0, 200),
        },
        quantity: Math.min(MAX_QUOTE_QUANTITY, line.quantity as number),
      });
      if (lines.length >= MAX_QUOTE_LINES) break;
    }
    return lines;
  } catch {
    return [];
  }
}

const empty: QuoteLine[] = [];
let cache: QuoteLine[] | null = null;
const listeners = new Set<() => void>();

function read(): QuoteLine[] {
  if (cache) return cache;
  try {
    cache = parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY));
  } catch {
    cache = [];
  }
  return cache;
}

function write(lines: QuoteLine[]) {
  cache = lines;
  try {
    localStorage.setItem(QUOTE_LIST_KEY, JSON.stringify(lines));
  } catch {
    /* Storage is optional: keep the list in memory. */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the list.
  const onStorage = (e: StorageEvent) => {
    if (e.key === QUOTE_LIST_KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Adds a product (quantity 1, or its minimum order). Adding it again keeps one line. */
export function addToQuote(
  product: Pick<Product, "id" | "sku" | "name" | "minQuantity">,
) {
  const lines = read();
  if (lines.some((l) => l.productId === product.id)) return;
  if (lines.length >= MAX_QUOTE_LINES) return;
  write([
    ...lines,
    {
      productId: product.id,
      sku: product.sku,
      name: { en: product.name.en, ar: product.name.ar },
      quantity: Math.max(1, product.minQuantity || 1),
    },
  ]);
}

export function setQuoteQuantity(productId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1) return;
  write(
    read().map((l) =>
      l.productId === productId
        ? { ...l, quantity: Math.min(MAX_QUOTE_QUANTITY, quantity) }
        : l,
    ),
  );
}

export function removeFromQuote(productId: string) {
  write(read().filter((l) => l.productId !== productId));
}

export function clearQuoteList() {
  write([]);
}

/** The current quotation cart (empty during server rendering). */
export function useQuoteList(): QuoteLine[] {
  return useSyncExternalStore(subscribe, read, () => empty);
}

/** For tests: forget the cached list so the next read comes from storage. */
export function resetQuoteListCache() {
  cache = null;
}

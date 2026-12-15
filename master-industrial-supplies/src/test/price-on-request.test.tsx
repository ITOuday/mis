import { afterEach, describe, expect, it } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  isAvailable,
  isPriceOnRequest,
  products,
  type Product,
} from "@/features/store/catalog";
import { searchProducts } from "@/features/store/search";
import { StoreProvider } from "@/features/store/state";
import { ProductCard } from "@/features/store/ui";

// A product imported with the owner's placeholder price (0.100 LYD = "price to be verified").
const placeholder: Product = {
  ...products[0]!,
  id: "bessey-tg-2k",
  name: { en: "TEST ONLY screw clamp TG-2K", ar: "ملزمة اختبار TG-2K" },
  sku: "TG10-2K",
  price: 0.1,
  availability: "in_stock",
  brand: "BESSEY",
  references: [
    { sku: "TG10-2K", price: 0.1, availability: "in_stock" },
    { sku: "TG12-2K", price: 0.1, availability: "in_stock" },
  ],
};

let root: Root | undefined;
let container: HTMLDivElement;
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
});
async function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const client = new QueryClient();
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <StoreProvider>{node}</StoreProvider>
      </QueryClientProvider>,
    );
  });
}

describe("placeholder prices", () => {
  it("treats 0.100 LYD or less as 'price on request' that cannot be ordered", () => {
    expect(isPriceOnRequest(placeholder)).toBe(true);
    expect(isAvailable(placeholder)).toBe(false);
    expect(isPriceOnRequest({ price: 0.101 })).toBe(false);
    expect(isAvailable(products[0]!)).toBe(true);
  });

  it("shows 'Price on request' and a quote link instead of the price and cart button", async () => {
    await render(<ProductCard product={placeholder} />);
    expect(container.textContent).toContain("Price on request");
    expect(container.textContent).toContain("Available on request");
    expect(container.textContent).not.toContain("0.1");
    expect(container.querySelector('a[href="/quote"]')).toBeTruthy();
    expect(container.querySelector("button")).toBeNull();
  });

  it("finds a product by any of its references, ranking the exact reference first", () => {
    const ids = searchProducts([products[1]!, placeholder], "TG12-2K").map(
      (p) => p.id,
    );
    expect(ids).toEqual(["bessey-tg-2k"]);
    expect(searchProducts([placeholder], "tg12 2k")).toHaveLength(1);
  });
});

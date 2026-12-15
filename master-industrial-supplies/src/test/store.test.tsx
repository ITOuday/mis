import { describe, expect, it, afterEach } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  catalogService,
  filterProducts,
  isAvailable,
  products,
} from "@/features/store/catalog";
import { parseCart, StoreProvider } from "@/features/store/state";
import { parseCatalogSearch } from "@/features/store/CatalogPage";
import { pageWindow } from "@/features/store/pagination";
import { ProductPage } from "@/features/store/ProductPage";
import { CartPage } from "@/features/store/CartPage";
import { CheckoutPage } from "@/features/store/CheckoutPage";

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
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <StoreProvider>{node}</StoreProvider>
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
async function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}

describe("Catalog adapter", () => {
  it("searches bilingual names, brands and references", async () => {
    expect((await catalogService.list({ q: "خوذة" }))[0]?.id).toBe(
      "safety-helmet",
    );
    expect((await catalogService.list({ q: "MIS-0002" }))[0]?.id).toBe(
      "cordless-drill",
    );
    expect(await catalogService.list({ q: "SafePro" })).toHaveLength(3);
    expect(await catalogService.get("missing")).toBeNull();
  });
  it("filters categories, stock and price without mutating fixtures", () => {
    const filtered = filterProducts(products, { category: 3, subcategory: 1 });
    expect(filtered.map((p) => p.id)).toEqual(["work-gloves"]);
    expect(
      filterProducts(products, { inStock: true }).every((p) => isAvailable(p)),
    ).toBe(true);
    const sorted = filterProducts(products, { sort: "price-asc" });
    expect(sorted[0]?.id).toBe("work-gloves");
    expect(products[0]?.id).toBe("safety-helmet");
    expect(filterProducts(products, { q: "does-not-exist" })).toEqual([]);
  });
  it("validates URL filters", () => {
    expect(
      parseCatalogSearch({ category: "3", subcategory: "1", inStock: "true" }),
    ).toEqual({ category: 3, subcategory: 1, inStock: true });
    expect(
      parseCatalogSearch({ category: -1, subcategory: 99, sort: "bad" }),
    ).toEqual({});
    expect(parseCatalogSearch({ category: "wat", q: ["bad"] })).toEqual({});
    expect(parseCatalogSearch({ category: "", subcategory: "" })).toEqual({});
  });
});
describe("Saved cart", () => {
  it("handles corrupt data and invalid quantities safely", () => {
    expect(parseCart("broken")).toEqual([]);
    expect(parseCart('{"hello":1}')).toEqual([]);
    expect(
      parseCart(
        '[null,{"productId":"x","quantity":-1},{"productId":"y","quantity":2.5}]',
      ),
    ).toEqual([]);
    expect(parseCart('[{"productId":"x","quantity":10000}]')).toEqual([
      { productId: "x", quantity: 999 },
    ]);
  });
  it("adds a product and persists it", async () => {
    await render(<ProductPage id="safety-helmet" />);
    expect(container.textContent).toContain("Safety helmet EN397");
    await click(
      [...container.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Add to cart"),
      ),
    );
    expect(parseCart(localStorage.getItem("mis-cart"))).toEqual([
      { productId: "safety-helmet", quantity: 1 },
    ]);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "added",
    );
  });
  it("removes saved products from the cart", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":2}]',
    );
    await render(<CartPage />);
    expect(container.textContent).toContain("90");
    expect(container.querySelector('a[href="/checkout"]')).not.toBeNull();
    await click(container.querySelector('button[aria-label^="Remove:"]'));
    expect(container.textContent).toContain("Your cart is empty");
    expect(parseCart(localStorage.getItem("mis-cart"))).toEqual([]);
  });
  it("blocks checkout for quantities over stock", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":999}]',
    );
    await render(<CartPage />);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "exceed",
    );
    expect(container.querySelector('a[href="/checkout"]')).toBeNull();
  });
  it("renders checkout with validation and a clear demo disclaimer", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":1}]',
    );
    await render(<CheckoutPage />);
    expect(container.textContent).toContain("Demo checkout");
    expect(container.querySelectorAll("input[required]")).toHaveLength(3);
    expect(
      container
        .querySelector<HTMLFormElement>("form:has(textarea)")
        ?.checkValidity(),
    ).toBe(false);
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
    expect(container.textContent).toContain("Cash on delivery");
  });
  it("completes the demo checkout without placing an order or clearing the cart", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":1}]',
    );
    await render(<CheckoutPage />);
    const form =
      container.querySelector<HTMLFormElement>("form:has(textarea)")!;
    const values = [
      "Demo Customer",
      "demo@example.com",
      "+218910000000",
      "Demo Company",
    ];
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    const inputs = [...form.querySelectorAll("input")];
    for (const [index, value] of values.entries()) {
      await act(async () => {
        setter.call(inputs[index], value);
        inputs[index]!.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    const address = form.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(address, "123 Demo Street, Tripoli");
      address.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(form.checkValidity()).toBe(true);
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(container.textContent).toContain("Review your details");
    expect(container.textContent).toContain("Demo Customer");
    const complete = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Complete demo preview"),
    )!;
    expect(complete.disabled).toBe(true);
    await click(container.querySelector('input[type="checkbox"]'));
    expect(complete.disabled).toBe(false);
    await click(complete);
    expect(container.textContent).toContain("Demo order preview complete");
    expect(parseCart(localStorage.getItem("mis-cart"))).toHaveLength(1);
  });
  it("restores Arabic language and RTL", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(<CartPage />);
    expect(document.documentElement.dir).toBe("rtl");
    expect(container.textContent).toContain("سلتك فارغة");
  });
  it("shows a missing product state", async () => {
    await render(<ProductPage id="not-a-product" />);
    expect(container.textContent).toContain("Product not found");
  });
});

describe("Catalog pagination", () => {
  it("shows the first, last and nearby pages with gaps, whatever the page count", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(1, 27)).toEqual([1, 2, "gap", 27]);
    expect(pageWindow(14, 27)).toEqual([1, "gap", 13, 14, 15, "gap", 27]);
    expect(pageWindow(27, 27)).toEqual([1, "gap", 26, 27]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });
});

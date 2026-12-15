import { afterEach, describe, expect, it } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { filterProducts, products } from "@/features/store/catalog";
import {
  normalize,
  searchCategories,
  searchProducts,
  tokenize,
} from "@/features/store/search";
import { SearchBox } from "@/features/store/SearchBox";
import { StoreProvider } from "@/features/store/state";

// Uses the demo catalog fixtures (no Supabase in tests).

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
  await settle();
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
const ids = (query: string) => searchProducts(products, query).map((p) => p.id);

describe("search matching", () => {
  it("normalizes case, accents, Arabic letter variants and digits", () => {
    expect(normalize("Écrou  M8")).toBe("ecrou m8");
    expect(normalize("خوذة")).toBe(normalize("خوذه"));
    expect(normalize("أداة")).toBe(normalize("اداه"));
    expect(normalize("مِثْقَاب")).toBe("مثقاب");
    expect(normalize("١٨ فولت")).toBe("18 فولت");
    expect(tokenize("  drill, DRILL 18V ")).toEqual(["drill", "18v"]);
  });

  it("finds products whatever the word order, spelling variant or reference format", () => {
    expect(ids("18V drill")).toEqual(["cordless-drill"]);
    expect(ids("drill cordless")).toEqual(["cordless-drill"]);
    expect(ids("خوذه")).toEqual(["safety-helmet"]);
    expect(ids("mis0002")).toEqual(["cordless-drill"]);
    expect(ids("MIS-0002")).toEqual(["cordless-drill"]);
    expect(ids("drill nothing-like-this")).toEqual([]);
  });

  it("searches brands, departments, subcategories and specification values", () => {
    expect(ids("safepro")).toHaveLength(3);
    expect(ids("tooling")).toEqual(
      expect.arrayContaining(["cordless-drill", "spanner-set"]),
    );
    expect(ids("power tools")).toContain("cordless-drill");
    expect(ids("industrial use").length).toBe(products.length);
  });

  it("ranks names that start with the query first", () => {
    const ranked = ids("steel");
    expect(ranked[0]).toBe("steel-shelving");
    expect(ranked).toContain("safety-boots");
  });

  it("keeps an explicit price sort over relevance", () => {
    const sorted = filterProducts(products, {
      q: "safepro",
      sort: "price-asc",
    });
    expect(sorted.map((p) => p.price)).toEqual(
      [...sorted.map((p) => p.price)].sort((a, b) => a - b),
    );
  });

  it("suggests departments and subcategories in both languages", () => {
    expect(searchCategories("gloves")).toEqual([
      { category: 3, subcategory: 1, name: expect.any(Object) },
    ]);
    expect(searchCategories("السلامه")[0]?.category).toBe(3);
    expect(searchCategories("")).toEqual([]);
  });
});

describe("header search box", () => {
  async function typeInto(input: HTMLInputElement, value: string) {
    await act(async () => {
      input.focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
  }
  async function key(input: HTMLInputElement, name: string) {
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true }),
      );
    });
  }
  const box = () => container.querySelector<HTMLInputElement>("input")!;

  it("suggests products, brands and departments while typing", async () => {
    await render(<SearchBox />);
    const input = box();
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    await typeInto(input, "safe");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    const list = container.querySelector('[role="listbox"]')!;
    const hrefs = [...list.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toContain("/product/safety-helmet");
    expect(hrefs).toContain("/shop?brand=safepro");
    expect(hrefs).toContain("/shop?category=3");
    expect(hrefs.at(-1)).toBe("/search?q=safe");
    expect(list.textContent).toContain("See all results for “safe”");
  });

  it("moves through suggestions with the arrow keys and closes with Escape", async () => {
    await render(<SearchBox />);
    const input = box();
    await typeInto(input, "drill");
    await key(input, "ArrowDown");
    const first = input.getAttribute("aria-activedescendant");
    expect(first).toBeTruthy();
    expect(document.getElementById(first!)?.getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(document.getElementById(first!)?.getAttribute("href")).toBe(
      "/product/cordless-drill",
    );
    await key(input, "ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBeNull();
    await key(input, "Escape");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("offers a full search when nothing matches, clears, and ignores empty searches", async () => {
    await render(<SearchBox />);
    const input = box();
    await typeInto(input, "zzzz");
    expect(container.textContent).toContain(
      "No quick matches. Search all products for “zzzz”",
    );
    const clear = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear search"]',
    )!;
    await act(async () => clear.click());
    expect(input.value).toBe("");
    const form = container.querySelector("form")!;
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    await act(async () => {
      form.dispatchEvent(submit);
    });
    expect(submit.defaultPrevented).toBe(true);
  });

  it("works in Arabic", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(<SearchBox />);
    const input = box();
    expect(input.placeholder).toContain("ابحث");
    await typeInto(input, "خوذه");
    expect(
      container.querySelector('a[href="/product/safety-helmet"]'),
    ).toBeTruthy();
  });
});

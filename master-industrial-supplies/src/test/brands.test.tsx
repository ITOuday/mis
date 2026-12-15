import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  filterProducts,
  products,
  type Product,
} from "@/features/store/catalog";
import { groupBrands, mapBrandRow, type Brand } from "@/features/store/brands";
import { mapProductRow } from "@/features/store/supabaseCatalog";
import { CatalogPage, parseCatalogSearch } from "@/features/store/CatalogPage";
import { BrandStrip, BrandsPage } from "@/features/store/BrandsPage";
import { StoreProvider } from "@/features/store/state";

// All brands and products below are TEST ONLY fixtures; nothing here talks to Supabase.

const PARENT = "b2000000-0000-4000-8000-000000000001";
const CHILD = "b2000000-0000-4000-8000-000000000002";
const PLAIN = "b2000000-0000-4000-8000-000000000003";
const brand = (overrides: Partial<Brand>): Brand => ({
  id: PLAIN,
  slug: "test-only-plain",
  name: { en: "TEST ONLY Plain", ar: "عادية اختبار" },
  logoUrl: null,
  website: null,
  parentId: null,
  sortOrder: 30,
  ...overrides,
});
const testBrands: Brand[] = [
  brand({
    id: CHILD,
    slug: "test-only-child",
    name: { en: "TEST ONLY Child", ar: "فرعية اختبار" },
    parentId: PARENT,
    sortOrder: 11,
  }),
  brand({}),
  brand({
    id: PARENT,
    slug: "test-only-parent",
    name: { en: "TEST ONLY Parent", ar: "رئيسية اختبار" },
    logoUrl: "https://example.test/parent.svg",
    website: "https://example.test",
    sortOrder: 10,
  }),
];

vi.mock("@/features/store/brands", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/store/brands")>();
  const { useQuery } = await import("@tanstack/react-query");
  return {
    ...actual,
    useBrands: () =>
      useQuery({ queryKey: ["brands"], queryFn: async () => testBrands }),
  };
});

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

describe("brand data", () => {
  it("maps active rows, falls back to the Latin name, and hides archived brands", () => {
    const row = {
      id: PLAIN,
      slug: "test-only-plain",
      name: "TEST ONLY Plain",
      name_ar: null,
      logo_path: `brands/${PLAIN}/logo.svg`,
      website_url: null,
      parent_id: null,
      sort_order: 3,
      is_active: true,
    };
    expect(mapBrandRow(row, (path) => `https://cdn.test/${path}`)).toEqual({
      id: PLAIN,
      slug: "test-only-plain",
      name: { en: "TEST ONLY Plain", ar: "TEST ONLY Plain" },
      logoUrl: `https://cdn.test/brands/${PLAIN}/logo.svg`,
      website: null,
      parentId: null,
      sortOrder: 3,
    });
    expect(mapBrandRow({ ...row, is_active: false }, String)).toBeNull();
    expect(mapBrandRow({ nonsense: true }, String)).toBeNull();
  });

  it("groups sub-brands under their parent, in display order", () => {
    const groups = groupBrands(testBrands);
    expect(groups.map((g) => g.slug)).toEqual([
      "test-only-parent",
      "test-only-plain",
    ]);
    expect(groups[0]!.children.map((c) => c.slug)).toEqual(["test-only-child"]);
    // A sub-brand whose parent is archived (not in the public list) stands alone.
    expect(groupBrands([testBrands[0]!]).map((g) => g.slug)).toEqual([
      "test-only-child",
    ]);
  });

  it("filters products by brand; a parent brand includes its sub-brands", () => {
    const base = products[0]!;
    const items: Product[] = [
      {
        ...base,
        id: "p-parent",
        brandSlug: "test-only-parent",
        brandParentSlug: null,
      },
      {
        ...base,
        id: "p-child",
        brandSlug: "test-only-child",
        brandParentSlug: "test-only-parent",
      },
      {
        ...base,
        id: "p-plain",
        brandSlug: "test-only-plain",
        brandParentSlug: null,
      },
    ];
    const ids = (brandSlug: string) =>
      filterProducts(items, { brand: brandSlug }).map((p) => p.id);
    expect(ids("test-only-parent")).toEqual(["p-parent", "p-child"]);
    expect(ids("test-only-child")).toEqual(["p-child"]);
    expect(ids("test-only-plain")).toEqual(["p-plain"]);
    expect(filterProducts(items, {})).toHaveLength(3);
  });

  it("gives demo products brand slugs", () => {
    expect(products.find((p) => p.brand === "Master Tools")?.brandSlug).toBe(
      "master-tools",
    );
  });

  it("maps the product's brand slug and resolves its parent", () => {
    const row = {
      id: "e0000000-0000-4000-8000-000000000001",
      slug: "test-only-product",
      name_en: "TEST ONLY product",
      name_ar: "منتج اختبار",
      specs: [],
      is_public: true,
      brand: {
        slug: "test-only-child",
        name: "TEST ONLY Child",
        parent_id: PARENT,
      },
      category: { legacy_index: "7.0" },
      variants: [
        {
          id: "f0000000-0000-4000-8000-000000000001",
          sku: "TEST-ONLY-0002",
          price_lyd: "1.000",
          stock_status: "in_stock",
          min_order_qty: 1,
          is_default: true,
          is_public: true,
        },
      ],
    };
    expect(
      mapProductRow(row, new Map([[PARENT, "test-only-parent"]])),
    ).toMatchObject({
      brand: "TEST ONLY Child",
      brandSlug: "test-only-child",
      brandParentSlug: "test-only-parent",
    });
    // The parent is not public: no parent slug.
    expect(mapProductRow(row)).toMatchObject({ brandParentSlug: null });
    expect(mapProductRow({ ...row, brand: null })).toMatchObject({
      brand: "",
      brandSlug: null,
    });
  });

  it("accepts only slug-shaped brand filters from the URL", () => {
    expect(parseCatalogSearch({ brand: "bosch-professional" })).toEqual({
      brand: "bosch-professional",
    });
    for (const bad of ["Bosch", "a b", "../x", "-x", "x".repeat(81), 3])
      expect(parseCatalogSearch({ brand: bad })).toEqual({});
  });
});

describe("brand pages", () => {
  it("lists brands with official logos, names as fallback and sub-brand links", async () => {
    await render(<BrandsPage />);
    const logo = container.querySelector<HTMLImageElement>(
      'img[src="https://example.test/parent.svg"]',
    );
    expect(logo?.alt).toBe("TEST ONLY Parent");
    expect(container.textContent).toContain("TEST ONLY Plain");
    expect(
      container.querySelector('a[href="/shop?brand=test-only-child"]')
        ?.textContent,
    ).toBe("TEST ONLY Child");
    expect(container.textContent).toContain("trademarks of their owners");
  });

  it("shows a home page strip of top-level brands linking to their products", async () => {
    await render(<BrandStrip />);
    const links = [...container.querySelectorAll("li a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(links).toEqual([
      "/shop?brand=test-only-parent",
      "/shop?brand=test-only-plain",
    ]);
    expect(container.querySelector('a[href="/brands"]')).toBeTruthy();
  });

  it("shows the brand banner, filter and sub-brands on the shop page", async () => {
    await render(<CatalogPage query={{ brand: "test-only-parent" }} />);
    expect(container.querySelector("h1")?.textContent).toBe("TEST ONLY Parent");
    expect(
      container.querySelector<HTMLSelectElement>('select[name="brand"]')?.value,
    ).toBe("test-only-parent");
    expect(container.textContent).toContain("Includes");
    expect(
      container
        .querySelector('a[href="https://example.test"]')
        ?.getAttribute("rel"),
    ).toBe("noopener noreferrer");
  });

  it("links a sub-brand back to its parent, in Arabic", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(<CatalogPage query={{ brand: "test-only-child" }} />);
    expect(container.querySelector("h1")?.textContent).toBe("فرعية اختبار");
    expect(container.textContent).toContain("إحدى علامات");
    expect(
      container.querySelector('a[href="/shop?brand=test-only-parent"]')
        ?.textContent,
    ).toBe("رئيسية اختبار");
  });
});

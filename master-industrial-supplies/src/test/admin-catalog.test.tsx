import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider } from "@/features/store/state";
import { AdminPage, type AdminApi } from "@/features/admin/AdminPage";
import {
  CatalogError,
  toCatalogError,
  type BrandRecord,
  type CatalogAdminApi,
  type ProductListRow,
  type ProductRecord,
} from "@/features/admin/catalog/service";
import {
  checkImageFile,
  checkLogoFile,
  checkSvgLogo,
  imageObjectPath,
  logoObjectPath,
  matchImageFile,
  sniffLogoType,
  validateBrand,
  slugify,
  sniffImageType,
  validateProduct,
  validateStock,
  validateVariant,
} from "@/features/admin/catalog/validation";

// All products, SKUs and prices below are TEST ONLY fixtures; nothing here talks to Supabase.

const PRODUCT_ID = "9a000000-0000-4000-8000-000000000001";
const CATEGORY_DEPT = "c1000000-0000-4000-8000-000000000001";
const CATEGORY_SUB = "c2000000-0000-4000-8000-000000000001";
const VARIANT_ID = "9b000000-0000-4000-8000-000000000001";
const BRAND_PARENT_ID = "b1000000-0000-4000-8000-0000000000a1";
const BRAND_CHILD_ID = "b1000000-0000-4000-8000-0000000000a2";
const BRAND_PLAIN_ID = "b1000000-0000-4000-8000-0000000000a3";
const BRAND_NEW_ID = "b1000000-0000-4000-8000-0000000000ff";

function brandRecords(): BrandRecord[] {
  const base = {
    is_active: true,
    parent_id: null,
    logo_path: null,
    logo_url: null,
    website_url: null,
  };
  return [
    {
      ...base,
      id: BRAND_PARENT_ID,
      slug: "test-only-parent",
      name: "TEST ONLY Parent",
      name_ar: "رئيسية اختبار",
      sort_order: 10,
    },
    {
      ...base,
      id: BRAND_CHILD_ID,
      slug: "test-only-child",
      name: "TEST ONLY Child",
      name_ar: null,
      sort_order: 11,
      parent_id: BRAND_PARENT_ID,
    },
    {
      ...base,
      id: BRAND_PLAIN_ID,
      slug: "test-only-plain",
      name: "TEST ONLY Plain",
      name_ar: null,
      sort_order: 20,
      logo_path: `brands/${BRAND_PLAIN_ID}/logo.svg`,
      logo_url: "https://example.test/logo.svg",
    },
  ];
}

let root: Root | undefined;
let container: HTMLDivElement;
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
  sessionStorage.clear();
});

const staffUser = {
  id: "bb000000-0000-4000-8000-0000000000bb",
  email: "test-staff@example.test",
  email_confirmed_at: "2026-12-15T00:00:00Z",
  // Client-editable metadata must never grant anything.
  user_metadata: { role: "admin" },
} as unknown as User;

function authValue(user: User | null): AuthContextValue {
  return {
    client: {} as AuthContextValue["client"],
    session: null,
    user,
    loading: false,
    sessionError: "",
  };
}

async function render(node: ReactNode, user: User | null) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <StoreProvider>
          <AuthContext.Provider value={authValue(user)}>
            {node}
          </AuthContext.Provider>
        </StoreProvider>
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
const buttonNamed = (label: string, scope: ParentNode = container) =>
  [...scope.querySelectorAll("button")].find(
    (b) =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
async function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
  await settle();
}
const field = <T extends Element = HTMLInputElement>(name: string) =>
  container.querySelector<T & Element>(`[name="${name}"]`)!;
async function type(name: string, value: string) {
  const element = field<HTMLInputElement | HTMLTextAreaElement>(name);
  expect(element).toBeTruthy();
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function choose(name: string, value: string) {
  const element = field<HTMLSelectElement>(name);
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      "value",
    )!.set!.call(element, value);
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}
async function submit(form: HTMLFormElement | null) {
  expect(form).toBeTruthy();
  await act(async () => {
    form!.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await settle();
}
async function pickFile(file: File) {
  const element = field<HTMLInputElement>("image");
  Object.defineProperty(element, "files", {
    value: [file],
    configurable: true,
  });
  await act(async () => {
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}

const listRow: ProductListRow = {
  id: PRODUCT_ID,
  slug: "test-only-gloves",
  name_en: "TEST ONLY gloves",
  name_ar: "قفازات اختبار فقط",
  status: "draft",
  category_id: CATEGORY_SUB,
  brand: "TEST ONLY Brand",
  skus: ["TEST-ONLY-GLV", "TEST-ONLY-GLV-L"],
  default_sku: "TEST-ONLY-GLV",
  default_price: "1.000",
  on_hand: 4,
  updated_at: "2026-12-15T10:00:00Z",
};
const archivedRow: ProductListRow = {
  ...listRow,
  id: "9a000000-0000-4000-8000-000000000002",
  slug: "test-only-archived",
  name_en: "TEST ONLY archived",
  name_ar: "مؤرشف اختبار",
  status: "archived",
  skus: ["TEST-ONLY-ARC"],
  default_sku: "TEST-ONLY-ARC",
  brand: null,
};

function record(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: PRODUCT_ID,
    slug: "test-only-gloves",
    name_en: "TEST ONLY gloves",
    name_ar: "قفازات اختبار فقط",
    summary_en: "",
    summary_ar: "",
    description_en: "",
    description_ar: "",
    category_id: CATEGORY_SUB,
    brand_id: null,
    specs: [],
    status: "draft",
    published_at: null,
    variants: [
      {
        id: VARIANT_ID,
        sku: "TEST-ONLY-GLV",
        price_lyd: "1.000",
        min_order_qty: 1,
        unit: "pair",
        is_default: true,
        is_active: true,
        stock_status: "in_stock",
        inventory: { on_hand: 4, reserved: 2, low_stock_threshold: 1 },
      },
    ],
    media: [
      {
        id: "9d000000-0000-4000-8000-000000000001",
        object_path: `products/${PRODUCT_ID}/a.webp`,
        mime_type: "image/webp",
        sort_order: 0,
        is_primary: true,
        url: "https://example.test/a.webp",
      },
      {
        id: "9d000000-0000-4000-8000-000000000002",
        object_path: `products/${PRODUCT_ID}/b.png`,
        mime_type: "image/png",
        sort_order: 1,
        is_primary: false,
        url: "https://example.test/b.png",
      },
    ],
    ...overrides,
  };
}

function catalogApi(overrides: Partial<CatalogAdminApi> = {}): CatalogAdminApi {
  return {
    listCategories: vi.fn(async () => [
      {
        id: CATEGORY_DEPT,
        kind: "department" as const,
        parent_id: null,
        name_en: "Safety",
        name_ar: "السلامة",
        is_public: true,
        sort_order: 0,
      },
      {
        id: CATEGORY_SUB,
        kind: "subcategory" as const,
        parent_id: CATEGORY_DEPT,
        name_en: "Work gloves",
        name_ar: "قفازات العمل",
        is_public: true,
        sort_order: 0,
      },
    ]),
    listBrands: vi.fn(async () => []),
    createBrand: vi.fn(async (input) => ({
      id: "b1000000-0000-4000-8000-000000000001",
      name: input.name,
      name_ar: input.name_ar || null,
      is_active: true,
    })),
    listProducts: vi.fn(async () => [listRow, archivedRow]),
    getProduct: vi.fn(async () => record()),
    createProduct: vi.fn(async () => PRODUCT_ID),
    updateProduct: vi.fn(async () => {}),
    setStatus: vi.fn(async () => {}),
    createVariant: vi.fn(async () => {}),
    updateVariant: vi.fn(async () => {}),
    adjustStock: vi.fn(async () => ({
      on_hand: 6,
      reserved: 2,
      low_stock_threshold: 1,
      stock_status: "in_stock" as const,
      changed: true,
    })),
    uploadImage: vi.fn(async () => {}),
    reorderImages: vi.fn(async () => {}),
    setPrimaryImage: vi.fn(async () => {}),
    deleteImage: vi.fn(async () => {}),
    listBrandRecords: vi.fn(async () => brandRecords()),
    saveBrand: vi.fn(async (id: string | null) => id ?? BRAND_NEW_ID),
    setBrandActive: vi.fn(async () => {}),
    uploadBrandLogo: vi.fn(async () => {}),
    removeBrandLogo: vi.fn(async () => {}),
    ...overrides,
  };
}

function ordersApi(role: "admin" | "catalog_manager" | null): AdminApi {
  return {
    staffRole: vi.fn(async () => role),
    listOrders: vi.fn(async () => []),
    getOrder: vi.fn(async () => null),
    ship: vi.fn(async () => ({ status: "error" })),
    deliver: vi.fn(async () => ({ status: "error" })),
    cancel: vi.fn(async () => ({ status: "error" })),
    failDelivery: vi.fn(async () => ({ status: "error" })),
  };
}

async function openProduct(api: CatalogAdminApi) {
  await render(
    <AdminPage api={ordersApi("catalog_manager")} catalogApi={api} />,
    staffUser,
  );
  await click(buttonNamed("TEST ONLY gloves"));
}

// ------------------------------------------------------------------ access by role

describe("admin catalog access", () => {
  it("asks signed-out visitors to sign in and loads nothing", async () => {
    const api = catalogApi();
    const orders = ordersApi(null);
    await render(<AdminPage api={orders} catalogApi={api} />, null);
    expect(container.textContent).toContain("Staff sign-in required");
    expect(orders.staffRole).not.toHaveBeenCalled();
    expect(api.listProducts).not.toHaveBeenCalled();
  });

  it("denies customers (even with role metadata) and loads no catalog or orders", async () => {
    const api = catalogApi();
    const orders = ordersApi(null);
    await render(<AdminPage api={orders} catalogApi={api} />, staffUser);
    expect(container.textContent).toContain("Access denied");
    expect(api.listProducts).not.toHaveBeenCalled();
    expect(orders.listOrders).not.toHaveBeenCalled();
  });

  it("gives catalog managers the catalog only, never the orders", async () => {
    const api = catalogApi();
    const orders = ordersApi("catalog_manager");
    await render(<AdminPage api={orders} catalogApi={api} />, staffUser);
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((t) =>
      t.textContent?.trim(),
    );
    expect(tabs).toEqual(["Catalog", "Products", "Brands"]);
    expect(container.textContent).toContain("TEST ONLY gloves");
    expect(orders.listOrders).not.toHaveBeenCalled();
  });

  it("gives admins orders and catalog", async () => {
    const api = catalogApi();
    const orders = ordersApi("admin");
    await render(<AdminPage api={orders} catalogApi={api} />, staffUser);
    expect(orders.listOrders).toHaveBeenCalled();
    expect(api.listProducts).not.toHaveBeenCalled();
    await click(buttonNamed("Catalog"));
    expect(api.listProducts).toHaveBeenCalled();
    expect(container.textContent).toContain("TEST ONLY gloves");
  });

  it("renders right-to-left in Arabic", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(
      <AdminPage
        api={ordersApi("catalog_manager")}
        catalogApi={catalogApi()}
      />,
      staffUser,
    );
    expect(container.querySelector('[dir="rtl"]')).toBeTruthy();
    expect(container.textContent).toContain("الكتالوج");
    expect(container.textContent).toContain("قفازات اختبار فقط");
    expect(container.textContent).toContain("منتج جديد");
  });
});

// ------------------------------------------------------------------ list

describe("product list", () => {
  it("searches by SKU, brand or Arabic name and filters by status and category", async () => {
    const api = catalogApi();
    await render(
      <AdminPage api={ordersApi("catalog_manager")} catalogApi={api} />,
      staffUser,
    );
    await type("catalog-search", "glv-l");
    expect(container.textContent).toContain("TEST ONLY gloves");
    expect(container.textContent).not.toContain("TEST ONLY archived");
    await type("catalog-search", "مؤرشف");
    expect(container.textContent).toContain("TEST ONLY archived");
    expect(container.textContent).not.toContain("TEST ONLY gloves");
    await type("catalog-search", "");
    await choose("status-filter", "archived");
    expect(api.listProducts).toHaveBeenLastCalledWith({ status: "archived" });
    await choose("category-filter", CATEGORY_SUB);
    expect(api.listProducts).toHaveBeenLastCalledWith({
      status: "archived",
      categoryId: CATEGORY_SUB,
    });
  });
});

// ------------------------------------------------------------------ create and edit

describe("product create and edit", () => {
  it("validates a new product before creating it as a draft", async () => {
    const api = catalogApi();
    await render(
      <AdminPage api={ordersApi("catalog_manager")} catalogApi={api} />,
      staffUser,
    );
    await click(buttonNamed("New product"));
    const form = () =>
      container.querySelector<HTMLFormElement>('form:has([name="name_en"])');
    await submit(form());
    expect(api.createProduct).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
      "Please correct the highlighted fields.",
    );
    expect(container.textContent).toContain("Choose a subcategory.");

    await type("name_en", "TEST ONLY Nitrile Gloves");
    expect(field("slug").value).toBe("test-only-nitrile-gloves");
    await type("name_ar", "قفازات نتريل اختبار فقط");
    await choose("category_id", CATEGORY_SUB);
    await click(buttonNamed("Add specification"));
    await type("specs.0.label_en", "Size");
    await type("specs.0.value_en", "L");
    await submit(form());
    expect(api.createProduct).not.toHaveBeenCalled();
    expect(
      container.querySelector('[name="specs.0.label_ar"]')?.parentElement
        ?.textContent,
    ).toContain("Required.");

    await type("specs.0.label_ar", "المقاس");
    await type("specs.0.value_ar", "كبير");
    await choose("brand_id", "__new");
    await type("brand_name", "TEST ONLY Brand");
    await click(buttonNamed("Create brand"));
    expect(api.createBrand).toHaveBeenCalledWith({
      name: "TEST ONLY Brand",
      name_ar: "",
    });
    await submit(form());
    expect(api.createProduct).toHaveBeenCalledWith({
      slug: "test-only-nitrile-gloves",
      name_en: "TEST ONLY Nitrile Gloves",
      name_ar: "قفازات نتريل اختبار فقط",
      summary_en: "",
      summary_ar: "",
      description_en: "",
      description_ar: "",
      category_id: CATEGORY_SUB,
      brand_id: "b1000000-0000-4000-8000-000000000001",
      specs: [
        {
          label_en: "Size",
          label_ar: "المقاس",
          value_en: "L",
          value_ar: "كبير",
        },
      ],
    });
    // The editor switches to the created product.
    expect(api.getProduct).toHaveBeenCalledWith(PRODUCT_ID);
    expect(container.textContent).toContain("Variants, prices and stock");
  });

  it("reports a duplicate slug from the server", async () => {
    const api = catalogApi({
      updateProduct: vi.fn(async () => {
        throw new CatalogError("duplicate_slug");
      }),
    });
    await openProduct(api);
    await type("name_en", "TEST ONLY gloves v2");
    expect(field("slug").value).toBe("test-only-gloves");
    await submit(
      container.querySelector<HTMLFormElement>('form:has([name="name_en"])'),
    );
    expect(api.updateProduct).toHaveBeenCalled();
    expect(container.textContent).toContain(
      "This URL slug is already used by another product.",
    );
  });

  it("validates variant SKU and 3-decimal LYD prices", async () => {
    const api = catalogApi({
      createVariant: vi
        .fn<CatalogAdminApi["createVariant"]>()
        .mockRejectedValueOnce(new CatalogError("duplicate_sku"))
        .mockResolvedValue(undefined),
    });
    await openProduct(api);
    await click(buttonNamed("Add variant"));
    const form = () =>
      container.querySelector<HTMLFormElement>(
        'form[aria-label="New variant"]',
      );
    await type("sku", "test only glv xl");
    await type("price_lyd", "12.3456");
    await type("min_order_qty", "0");
    await submit(form());
    expect(api.createVariant).not.toHaveBeenCalled();
    expect(form()!.textContent).toContain("Use up to 64 letters");
    expect(form()!.textContent).toContain("up to 3 decimals");
    expect(form()!.textContent).toContain("at least 1");

    await type("sku", "test-only-glv-xl");
    await type("price_lyd", "12.345");
    await type("min_order_qty", "10");
    await submit(form());
    expect(container.textContent).toContain("This SKU is already used.");
    await submit(form());
    expect(api.createVariant).toHaveBeenLastCalledWith(PRODUCT_ID, {
      sku: "TEST-ONLY-GLV-XL",
      price_lyd: "12.345",
      min_order_qty: "10",
      unit: "piece",
      is_default: false,
      is_active: true,
    });
  });
});

// ------------------------------------------------------------------ stock

describe("stock adjustment", () => {
  it("requires a reason, refuses going below reserved and sends the expected on-hand", async () => {
    const api = catalogApi({
      adjustStock: vi
        .fn<CatalogAdminApi["adjustStock"]>()
        .mockRejectedValueOnce(new CatalogError("stock_changed"))
        .mockResolvedValue({
          on_hand: 6,
          reserved: 2,
          low_stock_threshold: 1,
          stock_status: "in_stock",
          changed: true,
        }),
    });
    await openProduct(api);
    await click(buttonNamed("Adjust stock"));
    const form = () =>
      container.querySelector<HTMLFormElement>(
        'form[aria-label="Adjust stock"]',
      );
    expect(field("on_hand").value).toBe("4");
    await type("on_hand", "1");
    await submit(form());
    expect(form()!.textContent).toContain("A reason is required");
    expect(form()!.textContent).toContain("2 units reserved");
    expect(api.adjustStock).not.toHaveBeenCalled();

    await type("on_hand", "-3");
    await type("reason", "Cycle count");
    await submit(form());
    expect(form()!.textContent).toContain("whole number");
    expect(api.adjustStock).not.toHaveBeenCalled();

    await type("on_hand", "6");
    await type("low_stock_threshold", "");
    await submit(form());
    expect(api.adjustStock).toHaveBeenCalledWith({
      variantId: VARIANT_ID,
      onHand: 6,
      threshold: null,
      reason: "Cycle count",
      expectedOnHand: 4,
    });
    expect(container.textContent).toContain(
      "Stock changed since you opened this form",
    );
    await submit(form());
    expect(api.adjustStock).toHaveBeenCalledTimes(2);
    expect(form()).toBeNull();
  });
});

// ------------------------------------------------------------------ status lifecycle

describe("publish, unpublish and archive", () => {
  it("publishes a draft and shows server refusals", async () => {
    const api = catalogApi({
      setStatus: vi
        .fn<CatalogAdminApi["setStatus"]>()
        .mockRejectedValueOnce(
          new CatalogError("publish_requires_default_variant"),
        )
        .mockResolvedValue(undefined),
    });
    await openProduct(api);
    await click(buttonNamed("Publish"));
    expect(container.textContent).toContain(
      "Add an active default variant before publishing.",
    );
    await click(buttonNamed("Publish"));
    expect(api.setStatus).toHaveBeenLastCalledWith(PRODUCT_ID, "active");
    expect(container.textContent).toContain("Published.");
  });

  it("cannot publish without an active default variant", async () => {
    const api = catalogApi({
      getProduct: vi.fn(async () => record({ variants: [] })),
    });
    await openProduct(api);
    expect(buttonNamed("Publish")!.disabled).toBe(true);
    expect(container.textContent).toContain(
      "To publish, add an active default variant.",
    );
  });

  it("archives only after confirmation and never offers deletion", async () => {
    const api = catalogApi({
      getProduct: vi.fn(async () => record({ status: "active" })),
    });
    await openProduct(api);
    expect(buttonNamed("Unpublish")).toBeTruthy();
    expect(buttonNamed("Delete product")).toBeUndefined();
    await click(buttonNamed("Archive"));
    expect(api.setStatus).not.toHaveBeenCalled();
    await click(buttonNamed("Confirm archive"));
    expect(api.setStatus).toHaveBeenCalledWith(PRODUCT_ID, "archived");
  });

  it("restores archived products to draft but cannot publish them directly", async () => {
    const api = catalogApi({
      getProduct: vi.fn(async () => record({ status: "archived" })),
    });
    await openProduct(api);
    expect(buttonNamed("Publish")).toBeUndefined();
    await click(buttonNamed("Restore to draft"));
    expect(api.setStatus).toHaveBeenCalledWith(PRODUCT_ID, "draft");
  });
});

// ------------------------------------------------------------------ images

const png = (size?: number) =>
  new File(
    [size ? new Uint8Array(size) : new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
    "photo.png",
    { type: "image/png" },
  );

describe("product images", () => {
  it("rejects wrong types and oversized files before uploading", async () => {
    const api = catalogApi();
    await openProduct(api);
    await pickFile(new File(["GIF89a"], "anim.gif", { type: "image/gif" }));
    expect(container.textContent).toContain(
      "Only JPEG, PNG or WebP images are accepted.",
    );
    await pickFile(new File(["<svg/>"], "x.svg", { type: "image/svg+xml" }));
    expect(container.textContent).toContain(
      "Only JPEG, PNG or WebP images are accepted.",
    );
    await pickFile(png(5 * 1024 * 1024 + 1));
    expect(container.textContent).toContain("The image is larger than 5 MB.");
    expect(api.uploadImage).not.toHaveBeenCalled();
  });

  it("uploads valid images and shows server upload errors", async () => {
    const api = catalogApi({
      uploadImage: vi
        .fn<CatalogAdminApi["uploadImage"]>()
        .mockRejectedValueOnce(new CatalogError("not_authorized"))
        .mockRejectedValueOnce(new CatalogError("upload_failed"))
        .mockResolvedValue(undefined),
    });
    await openProduct(api);
    const file = png();
    await pickFile(file);
    expect(api.uploadImage).toHaveBeenCalledWith(PRODUCT_ID, file);
    expect(container.textContent).toContain(
      "You are not authorized to change the catalog.",
    );
    await pickFile(png());
    expect(container.textContent).toContain(
      "The upload failed. Nothing was saved",
    );
    await pickFile(png());
    expect(container.textContent).toContain("Image uploaded.");
  });

  it("reorders, sets the primary image and deletes after confirmation", async () => {
    const api = catalogApi();
    await openProduct(api);
    const [first, second] = [
      ...container.querySelectorAll<HTMLElement>("[data-media]"),
    ];
    expect(buttonNamed("Move earlier", first!)!.disabled).toBe(true);
    await click(buttonNamed("Move later", first!));
    expect(api.reorderImages).toHaveBeenCalledWith(PRODUCT_ID, [
      "9d000000-0000-4000-8000-000000000002",
      "9d000000-0000-4000-8000-000000000001",
    ]);
    await click(buttonNamed("Make primary", second!));
    expect(api.setPrimaryImage).toHaveBeenCalledWith(
      "9d000000-0000-4000-8000-000000000002",
    );
    await click(buttonNamed("Delete image", second!));
    expect(api.deleteImage).not.toHaveBeenCalled();
    await click(buttonNamed("Confirm delete"));
    expect(api.deleteImage).toHaveBeenCalledWith(
      PRODUCT_ID,
      expect.objectContaining({ id: "9d000000-0000-4000-8000-000000000002" }),
    );
  });
});

// ------------------------------------------------------------------ pure helpers

describe("catalog validation helpers", () => {
  it("builds safe slugs and image paths", () => {
    expect(slugify("  Gants Nitrile — Taille L!  ")).toBe(
      "gants-nitrile-taille-l",
    );
    expect(imageObjectPath(PRODUCT_ID, "image/webp", VARIANT_ID)).toBe(
      `products/${PRODUCT_ID}/${VARIANT_ID}.webp`,
    );
    expect(() => imageObjectPath("../x", "image/png", VARIANT_ID)).toThrow();
    expect(() =>
      imageObjectPath(PRODUCT_ID, "image/png", "a/../../b"),
    ).toThrow();
  });

  it("detects real image types from bytes", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      "image/jpeg",
    );
    expect(
      sniffImageType(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("image/png");
    expect(
      sniffImageType(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
        ]),
      ),
    ).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg"))).toBeNull();
    expect(checkImageFile({ type: "image/png", size: 0 })).toBe("image_empty");
  });

  it("validates forms like the database does", () => {
    expect(
      Object.keys(
        validateProduct({
          slug: "Bad Slug",
          name_en: "x",
          name_ar: "",
          summary_en: "",
          summary_ar: "",
          description_en: "",
          description_ar: "",
          category_id: "",
          brand_id: null,
          specs: [],
        }),
      ).sort(),
    ).toEqual(["category_id", "name_ar", "slug"]);
    expect(
      validateVariant({
        sku: "OK-1",
        price_lyd: "1.5",
        min_order_qty: "1",
        unit: "box",
        is_default: true,
        is_active: false,
      })["is_active"],
    ).toBeTruthy();
    expect(
      validateStock({ onHand: "5", threshold: "x", reason: "ok!" }, 0),
    ).toHaveProperty("threshold");
  });

  it("maps database errors to stable codes", () => {
    expect(
      toCatalogError({ message: "below_reserved", code: "P0001" }).code,
    ).toBe("below_reserved");
    expect(
      toCatalogError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "product_variants_sku_key"',
      }).code,
    ).toBe("duplicate_sku");
    expect(
      toCatalogError({
        code: "23505",
        message: 'unique constraint "products_slug_key"',
      }).code,
    ).toBe("duplicate_slug");
    expect(
      toCatalogError({
        code: "42501",
        message: "new row violates row-level security policy",
      }).code,
    ).toBe("not_authorized");
    expect(toCatalogError(new TypeError("Failed to fetch")).code).toBe(
      "network",
    );
  });
});

// ------------------------------------------------------------------ brands

async function pickLogo(file: File) {
  const element = field<HTMLInputElement>("logo");
  Object.defineProperty(element, "files", {
    value: [file],
    configurable: true,
  });
  await act(async () => {
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}

async function openBrands(api: CatalogAdminApi) {
  await render(
    <AdminPage api={ordersApi("catalog_manager")} catalogApi={api} />,
    staffUser,
  );
  await click(buttonNamed("Brands"));
}

describe("brand management", () => {
  it("lists brands with parents, order and the logos still needed", async () => {
    const api = catalogApi();
    await openBrands(api);
    expect(api.listBrandRecords).toHaveBeenCalled();
    const child = container.querySelector('[data-brand="test-only-child"]');
    expect(child?.textContent).toContain("TEST ONLY Parent");
    expect(child?.textContent).toContain("11");
    expect(container.textContent).toContain(
      "Logos still needed: TEST ONLY Parent, TEST ONLY Child.",
    );
    expect(
      container.querySelector('img[src="https://example.test/logo.svg"]'),
    ).toBeTruthy();
  });

  it("creates a brand after client checks and opens it", async () => {
    const api = catalogApi();
    await openBrands(api);
    await click(buttonNamed("New brand"));
    await submit(container.querySelector('form[aria-label="Brand details"]'));
    expect(container.textContent).toContain("Required.");
    await type("name", "TEST ONLY New");
    await type("website_url", "http://insecure.example");
    await submit(container.querySelector('form[aria-label="Brand details"]'));
    expect(container.textContent).toContain("Enter a full https:// address");
    expect(api.saveBrand).not.toHaveBeenCalled();
    await type("website_url", "https://example.test");
    await type("name_ar", "جديدة اختبار");
    await choose("parent_id", BRAND_PARENT_ID);
    await type("sort_order", "15");
    await submit(container.querySelector('form[aria-label="Brand details"]'));
    expect(api.saveBrand).toHaveBeenCalledWith(null, {
      name: "TEST ONLY New",
      name_ar: "جديدة اختبار",
      parent_id: BRAND_PARENT_ID,
      website_url: "https://example.test",
      sort_order: "15",
    });
  });

  it("offers only top-level brands as parents and locks brands that have sub-brands", async () => {
    const api = catalogApi();
    await openBrands(api);
    await click(buttonNamed("TEST ONLY Parent"));
    const parentSelect = field<HTMLSelectElement>("parent_id");
    expect(parentSelect.disabled).toBe(true);
    await click(buttonNamed("Back to brands"));
    await click(buttonNamed("TEST ONLY Plain"));
    const options = [...field<HTMLSelectElement>("parent_id").options].map(
      (o) => o.value,
    );
    expect(options).toEqual(["", BRAND_PARENT_ID]);
  });

  it("shows server errors for parent rules", async () => {
    const api = catalogApi({
      saveBrand: vi
        .fn<CatalogAdminApi["saveBrand"]>()
        .mockRejectedValue(new CatalogError("brand_parent_too_deep")),
    });
    await openBrands(api);
    await click(buttonNamed("TEST ONLY Plain"));
    await submit(container.querySelector('form[aria-label="Brand details"]'));
    expect(container.textContent).toContain(
      "A sub-brand cannot be a parent. Choose a top-level brand.",
    );
  });

  it("checks logo files before uploading and uploads valid ones", async () => {
    const api = catalogApi();
    await openBrands(api);
    await click(buttonNamed("TEST ONLY Parent"));
    await pickLogo(new File(["x"], "logo.jpg", { type: "image/jpeg" }));
    expect(container.textContent).toContain(
      "Only PNG, WebP or SVG logos are accepted.",
    );
    await pickLogo(
      new File([new Uint8Array(1024 * 1024 + 1)], "big.png", {
        type: "image/png",
      }),
    );
    expect(container.textContent).toContain("The logo is larger than 1 MB.");
    expect(api.uploadBrandLogo).not.toHaveBeenCalled();
    const file = new File(["<svg></svg>"], "logo.svg", {
      type: "image/svg+xml",
    });
    await pickLogo(file);
    expect(api.uploadBrandLogo).toHaveBeenCalledWith(
      expect.objectContaining({ id: BRAND_PARENT_ID }),
      file,
    );
    expect(container.textContent).toContain("Logo uploaded.");
  });

  it("removes a logo only after confirmation, and archives brands", async () => {
    const api = catalogApi();
    await openBrands(api);
    await click(buttonNamed("TEST ONLY Plain"));
    await click(buttonNamed("Remove logo"));
    expect(api.removeBrandLogo).not.toHaveBeenCalled();
    await click(buttonNamed("Confirm remove"));
    expect(api.removeBrandLogo).toHaveBeenCalledWith(
      expect.objectContaining({ id: BRAND_PLAIN_ID }),
    );
    await click(buttonNamed("Archive brand"));
    expect(api.setBrandActive).toHaveBeenCalledWith(BRAND_PLAIN_ID, false);
  });
});

describe("brand validation", () => {
  const brand = {
    name: "KNIPEX",
    name_ar: "",
    parent_id: null,
    website_url: "",
    sort_order: "",
  };
  it("accepts a minimal brand and checks names, websites and order", () => {
    expect(validateBrand(brand)).toEqual({});
    expect(validateBrand({ ...brand, name: " " })["name"]).toBeTruthy();
    expect(validateBrand({ ...brand, name: "هنكل" })["name"]).toBeTruthy();
    expect(
      validateBrand({ ...brand, name: "x".repeat(101) })["name"],
    ).toBeTruthy();
    for (const url of [
      "http://a.test",
      "javascript:alert(1)",
      "https://",
      "https://a b.test",
    ])
      expect(
        validateBrand({ ...brand, website_url: url })["website_url"],
      ).toBeTruthy();
    expect(
      validateBrand({ ...brand, website_url: "https://www.knipex.com/en" }),
    ).toEqual({});
    expect(
      validateBrand({ ...brand, sort_order: "10000" })["sort_order"],
    ).toBeTruthy();
    expect(
      validateBrand({ ...brand, sort_order: "-1" })["sort_order"],
    ).toBeTruthy();
  });

  it("sniffs logo types from content", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(
      sniffLogoType(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("image/png");
    expect(
      sniffLogoType(
        bytes(
          '<?xml version="1.0"?>\n<!-- logo -->\n<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        ),
      ),
    ).toBe("image/svg+xml");
    expect(sniffLogoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    expect(sniffLogoType(bytes("<html><svg></svg></html>"))).toBeNull();
    expect(checkLogoFile({ type: "image/svg+xml", size: 10 })).toBeNull();
    expect(checkLogoFile({ type: "image/gif", size: 10 })).toBe("logo_type");
    expect(checkLogoFile({ type: "image/png", size: 0 })).toBe("image_empty");
  });

  it("rejects SVG logos with scripts, handlers, embedded content or external links", () => {
    expect(
      checkSvgLogo(
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1" fill="#e30613"/><use href="#a"/></svg>',
      ),
    ).toBe(true);
    for (const bad of [
      "<svg><script>alert(1)</script></svg>",
      '<svg onload="alert(1)"></svg>',
      "<svg><foreignObject><div/></foreignObject></svg>",
      '<svg><a href="javascript:alert(1)">x</a></svg>',
      '<svg><image href="https://tracker.example/x.png"/></svg>',
      '<svg><image xlink:href="data:image/png;base64,AAAA"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg></svg>',
    ])
      expect(checkSvgLogo(bad)).toBe(false);
  });

  it("builds logo paths from ids only", () => {
    expect(
      logoObjectPath(
        BRAND_PLAIN_ID,
        "image/svg+xml",
        "0b1c2d3e-aaaa-4bbb-8ccc-000000000001",
      ),
    ).toBe(`brands/${BRAND_PLAIN_ID}/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg`);
    expect(() => logoObjectPath("../x", "image/png", BRAND_PLAIN_ID)).toThrow();
  });

  it("maps the database brand errors", () => {
    expect(
      toCatalogError({ message: "brand_has_sub_brands", code: "P0001" }).code,
    ).toBe("brand_has_sub_brands");
    expect(
      toCatalogError({ message: "brand_parent_too_deep", code: "P0001" }).code,
    ).toBe("brand_parent_too_deep");
  });
});

// ------------------------------------------------------------------ bulk photos by reference

describe("bulk photo upload by reference", () => {
  const rows = [
    { id: "p-tg2k", slug: "bessey-tg-2k", skus: ["TG10-2K", "TG12-2K"] },
    { id: "p-tg", slug: "bessey-tg", skus: ["TG10"] },
    { id: "p-d52", slug: "bessey-d52-2", skus: ["D52-2"] },
    { id: "p-a", slug: "brand-a-xm", skus: ["XM1"] },
    { id: "p-b", slug: "brand-b-xm", skus: ["XM2"] },
  ];
  it("matches file names to products by URL ending or SKU", () => {
    expect(matchImageFile("TG-2K.jpg", rows)).toEqual({
      kind: "match",
      productId: "p-tg2k",
      extra: false,
    });
    expect(matchImageFile("TG.jpg", rows)).toEqual({
      kind: "match",
      productId: "p-tg",
      extra: false,
    });
    expect(matchImageFile("tg12-2k.JPG", rows)).toEqual({
      kind: "match",
      productId: "p-tg2k",
      extra: false,
    });
    expect(matchImageFile("TG-2K-2.jpg", rows)).toEqual({
      kind: "match",
      productId: "p-tg2k",
      extra: true,
    });
    expect(matchImageFile("TG-2K_3.webp", rows)).toEqual({
      kind: "match",
      productId: "p-tg2k",
      extra: true,
    });
    // A reference that itself ends in "-2" is matched as is, not as a second photo.
    expect(matchImageFile("D52-2.jpg", rows)).toEqual({
      kind: "match",
      productId: "p-d52",
      extra: false,
    });
    expect(matchImageFile("XM.jpg", rows)).toEqual({
      kind: "ambiguous",
      productIds: ["p-a", "p-b"],
    });
    expect(matchImageFile("unknown.jpg", rows)).toEqual({ kind: "none" });
  });

  it("previews matches, skips products with photos, and uploads the rest", async () => {
    const withPhotos = {
      ...archivedRow,
      slug: "test-only-archived",
      image_count: 1,
    };
    const api = catalogApi({
      listProducts: vi.fn(async () => [
        { ...listRow, image_count: 0 },
        withPhotos,
      ]),
    });
    await render(
      <AdminPage api={ordersApi("catalog_manager")} catalogApi={api} />,
      staffUser,
    );
    await click(buttonNamed("Upload photos by reference"));
    const element = field<HTMLInputElement>("bulk-images");
    const files = [
      new File(
        [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
        "TEST-ONLY-GLV.png",
        { type: "image/png" },
      ),
      new File(
        [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
        "TEST-ONLY-GLV-2.png",
        { type: "image/png" },
      ),
      new File(
        [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
        "test-only-archived.png",
        { type: "image/png" },
      ),
      new File(["x"], "nobody.png", { type: "image/png" }),
    ];
    Object.defineProperty(element, "files", {
      value: files,
      configurable: true,
    });
    await act(async () => {
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
    expect(container.textContent).toContain("4 files: 2 to upload, 2 skipped.");
    expect(
      container.querySelector('[data-file="test-only-archived.png"]')
        ?.textContent,
    ).toContain("Already has photos");
    expect(
      container.querySelector('[data-file="nobody.png"]')?.textContent,
    ).toContain("No product with this reference.");
    await click(buttonNamed("Upload 2 photos"));
    expect(api.uploadImage).toHaveBeenCalledTimes(2);
    expect(api.uploadImage).toHaveBeenCalledWith(PRODUCT_ID, files[0]);
    expect(api.uploadImage).toHaveBeenCalledWith(PRODUCT_ID, files[1]);
    expect(container.textContent).toContain("Done: 2 uploaded, 0 failed.");
  });
});

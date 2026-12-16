import { supabase } from "@/features/auth/client";
import { createSupabaseCatalog } from "./supabaseCatalog";
import { searchProducts } from "./search";

export type Lang = "en" | "ar";
export type Localized = Record<Lang, string>;
export type StockBand = "in_stock" | "low_stock" | "out_of_stock";
export type Product = {
  /** URL id: the product slug. */
  id: string;
  /** Variant ordered at checkout. Null for demo fixtures, which cannot be ordered. */
  variantId: string | null;
  source: "live" | "demo";
  sku: string;
  name: Localized;
  category: number;
  subcategory: number;
  price: number;
  /** Public availability band. The live catalog never exposes exact stock. */
  availability: StockBand;
  /** Exact units, known only for demo fixtures. */
  stockCount: number | null;
  /** Cart quantity bounds. The server re-checks stock and minimums at checkout. */
  minQuantity: number;
  maxQuantity: number;
  /** Brand display name ("" when the product has no public brand). */
  brand: string;
  /** Brand slug, for the brand filter and brand links. */
  brandSlug: string | null;
  /** Slug of the brand's parent brand (e.g. "henkel" for LOCTITE), if any. */
  brandParentSlug: string | null;
  specs: Array<{ label: Localized; value: Localized }>;
  /** Product photos, primary first. Empty when none were uploaded. */
  images: Array<{ url: string; alt: Localized }>;
  /** Every public reference (size/variant) of the product, default first. */
  references: Array<{ sku: string; price: number; availability: StockBand }>;
};
/**
 * Prices at or below this are placeholders entered while the real price is unknown (the owner
 * uses 0.100 LYD). Such products show "Price on request" and cannot be added to the cart.
 */
export const PLACEHOLDER_PRICE_MAX = 0.1;
export const isPriceOnRequest = (p: Pick<Product, "price">) =>
  p.price <= PLACEHOLDER_PRICE_MAX;
export const isAvailable = (p: Pick<Product, "availability" | "price">) =>
  p.availability !== "out_of_stock" && !isPriceOnRequest(p);
export function bandFor(stock: number): StockBand {
  return stock <= 0 ? "out_of_stock" : stock <= 10 ? "low_stock" : "in_stock";
}
export type CatalogQuery = {
  q?: string;
  category?: number;
  subcategory?: number;
  sort?: string;
  inStock?: boolean;
  /** Brand slug. A parent brand also matches the products of its sub-brands. */
  brand?: string;
};
export const products: Product[] = [
  [
    "safety-helmet",
    "Safety helmet EN397",
    "خوذة سلامة EN397",
    3,
    0,
    45,
    120,
    "SafePro",
  ],
  [
    "cordless-drill",
    "Cordless drill 18V",
    "مثقاب لاسلكي 18 فولت",
    7,
    1,
    389,
    24,
    "Master Tools",
  ],
  [
    "steel-shelving",
    "Steel shelving 5 levels",
    "رف معدني 5 طوابق",
    5,
    0,
    620,
    16,
    "StoreMax",
  ],
  [
    "pallet-truck",
    "Pallet truck 2.5T",
    "رافعة منصات 2.5 طن",
    5,
    3,
    1150,
    8,
    "LiftPro",
  ],
  [
    "digital-caliper",
    "Digital caliper 150 mm",
    "قدمة قياس رقمية 150 مم",
    0,
    0,
    125,
    32,
    "Precision",
  ],
  [
    "pressure-gauge",
    "Pressure gauge 0–10 bar",
    "مقياس ضغط 0–10 بار",
    0,
    1,
    85,
    45,
    "Precision",
  ],
  [
    "transfer-pump",
    "Fluid transfer pump 750W",
    "مضخة نقل سوائل 750 واط",
    1,
    0,
    540,
    12,
    "FlowTech",
  ],
  [
    "industrial-hose",
    "Reinforced hose 20 m",
    "خرطوم مقوى 20 متر",
    1,
    1,
    160,
    30,
    "FlowTech",
  ],
  [
    "proximity-sensor",
    "Inductive proximity sensor",
    "حساس تقارب حثي",
    2,
    0,
    95,
    28,
    "Voltix",
  ],
  [
    "electric-motor",
    "Electric motor 1.5 kW",
    "محرك كهربائي 1.5 كيلوواط",
    2,
    1,
    780,
    6,
    "Voltix",
  ],
  [
    "work-gloves",
    "Cut-resistant work gloves",
    "قفازات عمل مقاومة للقطع",
    3,
    1,
    28,
    200,
    "SafePro",
  ],
  [
    "safety-boots",
    "Steel-toe safety boots",
    "حذاء سلامة بمقدمة فولاذية",
    3,
    2,
    145,
    48,
    "SafePro",
  ],
  [
    "grease",
    "Multi-purpose grease 1 kg",
    "شحم متعدد الأغراض 1 كغ",
    4,
    0,
    55,
    60,
    "ProCare",
  ],
  [
    "degreaser",
    "Industrial degreaser 5 L",
    "مزيل شحوم صناعي 5 لتر",
    4,
    1,
    78,
    0,
    "ProCare",
  ],
  [
    "bearing",
    "Deep groove ball bearing 6205",
    "محمل كروي 6205",
    6,
    0,
    35,
    90,
    "MotionPro",
  ],
  [
    "drive-belt",
    "Industrial V-belt A42",
    "سير نقل حركة صناعي A42",
    6,
    1,
    42,
    55,
    "MotionPro",
  ],
  [
    "spanner-set",
    "Combination spanner set, 12 pieces",
    "طقم مفاتيح ربط، 12 قطعة",
    7,
    0,
    195,
    20,
    "Master Tools",
  ],
  [
    "workbench",
    "Heavy-duty workbench 150 cm",
    "طاولة عمل شديدة التحمل 150 سم",
    5,
    2,
    890,
    4,
    "StoreMax",
  ],
].map((row, index) => {
  const [id, en, ar, category, subcategory, price, stock, brand] = row as [
    string,
    string,
    string,
    number,
    number,
    number,
    number,
    string,
  ];
  return {
    id,
    variantId: null,
    source: "demo" as const,
    name: { en, ar },
    category,
    subcategory,
    price,
    availability: bandFor(stock),
    stockCount: stock,
    minQuantity: 1,
    maxQuantity: stock,
    brand,
    brandSlug: brandSlugOf(brand),
    brandParentSlug: null,
    images: [],
    references: [
      {
        sku: `MIS-${String(index + 1).padStart(4, "0")}`,
        price,
        availability: bandFor(stock),
      },
    ],
    sku: `MIS-${String(index + 1).padStart(4, "0")}`,
    specs: [
      {
        label: { en: "Application", ar: "الاستخدام" },
        value: {
          en: "Professional / industrial use",
          ar: "للاستخدام المهني والصناعي",
        },
      },
      {
        label: { en: "Condition", ar: "الحالة" },
        value: { en: "New", ar: "جديد" },
      },
    ],
  };
});

/** URL slug for a brand name, matching the database slug rule ([a-z0-9] words joined by "-"). */
export function brandSlugOf(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function filterProducts(
  items: Product[],
  query: CatalogQuery,
): Product[] {
  const filtered = items.filter(
    (p) =>
      (query.category === undefined || p.category === query.category) &&
      (query.subcategory === undefined ||
        p.subcategory === query.subcategory) &&
      (!query.inStock || isAvailable(p)) &&
      (query.brand === undefined ||
        p.brandSlug === query.brand ||
        p.brandParentSlug === query.brand),
  );
  // Matching ignores case, accents and Arabic letter variants; results come most relevant first.
  const result = query.q ? searchProducts(filtered, query.q) : filtered;
  if (query.sort === "price-asc") result.sort((a, b) => a.price - b.price);
  if (query.sort === "price-desc") result.sort((a, b) => b.price - a.price);
  return result;
}

// UI code consumes the service interface, never the fixture array. Prices and stock are
// always re-validated server-side by public.place_order().
export interface CatalogService {
  list(query: CatalogQuery): Promise<Product[]>;
  get(id: string): Promise<Product | null>;
}
export const fixtureCatalogService: CatalogService = {
  list: async (query) => filterProducts(products, query),
  get: async (id) => products.find((p) => p.id === id) ?? null,
};

export const emptyCatalogService: CatalogService = {
  list: async () => [],
  get: async () => null,
};

/**
 * Where the storefront catalog comes from: the live Supabase catalog when the client is
 * configured; the demo fixtures only in local development; otherwise an empty catalog
 * (production never shows sample products as if they were real).
 */
export const catalogSource: "live" | "demo" | "none" = supabase
  ? "live"
  : import.meta.env.DEV
    ? "demo"
    : "none";

export const catalogService: CatalogService = supabase
  ? createSupabaseCatalog(supabase, filterProducts)
  : catalogSource === "demo"
    ? fixtureCatalogService
    : emptyCatalogService;

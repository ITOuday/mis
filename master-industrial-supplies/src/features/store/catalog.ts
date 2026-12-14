import { T } from "./translations";

export type Lang = "en" | "ar";
export type Localized = Record<Lang, string>;
export type Product = {
  id: string;
  sku: string;
  name: Localized;
  category: number;
  subcategory: number;
  price: number;
  stock: number;
  brand: string;
  specs: Record<string, Localized>;
};
export type CatalogQuery = {
  q?: string;
  category?: number;
  subcategory?: number;
  sort?: string;
  inStock?: boolean;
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
    name: { en, ar },
    category,
    subcategory,
    price,
    stock,
    brand,
    sku: `MIS-${String(index + 1).padStart(4, "0")}`,
    specs: {
      supply: {
        en: "Professional / industrial use",
        ar: "للاستخدام المهني والصناعي",
      },
      condition: { en: "New", ar: "جديد" },
    },
  };
});

export function filterProducts(
  items: Product[],
  query: CatalogQuery,
): Product[] {
  const q = query.q?.trim().toLocaleLowerCase() ?? "";
  const result = items.filter(
    (p) =>
      (query.category === undefined || p.category === query.category) &&
      (query.subcategory === undefined ||
        p.subcategory === query.subcategory) &&
      (!query.inStock || p.stock > 0) &&
      (!q ||
        [
          p.name.en,
          p.name.ar,
          p.sku,
          p.brand,
          T.en.catList[p.category],
          T.ar.catList[p.category],
        ].some((v) => v?.toLocaleLowerCase().includes(q))),
  );
  if (query.sort === "price-asc") result.sort((a, b) => a.price - b.price);
  if (query.sort === "price-desc") result.sort((a, b) => b.price - a.price);
  return result;
}

// Replace this adapter with HTTP calls when a backend is available. UI code consumes
// the service interface, never the fixture array. Prices/stock must be revalidated server-side.
export interface CatalogService {
  list(query: CatalogQuery): Promise<Product[]>;
  get(id: string): Promise<Product | null>;
}
export const catalogService: CatalogService = {
  list: async (query) => filterProducts(products, query),
  get: async (id) => products.find((p) => p.id === id) ?? null,
};

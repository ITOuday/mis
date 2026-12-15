import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { CatalogService, Product } from "./catalog";

// Reads the live catalog. Row level security returns only public products and variants to
// customers; staff can read drafts, so the storefront filters on is_public explicitly.
const productSelect =
  "id, slug, name_en, name_ar, specs, is_public, brand:brands(name), category:categories!products_category_fk(legacy_index), variants:product_variants(id, sku, price_lyd, stock_status, min_order_qty, is_default, is_public)";

const localizedText = z.string().trim().min(1);
const specSchema = z
  .object({
    label_en: localizedText,
    label_ar: localizedText.optional(),
    value_en: localizedText,
    value_ar: localizedText.optional(),
  })
  .transform((spec) => ({
    label: { en: spec.label_en, ar: spec.label_ar ?? spec.label_en },
    value: { en: spec.value_en, ar: spec.value_ar ?? spec.value_en },
  }));

const variantSchema = z.object({
  id: z.string().uuid(),
  sku: z.string().min(1),
  price_lyd: z.coerce.number().nonnegative(),
  stock_status: z.enum(["in_stock", "low_stock", "out_of_stock"]),
  min_order_qty: z.number().int().positive(),
  is_default: z.boolean(),
  is_public: z.boolean(),
});

const productRowSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name_en: z.string().min(1),
  name_ar: z.string().min(1),
  specs: z.array(z.unknown()).catch([]),
  is_public: z.boolean(),
  brand: z.object({ name: z.string() }).nullable(),
  category: z.object({ legacy_index: z.string().nullable() }).nullable(),
  variants: z.array(variantSchema),
});

/** Maps one database row to the storefront Product, or null if it cannot be sold. */
export function mapProductRow(row: unknown): Product | null {
  const parsed = productRowSchema.safeParse(row);
  if (!parsed.success || !parsed.data.is_public) return null;
  const p = parsed.data;
  const variants = p.variants.filter((v) => v.is_public);
  const variant = variants.find((v) => v.is_default) ?? variants[0];
  const match = /^(\d+)\.(\d+)$/.exec(p.category?.legacy_index ?? "");
  if (!variant || !match) return null;
  return {
    id: p.slug,
    variantId: variant.id,
    source: "live",
    sku: variant.sku,
    name: { en: p.name_en, ar: p.name_ar },
    category: Number(match[1]),
    subcategory: Number(match[2]),
    price: variant.price_lyd,
    availability: variant.stock_status,
    stockCount: null,
    minQuantity: variant.min_order_qty,
    maxQuantity: variant.stock_status === "out_of_stock" ? 0 : 999,
    brand: p.brand?.name ?? "",
    specs: p.specs.flatMap((spec) => {
      const result = specSchema.safeParse(spec);
      return result.success ? [result.data] : [];
    }),
  };
}

export function createSupabaseCatalog(
  client: SupabaseClient,
  filter: (
    items: Product[],
    query: Parameters<CatalogService["list"]>[0],
  ) => Product[],
): CatalogService {
  return {
    async list(query) {
      const { data, error } = await client
        .from("products")
        .select(productSelect)
        .eq("is_public", true)
        .order("name_en")
        .limit(500);
      if (error) throw new Error(error.message);
      return filter(
        (data ?? []).flatMap((row) => mapProductRow(row) ?? []),
        query,
      );
    },
    async get(id) {
      const { data, error } = await client
        .from("products")
        .select(productSelect)
        .eq("is_public", true)
        .eq("slug", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapProductRow(data) : null;
    },
  };
}

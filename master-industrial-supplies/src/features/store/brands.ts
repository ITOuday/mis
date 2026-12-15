import type { SupabaseClient } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/features/auth/client";
import {
  brandSlugOf,
  catalogSource,
  products,
  type Localized,
} from "./catalog";

// Brands shown on the storefront. Row level security returns only active brands to customers;
// staff can also read archived ones, so the storefront filters on is_active explicitly.
// Logos are official brand files uploaded by staff to the public `brand-logos` bucket and are
// shown unaltered, only to indicate that MIS sells the brand.

export const LOGO_BUCKET = "brand-logos";

export type Brand = {
  id: string;
  slug: string;
  name: Localized;
  logoUrl: string | null;
  website: string | null;
  parentId: string | null;
  sortOrder: number;
};

/** A top-level brand with its sub-brands (e.g. Henkel with LOCTITE, BONDERITE, TEROSON). */
export type BrandGroup = Brand & { children: Brand[] };

export interface BrandService {
  list(): Promise<Brand[]>;
}

const brandRowSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  name_ar: z.string().nullable(),
  logo_path: z.string().nullable(),
  website_url: z.string().nullable(),
  parent_id: z.string().uuid().nullable(),
  sort_order: z.number().int(),
  is_active: z.boolean(),
});

const byOrder = (a: Brand, b: Brand) =>
  a.sortOrder - b.sortOrder || a.name.en.localeCompare(b.name.en);

/** Maps a database row to a storefront Brand, or null if it is not public. */
export function mapBrandRow(
  row: unknown,
  logoUrl: (path: string) => string,
): Brand | null {
  const parsed = brandRowSchema.safeParse(row);
  if (!parsed.success || !parsed.data.is_active) return null;
  const b = parsed.data;
  return {
    id: b.id,
    slug: b.slug,
    name: { en: b.name, ar: b.name_ar ?? b.name },
    logoUrl: b.logo_path ? logoUrl(b.logo_path) : null,
    website: b.website_url,
    parentId: b.parent_id,
    sortOrder: b.sort_order,
  };
}

/** Groups brands under their parents. A sub-brand whose parent is not public stands alone. */
export function groupBrands(brands: Brand[]): BrandGroup[] {
  const ids = new Set(brands.map((b) => b.id));
  const top = brands.filter((b) => !b.parentId || !ids.has(b.parentId));
  return [...top].sort(byOrder).map((b) => ({
    ...b,
    children: brands.filter((c) => c.parentId === b.id).sort(byOrder),
  }));
}

export function createSupabaseBrands(client: SupabaseClient): BrandService {
  const logoUrl = (path: string) =>
    client.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  return {
    async list() {
      const { data, error } = await client
        .from("brands")
        .select(
          "id, slug, name, name_ar, logo_path, website_url, parent_id, sort_order, is_active",
        )
        .eq("is_active", true)
        .order("sort_order")
        .order("name")
        .limit(1000);
      if (error) throw new Error(error.message);
      return (data ?? [])
        .flatMap((row) => mapBrandRow(row, logoUrl) ?? [])
        .sort(byOrder);
    },
  };
}

/** Local development only: the demo products' brand names, without logos. */
export const fixtureBrandService: BrandService = {
  list: async () =>
    [...new Set(products.map((p) => p.brand))].sort().map((name, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      slug: brandSlugOf(name),
      name: { en: name, ar: name },
      logoUrl: null,
      website: null,
      parentId: null,
      sortOrder: index,
    })),
};

export const brandService: BrandService = supabase
  ? createSupabaseBrands(supabase)
  : catalogSource === "demo"
    ? fixtureBrandService
    : { list: async () => [] };

export function useBrands() {
  return useQuery({
    queryKey: ["brands"],
    queryFn: () => brandService.list(),
    staleTime: 5 * 60 * 1000,
  });
}

export const brandHref = (slug: string) =>
  `/shop?brand=${encodeURIComponent(slug)}`;

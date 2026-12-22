import { newUuid } from "@/lib/uuid";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checkImageFile,
  checkLogoFile,
  checkSvgLogo,
  formatPriceInput,
  logoObjectPath,
  type BrandInput,
  imageObjectPath,
  normalizeSku,
  slugify,
  sniffImageType,
  sniffLogoType,
  type ProductInput,
  type SpecRow,
  type VariantInput,
} from "./validation";

// Browser-side access for staff catalog management. Authorization is enforced by the database
// (RLS, column grants, adjust_stock() and Storage policies); this module only calls it.

export type ProductStatus = "draft" | "active" | "archived";
export type StockBand = "in_stock" | "low_stock" | "out_of_stock";

export type CategoryOption = {
  id: string;
  kind: "department" | "subcategory";
  parent_id: string | null;
  name_en: string;
  name_ar: string;
  is_public: boolean;
  sort_order: number;
};
export type BrandOption = {
  id: string;
  name: string;
  name_ar: string | null;
  is_active: boolean;
};
/** A brand as staff manage it (including archived brands). */
export type BrandRecord = {
  id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  is_active: boolean;
  parent_id: string | null;
  logo_path: string | null;
  logo_url: string | null;
  website_url: string | null;
  sort_order: number;
};
export type Inventory = {
  on_hand: number;
  reserved: number;
  low_stock_threshold: number | null;
};
export type VariantRecord = {
  id: string;
  sku: string;
  price_lyd: string;
  min_order_qty: number;
  unit: string;
  is_default: boolean;
  is_active: boolean;
  stock_status: StockBand;
  inventory: Inventory | null;
};
export type MediaRecord = {
  id: string;
  object_path: string;
  mime_type: string;
  sort_order: number;
  is_primary: boolean;
  url: string | null;
};
export type ProductRecord = ProductInput & {
  id: string;
  status: ProductStatus;
  published_at: string | null;
  variants: VariantRecord[];
  media: MediaRecord[];
};
export type ProductListRow = {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  status: ProductStatus;
  category_id: string;
  brand: string | null;
  skus: string[];
  default_sku: string | null;
  default_price: string | null;
  on_hand: number | null;
  updated_at: string;
  /** Number of product photos (not variant photos). */
  image_count?: number;
};
export type StockResult = {
  on_hand: number;
  reserved: number;
  low_stock_threshold: number | null;
  stock_status: StockBand;
  changed: boolean;
};

export type CatalogErrorCode =
  | "not_authorized"
  | "not_authenticated"
  | "duplicate_sku"
  | "duplicate_slug"
  | "duplicate_brand"
  | "invalid_status_transition"
  | "publish_requires_default_variant"
  | "reason_required"
  | "invalid_quantity"
  | "stock_changed"
  | "below_reserved"
  | "variant_not_found"
  | "media_not_found"
  | "invalid_media_order"
  | "brand_parent_too_deep"
  | "brand_has_sub_brands"
  | "brand_parent_not_found"
  | "logo_type"
  | "logo_too_large"
  | "logo_unsafe"
  | "image_type"
  | "image_too_large"
  | "image_empty"
  | "image_unreadable"
  | "upload_failed"
  | "invalid_input"
  | "not_found"
  | "network"
  | "unknown";

const serverCodes = new Set<string>([
  "not_authorized",
  "not_authenticated",
  "invalid_status_transition",
  "publish_requires_default_variant",
  "reason_required",
  "invalid_quantity",
  "stock_changed",
  "below_reserved",
  "variant_not_found",
  "media_not_found",
  "invalid_media_order",
  "brand_parent_too_deep",
  "brand_has_sub_brands",
  "brand_parent_not_found",
]);

export class CatalogError extends Error {
  constructor(readonly code: CatalogErrorCode) {
    super(code);
    this.name = "CatalogError";
  }
}

export function toCatalogError(error: unknown): CatalogError {
  if (error instanceof CatalogError) return error;
  const record =
    error && typeof error === "object"
      ? (error as Record<string, unknown>)
      : {};
  const message =
    typeof record["message"] === "string" ? record["message"] : "";
  const code = typeof record["code"] === "string" ? record["code"] : "";
  if (serverCodes.has(message))
    return new CatalogError(message as CatalogErrorCode);
  if (code === "23505") {
    if (/sku/i.test(message)) return new CatalogError("duplicate_sku");
    if (/brands/i.test(message)) return new CatalogError("duplicate_brand");
    if (/slug/i.test(message)) return new CatalogError("duplicate_slug");
  }
  if (code === "42501" || /row-level security|permission denied/i.test(message))
    return new CatalogError("not_authorized");
  if (code === "23514" || code === "22P02" || code === "23503")
    return new CatalogError("invalid_input");
  if (/fetch|network/i.test(message)) return new CatalogError("network");
  return new CatalogError("unknown");
}

/** Staff role of the signed-in user (UX only; every action is re-checked on the server). */
export type StaffRole = "admin" | "catalog_manager";

export type CatalogAdminApi = {
  listCategories: () => Promise<CategoryOption[]>;
  listBrands: () => Promise<BrandOption[]>;
  createBrand: (input: {
    name: string;
    name_ar: string;
  }) => Promise<BrandOption>;
  listProducts: (filter: {
    status?: ProductStatus;
    categoryId?: string;
  }) => Promise<ProductListRow[]>;
  getProduct: (id: string) => Promise<ProductRecord | null>;
  createProduct: (input: ProductInput) => Promise<string>;
  updateProduct: (id: string, input: ProductInput) => Promise<void>;
  setStatus: (id: string, status: ProductStatus) => Promise<void>;
  createVariant: (productId: string, input: VariantInput) => Promise<void>;
  updateVariant: (variantId: string, input: VariantInput) => Promise<void>;
  adjustStock: (input: {
    variantId: string;
    onHand: number;
    threshold: number | null;
    reason: string;
    expectedOnHand: number;
  }) => Promise<StockResult>;
  uploadImage: (productId: string, file: File) => Promise<void>;
  reorderImages: (productId: string, mediaIds: string[]) => Promise<void>;
  setPrimaryImage: (mediaId: string) => Promise<void>;
  deleteImage: (productId: string, media: MediaRecord) => Promise<void>;
  listBrandRecords: () => Promise<BrandRecord[]>;
  /** Creates a brand (id null) or updates one. Returns the brand id. */
  saveBrand: (id: string | null, input: BrandInput) => Promise<string>;
  setBrandActive: (id: string, active: boolean) => Promise<void>;
  uploadBrandLogo: (brand: BrandRecord, file: File) => Promise<void>;
  removeBrandLogo: (brand: BrandRecord) => Promise<void>;
};

const BUCKET = "product-images";
const LOGO_BUCKET = "brand-logos";
const brandColumnsSelect =
  "id, slug, name, name_ar, is_active, parent_id, logo_path, website_url, sort_order";

const one = <T>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

const nullable = (value: string) => {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

function productColumns(input: ProductInput) {
  return {
    slug: input.slug.trim(),
    name_en: input.name_en.trim(),
    name_ar: input.name_ar.trim(),
    summary_en: nullable(input.summary_en),
    summary_ar: nullable(input.summary_ar),
    description_en: nullable(input.description_en),
    description_ar: nullable(input.description_ar),
    category_id: input.category_id,
    brand_id: input.brand_id || null,
    specs: input.specs.map((s) => ({
      label_en: s.label_en.trim(),
      label_ar: s.label_ar.trim(),
      value_en: s.value_en.trim(),
      value_ar: s.value_ar.trim(),
    })),
  };
}

function variantColumns(input: VariantInput) {
  return {
    sku: normalizeSku(input.sku),
    price_lyd: input.price_lyd.trim(),
    min_order_qty: Number(input.min_order_qty.trim()),
    unit: input.unit.trim(),
    is_active: input.is_active,
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

function toSpecs(value: unknown): SpecRow[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const s = (raw ?? {}) as Record<string, unknown>;
    return {
      label_en: str(s["label_en"]),
      label_ar: str(s["label_ar"]),
      value_en: str(s["value_en"]),
      value_ar: str(s["value_ar"]),
    };
  });
}

async function readImage(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes.subarray(0, 16));
  if (!type || type !== file.type) throw new CatalogError("image_type");
  let width = 0;
  let height = 0;
  try {
    const bitmap = await createImageBitmap(file);
    width = bitmap.width;
    height = bitmap.height;
    bitmap.close();
  } catch {
    throw new CatalogError("image_unreadable");
  }
  if (!width || !height) throw new CatalogError("image_unreadable");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { type, width, height, sha256 };
}

function brandColumns(input: BrandInput) {
  return {
    name: input.name.trim(),
    name_ar: nullable(input.name_ar),
    parent_id: input.parent_id || null,
    website_url: nullable(input.website_url),
    sort_order: Number(input.sort_order.trim() || "0"),
  };
}

export function supabaseCatalogAdminApi(
  client: SupabaseClient,
): CatalogAdminApi {
  async function run<T>(
    promise: PromiseLike<{ data: T; error: unknown }>,
  ): Promise<T> {
    let result;
    try {
      result = await promise;
    } catch (error) {
      throw toCatalogError(error);
    }
    if (result.error) throw toCatalogError(result.error);
    return result.data;
  }
  async function isPublic(table: "categories" | "products", id: string) {
    const row = await run(
      client.from(table).select("is_public").eq("id", id).maybeSingle(),
    );
    if (!row) throw new CatalogError("not_found");
    return (row as { is_public: boolean }).is_public;
  }

  return {
    async listCategories() {
      const rows = await run(
        client
          .from("categories")
          .select(
            "id, kind, parent_id, name_en, name_ar, is_public, sort_order",
          )
          .order("sort_order"),
      );
      return (rows ?? []) as CategoryOption[];
    },
    async listBrands() {
      const rows = await run(
        client
          .from("brands")
          .select("id, name, name_ar, is_active")
          .order("name"),
      );
      return (rows ?? []) as BrandOption[];
    },
    async createBrand({ name, name_ar }) {
      const base = name.trim();
      const row = await run(
        client
          .from("brands")
          .insert({
            name: base,
            name_ar: nullable(name_ar),
            slug: slugify(base) || "brand",
          })
          .select("id, name, name_ar, is_active")
          .single(),
      );
      return row as BrandOption;
    },
    async listProducts({ status, categoryId }) {
      let query = client
        .from("products")
        .select(
          "id, slug, name_en, name_ar, status, category_id, updated_at, brand:brands(name), variants:product_variants(sku, price_lyd, is_default, inventory:inventory_levels(on_hand)), media:product_media(kind, variant_id)",
        )
        .order("updated_at", { ascending: false })
        .limit(1000);
      if (status) query = query.eq("status", status);
      if (categoryId) query = query.eq("category_id", categoryId);
      const rows = (await run(query)) as unknown as Array<
        Record<string, unknown>
      >;
      return (rows ?? []).map((row) => {
        const variants = (row["variants"] ?? []) as Array<{
          sku: string;
          price_lyd: string | number;
          is_default: boolean;
          inventory: { on_hand: number } | { on_hand: number }[] | null;
        }>;
        const def = variants.find((v) => v.is_default) ?? variants[0];
        const levels = variants.flatMap((v) => one(v.inventory) ?? []);
        return {
          id: str(row["id"]),
          slug: str(row["slug"]),
          name_en: str(row["name_en"]),
          name_ar: str(row["name_ar"]),
          status: row["status"] as ProductStatus,
          category_id: str(row["category_id"]),
          updated_at: str(row["updated_at"]),
          brand: one(row["brand"] as { name: string } | null)?.name ?? null,
          image_count: (
            (row["media"] ?? []) as Array<{
              kind: string;
              variant_id: string | null;
            }>
          ).filter((m) => m.kind === "image" && m.variant_id === null).length,
          skus: variants.map((v) => v.sku),
          default_sku: def?.sku ?? null,
          default_price: def ? formatPriceInput(def.price_lyd) : null,
          on_hand: levels.length
            ? levels.reduce((n, l) => n + l.on_hand, 0)
            : null,
        };
      });
    },
    async getProduct(id) {
      const row = (await run(
        client
          .from("products")
          .select(
            "id, slug, name_en, name_ar, summary_en, summary_ar, description_en, description_ar, category_id, brand_id, specs, status, published_at, variants:product_variants(id, sku, price_lyd, min_order_qty, unit, is_default, is_active, stock_status, created_at, inventory:inventory_levels(on_hand, reserved, low_stock_threshold)), media:product_media(id, kind, variant_id, object_path, mime_type, sort_order, is_primary)",
          )
          .eq("id", id)
          .maybeSingle(),
      )) as Record<string, unknown> | null;
      if (!row) return null;
      const variants = (
        (row["variants"] ?? []) as Array<Record<string, unknown>>
      )
        .sort((a, b) =>
          str(a["created_at"]).localeCompare(str(b["created_at"])),
        )
        .map((v) => ({
          id: str(v["id"]),
          sku: str(v["sku"]),
          price_lyd: formatPriceInput(v["price_lyd"] as string),
          min_order_qty: Number(v["min_order_qty"]),
          unit: str(v["unit"]),
          is_default: v["is_default"] === true,
          is_active: v["is_active"] === true,
          stock_status: v["stock_status"] as StockBand,
          inventory: one(v["inventory"] as Inventory | Inventory[] | null),
        }));
      const images = ((row["media"] ?? []) as Array<Record<string, unknown>>)
        .filter((m) => m["kind"] === "image" && m["variant_id"] == null)
        .sort((a, b) => Number(a["sort_order"]) - Number(b["sort_order"]));
      const paths = images.map((m) => str(m["object_path"]));
      const urls = new Map<string, string>();
      if (paths.length) {
        const { data } = await client.storage
          .from(BUCKET)
          .createSignedUrls(paths, 600);
        for (const item of data ?? [])
          if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
      }
      return {
        id: str(row["id"]),
        slug: str(row["slug"]),
        name_en: str(row["name_en"]),
        name_ar: str(row["name_ar"]),
        summary_en: str(row["summary_en"]),
        summary_ar: str(row["summary_ar"]),
        description_en: str(row["description_en"]),
        description_ar: str(row["description_ar"]),
        category_id: str(row["category_id"]),
        brand_id: (row["brand_id"] as string | null) ?? null,
        specs: toSpecs(row["specs"]),
        status: row["status"] as ProductStatus,
        published_at: (row["published_at"] as string | null) ?? null,
        variants,
        media: images.map((m) => ({
          id: str(m["id"]),
          object_path: str(m["object_path"]),
          mime_type: str(m["mime_type"]),
          sort_order: Number(m["sort_order"]),
          is_primary: m["is_primary"] === true,
          url: urls.get(str(m["object_path"])) ?? null,
        })),
      };
    },
    async createProduct(input) {
      const columns = productColumns(input);
      const row = await run(
        client
          .from("products")
          .insert({
            ...columns,
            category_is_public: await isPublic(
              "categories",
              columns.category_id,
            ),
          })
          .select("id")
          .single(),
      );
      return (row as { id: string }).id;
    },
    async updateProduct(id, input) {
      const columns = productColumns(input);
      const rows = await run(
        client
          .from("products")
          .update({
            ...columns,
            category_is_public: await isPublic(
              "categories",
              columns.category_id,
            ),
          })
          .eq("id", id)
          .select("id"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
    },
    async setStatus(id, status) {
      const rows = await run(
        client.from("products").update({ status }).eq("id", id).select("id"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
    },
    async createVariant(productId, input) {
      const row = await run(
        client
          .from("product_variants")
          .insert({
            ...variantColumns(input),
            product_id: productId,
            product_is_public: await isPublic("products", productId),
          })
          .select("id")
          .single(),
      );
      if (input.is_default)
        await run(
          client.rpc("set_default_variant", {
            p_variant_id: (row as { id: string }).id,
          }),
        );
    },
    async updateVariant(variantId, input) {
      const rows = await run(
        client
          .from("product_variants")
          .update(variantColumns(input))
          .eq("id", variantId)
          .select("id, is_default"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
      const current = rows[0] as { is_default: boolean };
      if (input.is_default && !current.is_default)
        await run(
          client.rpc("set_default_variant", { p_variant_id: variantId }),
        );
    },
    async adjustStock({
      variantId,
      onHand,
      threshold,
      reason,
      expectedOnHand,
    }) {
      const data = (await run(
        client.rpc("adjust_stock", {
          p_variant_id: variantId,
          p_on_hand: onHand,
          p_low_stock_threshold: threshold,
          p_reason: reason.trim(),
          p_expected_on_hand: expectedOnHand,
        }),
      )) as StockResult;
      return data;
    },
    async uploadImage(productId, file) {
      const problem = checkImageFile(file);
      if (problem) throw new CatalogError(problem);
      const { type, width, height, sha256 } = await readImage(file);
      const productIsPublic = await isPublic("products", productId);
      const existing = ((await run(
        client
          .from("product_media")
          .select("sort_order, is_primary")
          .eq("product_id", productId)
          .eq("kind", "image")
          .is("variant_id", null),
      )) ?? []) as Array<{ sort_order: number; is_primary: boolean }>;
      const path = imageObjectPath(productId, type, newUuid());
      const upload = await client.storage
        .from(BUCKET)
        .upload(path, file, { contentType: type, upsert: false });
      if (upload.error) {
        const status = Number(
          (upload.error as { statusCode?: string | number }).statusCode,
        );
        if (status === 413) throw new CatalogError("image_too_large");
        if (status === 415) throw new CatalogError("image_type");
        if (status === 401 || status === 403)
          throw new CatalogError("not_authorized");
        throw new CatalogError("upload_failed");
      }
      try {
        await run(
          client.from("product_media").insert({
            product_id: productId,
            product_is_public: productIsPublic,
            kind: "image",
            bucket_id: BUCKET,
            object_path: path,
            mime_type: type,
            byte_size: file.size,
            width,
            height,
            sha256,
            sort_order: existing.reduce(
              (n, m) => Math.max(n, m.sort_order + 1),
              0,
            ),
            is_primary: !existing.some((m) => m.is_primary),
          }),
        );
      } catch (error) {
        await client.storage.from(BUCKET).remove([path]);
        throw error;
      }
    },
    async reorderImages(productId, mediaIds) {
      await run(
        client.rpc("reorder_product_media", {
          p_product_id: productId,
          p_media_ids: mediaIds,
        }),
      );
    },
    async setPrimaryImage(mediaId) {
      await run(
        client.rpc("set_primary_product_media", { p_media_id: mediaId }),
      );
    },
    async deleteImage(productId, media) {
      const rows = await run(
        client.from("product_media").delete().eq("id", media.id).select("id"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
      // The object can only be removed once no metadata points at it. A failure here leaves an
      // unreferenced private object, which is never served.
      await client.storage.from(BUCKET).remove([media.object_path]);
      if (media.is_primary) {
        const next = (await run(
          client
            .from("product_media")
            .select("id")
            .eq("product_id", productId)
            .eq("kind", "image")
            .is("variant_id", null)
            .order("sort_order")
            .limit(1),
        )) as Array<{ id: string }> | null;
        if (next?.[0])
          await run(
            client.rpc("set_primary_product_media", { p_media_id: next[0].id }),
          );
      }
    },
    async listBrandRecords() {
      const rows = (await run(
        client
          .from("brands")
          .select(brandColumnsSelect)
          .order("sort_order")
          .order("name"),
      )) as Array<Omit<BrandRecord, "logo_url">> | null;
      return (rows ?? []).map((row) => ({
        ...row,
        logo_url: row.logo_path
          ? client.storage.from(LOGO_BUCKET).getPublicUrl(row.logo_path).data
              .publicUrl
          : null,
      }));
    },
    async saveBrand(id, input) {
      const columns = brandColumns(input);
      if (id) {
        const rows = await run(
          client.from("brands").update(columns).eq("id", id).select("id"),
        );
        if (!rows?.length) throw new CatalogError("not_authorized");
        return id;
      }
      const row = await run(
        client
          .from("brands")
          .insert({ ...columns, slug: slugify(columns.name) || "brand" })
          .select("id")
          .single(),
      );
      return (row as { id: string }).id;
    },
    async setBrandActive(id, active) {
      const rows = await run(
        client
          .from("brands")
          .update({ is_active: active })
          .eq("id", id)
          .select("id"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
    },
    async uploadBrandLogo(brand, file) {
      const problem = checkLogoFile(file);
      if (problem) throw new CatalogError(problem);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffLogoType(bytes);
      if (!type || type !== file.type) throw new CatalogError("logo_type");
      if (
        type === "image/svg+xml" &&
        !checkSvgLogo(new TextDecoder().decode(bytes))
      )
        throw new CatalogError("logo_unsafe");
      const path = logoObjectPath(brand.id, type, newUuid());
      const upload = await client.storage
        .from(LOGO_BUCKET)
        .upload(path, file, { contentType: type, upsert: false });
      if (upload.error) {
        const status = Number(
          (upload.error as { statusCode?: string | number }).statusCode,
        );
        if (status === 413) throw new CatalogError("logo_too_large");
        if (status === 415) throw new CatalogError("logo_type");
        if (status === 401 || status === 403)
          throw new CatalogError("not_authorized");
        throw new CatalogError("upload_failed");
      }
      try {
        const rows = await run(
          client
            .from("brands")
            .update({ logo_path: path })
            .eq("id", brand.id)
            .select("id"),
        );
        if (!rows?.length) throw new CatalogError("not_authorized");
      } catch (error) {
        await client.storage.from(LOGO_BUCKET).remove([path]);
        throw error;
      }
      // The previous logo is no longer referenced. If removing it fails, it stays as an unused
      // file that nothing links to.
      if (brand.logo_path)
        await client.storage.from(LOGO_BUCKET).remove([brand.logo_path]);
    },
    async removeBrandLogo(brand) {
      if (!brand.logo_path) return;
      const rows = await run(
        client
          .from("brands")
          .update({ logo_path: null })
          .eq("id", brand.id)
          .select("id"),
      );
      if (!rows?.length) throw new CatalogError("not_authorized");
      await client.storage.from(LOGO_BUCKET).remove([brand.logo_path]);
    },
  };
}

/** UX hint: the signed-in user's active staff role, if any. */
export async function fetchStaffRole(
  client: SupabaseClient,
  userId: string,
): Promise<StaffRole | null> {
  const { data, error } = await client
    .from("staff_members")
    .select("role, is_active")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.is_active !== true) return null;
  return data.role === "admin" || data.role === "catalog_manager"
    ? data.role
    : null;
}

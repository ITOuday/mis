// Client-side checks for the staff catalog forms. They give fast, bilingual feedback only:
// the database re-checks everything (constraints, RLS, grants and adjust_stock()).

export type Message = readonly [en: string, ar: string];
export type Errors<K extends string = string> = Partial<Record<K, Message>>;

export type SpecRow = {
  label_en: string;
  label_ar: string;
  value_en: string;
  value_ar: string;
};

export type ProductInput = {
  slug: string;
  name_en: string;
  name_ar: string;
  summary_en: string;
  summary_ar: string;
  description_en: string;
  description_ar: string;
  category_id: string;
  brand_id: string | null;
  specs: SpecRow[];
};

export type VariantInput = {
  sku: string;
  price_lyd: string;
  min_order_qty: string;
  unit: string;
  is_default: boolean;
  is_active: boolean;
};

export type StockInput = {
  onHand: string;
  threshold: string;
  reason: string;
};

const required: Message = ["Required.", "مطلوب."];
const tooLong = (max: number): Message => [
  `At most ${max} characters.`,
  `بحد أقصى ${max} حرفاً.`,
];

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{0,63}$/;
export const PRICE_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;
export const MAX_SPECS = 50;

/** URL slug from an English name: lowercase ASCII words joined by hyphens. */
export function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export const normalizeSku = (value: string) => value.trim().toUpperCase();

function text(
  errors: Errors,
  key: string,
  value: string,
  max: number,
  isRequired: boolean,
) {
  const trimmed = value.trim();
  if (isRequired && !trimmed) errors[key] = required;
  else if (trimmed.length > max) errors[key] = tooLong(max);
}

export function validateProduct(input: ProductInput): Errors {
  const errors: Errors = {};
  text(errors, "name_en", input.name_en, 200, true);
  text(errors, "name_ar", input.name_ar, 200, true);
  text(errors, "summary_en", input.summary_en, 500, false);
  text(errors, "summary_ar", input.summary_ar, 500, false);
  text(errors, "description_en", input.description_en, 5000, false);
  text(errors, "description_ar", input.description_ar, 5000, false);
  const slug = input.slug.trim();
  if (!slug) errors["slug"] = required;
  else if (slug.length > 80 || !SLUG_PATTERN.test(slug))
    errors["slug"] = [
      "Use lowercase letters, numbers and single hyphens (e.g. safety-helmet-en397).",
      "استخدم أحرفاً إنجليزية صغيرة وأرقاماً وشرطات مفردة (مثل safety-helmet-en397).",
    ];
  if (!input.category_id)
    errors["category_id"] = ["Choose a subcategory.", "اختر فئة فرعية."];
  if (input.specs.length > MAX_SPECS)
    errors["specs"] = [
      `At most ${MAX_SPECS} specifications.`,
      `بحد أقصى ${MAX_SPECS} مواصفة.`,
    ];
  input.specs.forEach((spec, index) => {
    for (const key of ["label_en", "label_ar", "value_en", "value_ar"] as const)
      text(errors, `specs.${index}.${key}`, spec[key], 200, true);
  });
  return errors;
}

export function validateVariant(input: VariantInput): Errors {
  const errors: Errors = {};
  const sku = normalizeSku(input.sku);
  if (!sku) errors["sku"] = required;
  else if (!SKU_PATTERN.test(sku))
    errors["sku"] = [
      "Use up to 64 letters, numbers, dots, hyphens, slashes or underscores.",
      "حتى 64 حرفاً إنجليزياً أو رقماً أو نقطة أو شرطة أو شرطة مائلة أو شرطة سفلية.",
    ];
  const price = input.price_lyd.trim();
  if (!price) errors["price_lyd"] = required;
  else if (!PRICE_PATTERN.test(price))
    errors["price_lyd"] = [
      "Enter a price in LYD with up to 3 decimals (e.g. 12.500).",
      "أدخل السعر بالدينار بحد أقصى 3 خانات عشرية (مثل 12.500).",
    ];
  const moq = input.min_order_qty.trim();
  if (!/^\d{1,6}$/.test(moq) || Number(moq) < 1)
    errors["min_order_qty"] = [
      "Enter a whole number of at least 1.",
      "أدخل عدداً صحيحاً لا يقل عن 1.",
    ];
  text(errors, "unit", input.unit, 30, true);
  if (input.is_default && !input.is_active)
    errors["is_active"] = [
      "The default variant must be active.",
      "يجب أن يكون الصنف الافتراضي نشطاً.",
    ];
  return errors;
}

const wholeNumber = /^\d{1,7}$/;

export function validateStock(input: StockInput, reserved: number): Errors {
  const errors: Errors = {};
  const onHand = input.onHand.trim();
  if (!wholeNumber.test(onHand) || Number(onHand) > 1_000_000)
    errors["onHand"] = [
      "Enter a whole number from 0 to 1,000,000.",
      "أدخل عدداً صحيحاً من 0 إلى 1,000,000.",
    ];
  else if (Number(onHand) < reserved)
    errors["onHand"] = [
      `On-hand cannot be below the ${reserved} units reserved by orders.`,
      `لا يمكن أن تقل الكمية المتوفرة عن ${reserved} وحدة محجوزة للطلبات.`,
    ];
  const threshold = input.threshold.trim();
  if (
    threshold &&
    (!wholeNumber.test(threshold) || Number(threshold) > 1_000_000)
  )
    errors["threshold"] = [
      "Leave empty or enter a whole number.",
      "اتركه فارغاً أو أدخل عدداً صحيحاً.",
    ];
  const reason = input.reason.trim();
  if (reason.length < 3)
    errors["reason"] = [
      "A reason is required (at least 3 characters).",
      "السبب مطلوب (3 أحرف على الأقل).",
    ];
  else if (reason.length > 500) errors["reason"] = tooLong(500);
  return errors;
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_EXTENSION: Record<ImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export type ImageFileError = "image_type" | "image_too_large" | "image_empty";

/** Type and size checks before upload (Storage enforces the same limits). */
export function checkImageFile(file: {
  type: string;
  size: number;
}): ImageFileError | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type))
    return "image_type";
  if (file.size <= 0) return "image_empty";
  if (file.size > MAX_IMAGE_BYTES) return "image_too_large";
  return null;
}

/** Detects JPEG, PNG or WebP from the file's first bytes (the declared type can lie). */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const starts = (sig: number[], offset = 0) =>
    sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8))
    return "image/webp";
  return null;
}

/** Storage object path for a new image. The file name is generated, never taken from the upload. */
export function imageObjectPath(
  productId: string,
  type: ImageType,
  id: string,
) {
  if (!/^[0-9a-f-]{36}$/.test(productId) || !/^[0-9a-f-]{36}$/.test(id))
    throw new Error("invalid id");
  return `products/${productId}/${id}.${IMAGE_EXTENSION[type]}`;
}

/** Formats a stored numeric price with exactly 3 decimals for editing. */
export function formatPriceInput(value: string | number) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(3) : String(value);
}

// ------------------------------------------------------------------ brands

export type BrandInput = {
  name: string;
  name_ar: string;
  parent_id: string | null;
  website_url: string;
  sort_order: string;
};

/** Same rule as the database check: https only, a host name, no spaces. */
export const WEBSITE_PATTERN =
  /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[^\s]*)?$/;

export function validateBrand(input: BrandInput): Errors {
  const errors: Errors = {};
  text(errors, "name", input.name, 100, true);
  if (!errors["name"] && !slugify(input.name))
    errors["name"] = [
      "Use Latin letters or numbers in the name (it also makes the brand's web address).",
      "استخدم أحرفاً لاتينية أو أرقاماً في الاسم (يُستخدم أيضاً في عنوان صفحة العلامة).",
    ];
  text(errors, "name_ar", input.name_ar, 100, false);
  const website = input.website_url.trim();
  if (website && (website.length > 300 || !WEBSITE_PATTERN.test(website)))
    errors["website_url"] = [
      "Enter a full https:// address, or leave empty.",
      "أدخل عنواناً كاملاً يبدأ بـ https://، أو اتركه فارغاً.",
    ];
  const order = input.sort_order.trim();
  if (order && (!/^\d{1,4}$/.test(order) || Number(order) > 9999))
    errors["sort_order"] = [
      "Enter a whole number from 0 to 9999.",
      "أدخل عدداً صحيحاً من 0 إلى 9999.",
    ];
  return errors;
}

export const LOGO_TYPES = ["image/png", "image/webp", "image/svg+xml"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];
export const MAX_LOGO_BYTES = 1024 * 1024;
export const LOGO_EXTENSION: Record<LogoType, string> = {
  "image/png": "png",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

export type LogoFileError = "logo_type" | "logo_too_large" | "image_empty";

/** Type and size checks before upload (Storage enforces the same limits). */
export function checkLogoFile(file: {
  type: string;
  size: number;
}): LogoFileError | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type))
    return "logo_type";
  if (file.size <= 0) return "image_empty";
  if (file.size > MAX_LOGO_BYTES) return "logo_too_large";
  return null;
}

/** Detects PNG, WebP or SVG from the file's content (the declared type can lie). */
export function sniffLogoType(bytes: Uint8Array): LogoType | null {
  const raster = sniffImageType(bytes.subarray(0, 16));
  if (raster === "image/png" || raster === "image/webp") return raster;
  if (raster) return null;
  const head = new TextDecoder()
    .decode(bytes.subarray(0, 4096))
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .trimStart();
  return /^<svg[\s>]/i.test(head) ? "image/svg+xml" : null;
}

/**
 * Rejects SVG files that could run code or load other content when opened directly.
 * Official logo files never need scripts, event handlers, embedded HTML or external links.
 */
export function checkSvgLogo(svg: string): boolean {
  return !(
    /<script[\s>/]/i.test(svg) ||
    /<foreignObject[\s>/]/i.test(svg) ||
    /<(iframe|embed|object|audio|video|animate|set)[\s>/]/i.test(svg) ||
    /\son[a-z]+\s*=/i.test(svg) ||
    /javascript:/i.test(svg) ||
    /<!ENTITY/i.test(svg) ||
    /(?:xlink:)?href\s*=\s*["']\s*(?!#)/i.test(svg)
  );
}

/** Storage object path for a new logo. The file name is generated, never taken from the upload. */
export function logoObjectPath(brandId: string, type: LogoType, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(brandId) || !/^[0-9a-f-]{36}$/.test(id))
    throw new Error("invalid id");
  return `brands/${brandId}/${id}.${LOGO_EXTENSION[type]}`;
}

// ------------------------------------------------------------------ bulk images by reference

export type ImageMatch =
  | { kind: "match"; productId: string; extra: boolean }
  | { kind: "none" }
  | { kind: "ambiguous"; productIds: string[] };

/**
 * Finds the product a photo belongs to from its file name, which suppliers name after the
 * product reference: "TG-2K.jpg" matches the product whose URL ends in "tg-2k" (e.g.
 * "bessey-tg-2k") or that has a variant with SKU "TG-2K". "TG-2K-2.jpg" or "TG-2K_2.jpg"
 * adds a further photo to the same product when the full name matches nothing.
 */
export function matchImageFile(
  fileName: string,
  products: ReadonlyArray<{ id: string; slug: string; skus: string[] }>,
): ImageMatch {
  const stem = fileName.replace(/\.[^.]+$/, "").trim();
  const find = (name: string) => {
    const slug = slugify(name);
    const sku = normalizeSku(name);
    const bySku = products.filter((p) => p.skus.includes(sku));
    if (bySku.length === 1) return bySku;
    const bySlug = slug
      ? products.filter((p) => p.slug === slug || p.slug.endsWith(`-${slug}`))
      : [];
    const ids = new Set([...bySku, ...bySlug].map((p) => p.id));
    return products.filter((p) => ids.has(p.id));
  };
  let found = find(stem);
  let extra = false;
  const numbered = /^(.+?)[-_ ](\d{1,2})$/.exec(stem);
  if (!found.length && numbered) {
    found = find(numbered[1]!);
    extra = found.length > 0;
  }
  if (found.length === 1)
    return { kind: "match", productId: found[0]!.id, extra };
  if (!found.length) return { kind: "none" };
  return { kind: "ambiguous", productIds: found.map((p) => p.id) };
}

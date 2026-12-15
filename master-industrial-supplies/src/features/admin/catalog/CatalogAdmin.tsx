import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ImagePlus,
  Package,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { useStore } from "@/features/store/state";
import { button, input, panel, useText } from "@/features/store/ui";
import {
  toCatalogError,
  type BrandOption,
  type CatalogAdminApi,
  type CatalogErrorCode,
  type CategoryOption,
  type MediaRecord,
  type ProductRecord,
  type ProductStatus,
  type VariantRecord,
} from "./service";
import {
  MAX_IMAGE_BYTES,
  checkImageFile,
  normalizeSku,
  slugify,
  validateProduct,
  validateStock,
  validateVariant,
  type Errors,
  type Message,
  type ProductInput,
  type SpecRow,
  type VariantInput,
} from "./validation";

// Staff catalog management. Everything shown here is also enforced by the database: RLS and
// column grants for edits, a checked status lifecycle, adjust_stock() for inventory, and Storage
// policies for images. Hiding a control never grants or removes a permission.

type Text = (en: string, ar: string) => string;
const say = (text: Text, m: Message) => text(m[0], m[1]);
const secondary =
  "inline-flex items-center justify-center gap-2 border px-4 py-2 text-sm font-semibold hover:border-primary disabled:cursor-not-allowed disabled:opacity-40";
const danger =
  "inline-flex items-center justify-center gap-2 border border-destructive px-4 py-2 text-sm font-semibold text-destructive disabled:opacity-40";
const catalogKey = ["admin", "catalog"] as const;

function errorMessage(code: CatalogErrorCode): Message {
  switch (code) {
    case "not_authorized":
    case "not_authenticated":
      return [
        "You are not authorized to change the catalog.",
        "ليست لديك صلاحية تعديل الكتالوج.",
      ];
    case "duplicate_sku":
      return ["This SKU is already used.", "رمز الصنف (SKU) مستخدم مسبقاً."];
    case "duplicate_slug":
      return [
        "This URL slug is already used by another product.",
        "هذا المعرّف مستخدم لمنتج آخر.",
      ];
    case "duplicate_brand":
      return [
        "A brand with this name already exists.",
        "توجد علامة بهذا الاسم.",
      ];
    case "invalid_status_transition":
      return [
        "That status change is not allowed. Restore an archived product to draft first.",
        "تغيير الحالة هذا غير مسموح. أعد المنتج المؤرشف إلى مسودة أولاً.",
      ];
    case "publish_requires_default_variant":
      return [
        "Add an active default variant before publishing.",
        "أضف صنفاً افتراضياً نشطاً قبل النشر.",
      ];
    case "reason_required":
      return ["A reason is required.", "السبب مطلوب."];
    case "invalid_quantity":
      return ["Enter valid whole numbers.", "أدخل أعداداً صحيحة."];
    case "stock_changed":
      return [
        "Stock changed since you opened this form. Reload and try again.",
        "تغير المخزون منذ فتح النموذج. أعد التحميل وحاول مجدداً.",
      ];
    case "below_reserved":
      return [
        "On-hand cannot be below the quantity reserved by orders.",
        "لا يمكن أن تقل الكمية المتوفرة عن الكمية المحجوزة للطلبات.",
      ];
    case "image_type":
      return [
        "Only JPEG, PNG or WebP images are accepted.",
        "تُقبل صور JPEG أو PNG أو WebP فقط.",
      ];
    case "image_too_large":
      return [
        `The image is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
        `حجم الصورة أكبر من ${MAX_IMAGE_BYTES / 1024 / 1024} ميغابايت.`,
      ];
    case "image_empty":
    case "image_unreadable":
      return ["The image could not be read.", "تعذرت قراءة الصورة."];
    case "upload_failed":
      return [
        "The upload failed. Nothing was saved; try again.",
        "فشل الرفع. لم يُحفظ شيء؛ حاول مجدداً.",
      ];
    case "invalid_input":
      return [
        "Some values were rejected. Check the form.",
        "تم رفض بعض القيم. راجع النموذج.",
      ];
    case "network":
      return [
        "Network problem. Check your connection and retry.",
        "مشكلة في الاتصال. تحقق من الشبكة وأعد المحاولة.",
      ];
    default:
      return [
        "Something went wrong. Nothing was changed; you can retry.",
        "حدث خطأ. لم يتغير شيء؛ يمكنك إعادة المحاولة.",
      ];
  }
}

/** Runs an action and returns a user-facing error message, or null on success. */
async function attempt(action: () => Promise<unknown>) {
  try {
    await action();
    return null;
  } catch (error) {
    return errorMessage(toCatalogError(error).code);
  }
}

function Feedback({ error, ok }: { error: Message | null; ok?: string }) {
  const text = useText();
  if (error)
    return (
      <p
        role="alert"
        className="border border-destructive p-3 text-sm text-destructive"
      >
        {say(text, error)}
      </p>
    );
  if (ok)
    return (
      <p
        role="status"
        className="border-s-4 border-primary bg-accent p-3 text-sm"
      >
        {ok}
      </p>
    );
  return null;
}

function FieldError({ error }: { error?: Message | undefined }) {
  const text = useText();
  return error ? (
    <span className="block text-xs text-destructive">{say(text, error)}</span>
  ) : null;
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: Message | undefined;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      <FieldError error={error} />
    </label>
  );
}

export function StatusBadge({ status }: { status: ProductStatus }) {
  const text = useText();
  const label =
    status === "active"
      ? text("Published", "منشور")
      : status === "archived"
        ? text("Archived", "مؤرشف")
        : text("Draft", "مسودة");
  return (
    <span
      className={`border px-2 py-1 text-xs font-bold ${status === "active" ? "border-primary text-primary" : status === "archived" ? "text-muted-foreground" : ""}`}
    >
      {label}
    </span>
  );
}

function priceText(price: string | null, lang: "en" | "ar") {
  if (price === null) return "—";
  return `${price} ${lang === "ar" ? "د.ل" : "LYD"}`;
}

function useCategories(api: CatalogAdminApi) {
  return useQuery({
    queryKey: [...catalogKey, "categories"],
    queryFn: () => api.listCategories(),
  });
}

function CategoryOptions({ categories }: { categories: CategoryOption[] }) {
  const { lang } = useStore();
  const name = (c: CategoryOption) => (lang === "ar" ? c.name_ar : c.name_en);
  return (
    <>
      {categories
        .filter((c) => c.kind === "department")
        .map((dept) => (
          <optgroup key={dept.id} label={name(dept)}>
            {categories
              .filter((c) => c.parent_id === dept.id)
              .map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {name(sub)}
                </option>
              ))}
          </optgroup>
        ))}
    </>
  );
}

// ------------------------------------------------------------------ entry

export function CatalogAdmin({ api }: { api: CatalogAdminApi }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing)
    return (
      <ProductEditor
        key={editing}
        api={api}
        productId={editing === "new" ? null : editing}
        onBack={() => setEditing(null)}
        onCreated={setEditing}
      />
    );
  return <ProductList api={api} onOpen={setEditing} />;
}

// ------------------------------------------------------------------ list

function ProductList({
  api,
  onOpen,
}: {
  api: CatalogAdminApi;
  onOpen: (id: string) => void;
}) {
  const { lang } = useStore();
  const text = useText();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ProductStatus | "">("");
  const [categoryId, setCategoryId] = useState("");
  const categories = useCategories(api);
  const products = useQuery({
    queryKey: [...catalogKey, "products", status, categoryId],
    queryFn: () =>
      api.listProducts({
        ...(status ? { status } : {}),
        ...(categoryId ? { categoryId } : {}),
      }),
  });
  const categoryName = useMemo(() => {
    const map = new Map(
      (categories.data ?? []).map((c) => [
        c.id,
        lang === "ar" ? c.name_ar : c.name_en,
      ]),
    );
    return (id: string) => map.get(id) ?? "—";
  }, [categories.data, lang]);
  const q = search.trim().toLowerCase();
  const rows = (products.data ?? []).filter(
    (p) =>
      !q ||
      [p.name_en, p.name_ar, p.slug, p.brand ?? "", ...p.skus].some((v) =>
        v.toLowerCase().includes(q),
      ),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-60 flex-1 space-y-1 text-sm">
          <span className="font-semibold">{text("Search", "بحث")}</span>
          <input
            className={input}
            type="search"
            name="catalog-search"
            value={search}
            placeholder={text(
              "Name, SKU, brand or slug",
              "الاسم أو رمز الصنف أو العلامة أو المعرّف",
            )}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{text("Status", "الحالة")}</span>
          <select
            className={input}
            name="status-filter"
            value={status}
            onChange={(e) => setStatus(e.target.value as ProductStatus | "")}
          >
            <option value="">{text("All statuses", "كل الحالات")}</option>
            <option value="draft">{text("Draft", "مسودة")}</option>
            <option value="active">{text("Published", "منشور")}</option>
            <option value="archived">{text("Archived", "مؤرشف")}</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{text("Category", "الفئة")}</span>
          <select
            className={input}
            name="category-filter"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">{text("All categories", "كل الفئات")}</option>
            <CategoryOptions categories={categories.data ?? []} />
          </select>
        </label>
        <button className={button} onClick={() => onOpen("new")}>
          <Plus size={16} />
          {text("New product", "منتج جديد")}
        </button>
      </div>

      {products.isPending ? (
        <p role="status">{text("Loading products…", "جارٍ تحميل المنتجات…")}</p>
      ) : products.isError ? (
        <div role="alert">
          <p>{text("Couldn't load products.", "تعذر تحميل المنتجات.")}</p>
          <button className={button} onClick={() => void products.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : !rows.length ? (
        <p>{text("No products match.", "لا توجد منتجات مطابقة.")}</p>
      ) : (
        <div className="overflow-x-auto border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-3 text-start">{text("Product", "المنتج")}</th>
                <th className="p-3 text-start">SKU</th>
                <th className="p-3 text-start">{text("Category", "الفئة")}</th>
                <th className="p-3 text-start">{text("Status", "الحالة")}</th>
                <th className="p-3 text-end">{text("Price", "السعر")}</th>
                <th className="p-3 text-end">{text("On hand", "المتوفر")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="p-3">
                    <button
                      className="text-start font-semibold underline"
                      onClick={() => onOpen(p.id)}
                    >
                      {lang === "ar" ? p.name_ar : p.name_en}
                    </button>
                    <span
                      className="block text-xs text-muted-foreground"
                      dir="ltr"
                    >
                      {p.slug}
                      {p.brand ? ` · ${p.brand}` : ""}
                    </span>
                  </td>
                  <td className="p-3" dir="ltr">
                    {p.default_sku ?? "—"}
                    {p.skus.length > 1 ? ` (+${p.skus.length - 1})` : ""}
                  </td>
                  <td className="p-3">{categoryName(p.category_id)}</td>
                  <td className="p-3">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="p-3 text-end">
                    {priceText(p.default_price, lang)}
                  </td>
                  <td className="p-3 text-end">{p.on_hand ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ editor

const emptyProduct: ProductInput = {
  slug: "",
  name_en: "",
  name_ar: "",
  summary_en: "",
  summary_ar: "",
  description_en: "",
  description_ar: "",
  category_id: "",
  brand_id: null,
  specs: [],
};

function ProductEditor({
  api,
  productId,
  onBack,
  onCreated,
}: {
  api: CatalogAdminApi;
  productId: string | null;
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const text = useText();
  const { lang } = useStore();
  const product = useQuery({
    queryKey: [...catalogKey, "product", productId],
    queryFn: () => api.getProduct(productId!),
    enabled: !!productId,
  });
  const back = (
    <button
      className="inline-flex items-center gap-2 text-sm underline"
      onClick={onBack}
    >
      <ArrowLeft size={16} />
      {text("Back to products", "العودة للمنتجات")}
    </button>
  );
  if (productId && product.isPending)
    return (
      <p role="status">{text("Loading product…", "جارٍ تحميل المنتج…")}</p>
    );
  if (productId && (product.isError || !product.data))
    return (
      <div role="alert" className="space-y-3">
        <p>
          {text(
            "Product not found or not accessible.",
            "المنتج غير موجود أو غير متاح.",
          )}
        </p>
        {back}
      </div>
    );
  const record = product.data ?? null;
  return (
    <div className="space-y-6">
      {back}
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl font-bold">
          {record
            ? lang === "ar"
              ? record.name_ar
              : record.name_en
            : text("New product", "منتج جديد")}
        </h2>
        {record && <StatusBadge status={record.status} />}
      </div>
      <DetailsForm api={api} record={record} onCreated={onCreated} />
      {record ? (
        <>
          <StatusPanel api={api} record={record} />
          <VariantsPanel api={api} record={record} />
          <ImagesPanel api={api} record={record} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {text(
            "New products are saved as drafts. Add variants, stock and images after the first save.",
            "تُحفظ المنتجات الجديدة كمسودات. أضف الأصناف والمخزون والصور بعد الحفظ الأول.",
          )}
        </p>
      )}
    </div>
  );
}

function DetailsForm({
  api,
  record,
  onCreated,
}: {
  api: CatalogAdminApi;
  record: ProductRecord | null;
  onCreated: (id: string) => void;
}) {
  const text = useText();
  const { lang } = useStore();
  const queryClient = useQueryClient();
  const categories = useCategories(api);
  const brands = useQuery({
    queryKey: [...catalogKey, "brands"],
    queryFn: () => api.listBrands(),
  });
  const [form, setForm] = useState<ProductInput>(() =>
    record
      ? {
          slug: record.slug,
          name_en: record.name_en,
          name_ar: record.name_ar,
          summary_en: record.summary_en,
          summary_ar: record.summary_ar,
          description_en: record.description_en,
          description_ar: record.description_ar,
          category_id: record.category_id,
          brand_id: record.brand_id,
          specs: record.specs,
        }
      : emptyProduct,
  );
  const [slugTouched, setSlugTouched] = useState(!!record);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<Message | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newBrand, setNewBrand] = useState<{
    name: string;
    name_ar: string;
  } | null>(null);
  const [brandError, setBrandError] = useState<Message | null>(null);

  const set = <K extends keyof ProductInput>(
    key: K,
    value: ProductInput[K],
  ) => {
    setSaved(false);
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "name_en" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
  };
  const setSpec = (index: number, key: keyof SpecRow, value: string) =>
    set(
      "specs",
      form.specs.map((s, i) => (i === index ? { ...s, [key]: value } : s)),
    );

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found = validateProduct(form);
    setErrors(found);
    setFailure(null);
    setSaved(false);
    if (Object.keys(found).length) return;
    setBusy(true);
    let createdId: string | null = null;
    const error = await attempt(async () => {
      if (record) await api.updateProduct(record.id, form);
      else createdId = await api.createProduct(form);
    });
    setBusy(false);
    if (error) return setFailure(error);
    setSaved(true);
    await queryClient.invalidateQueries({ queryKey: catalogKey });
    if (createdId) onCreated(createdId);
  }

  async function createBrand() {
    if (!newBrand) return;
    if (!newBrand.name.trim() || newBrand.name.trim().length > 100) {
      setBrandError([
        "Enter a brand name (up to 100 characters).",
        "أدخل اسم العلامة (حتى 100 حرف).",
      ]);
      return;
    }
    setBrandError(null);
    let brand: BrandOption | null = null;
    const error = await attempt(async () => {
      brand = await api.createBrand(newBrand);
    });
    if (error) return setBrandError(error);
    await queryClient.invalidateQueries({
      queryKey: [...catalogKey, "brands"],
    });
    setNewBrand(null);
    if (brand) set("brand_id", (brand as BrandOption).id);
  }

  const fieldText = (
    key: keyof ProductInput,
    label: string,
    ar: boolean,
    multiline = false,
  ) => {
    const props = {
      className: input,
      name: key,
      dir: ar ? "rtl" : "ltr",
      value: form[key] as string,
      "aria-invalid": !!errors[key],
      onChange: (e: { target: { value: string } }) => set(key, e.target.value),
    } as const;
    return (
      <Field label={label} error={errors[key]}>
        {multiline ? <textarea rows={4} {...props} /> : <input {...props} />}
      </Field>
    );
  };

  return (
    <form
      className={`${panel} space-y-5`}
      onSubmit={(e) => void save(e)}
      noValidate
    >
      <h3 className="font-display text-xl font-bold">
        {text("Product details", "تفاصيل المنتج")}
      </h3>
      <div className="grid gap-4 md:grid-cols-2">
        {fieldText(
          "name_en",
          text("Name (English)", "الاسم (بالإنجليزية)"),
          false,
        )}
        {fieldText("name_ar", text("Name (Arabic)", "الاسم (بالعربية)"), true)}
        {fieldText(
          "summary_en",
          text("Summary (English)", "الملخص (بالإنجليزية)"),
          false,
        )}
        {fieldText(
          "summary_ar",
          text("Summary (Arabic)", "الملخص (بالعربية)"),
          true,
        )}
        {fieldText(
          "description_en",
          text("Description (English)", "الوصف (بالإنجليزية)"),
          false,
          true,
        )}
        {fieldText(
          "description_ar",
          text("Description (Arabic)", "الوصف (بالعربية)"),
          true,
          true,
        )}
        <Field label={text("URL slug", "معرّف الرابط")} error={errors["slug"]}>
          <input
            className={input}
            name="slug"
            dir="ltr"
            value={form.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value);
            }}
          />
        </Field>
        <Field
          label={text("Subcategory", "الفئة الفرعية")}
          error={errors["category_id"]}
        >
          <select
            className={input}
            name="category_id"
            value={form.category_id}
            onChange={(e) => set("category_id", e.target.value)}
          >
            <option value="">{text("Choose…", "اختر…")}</option>
            <CategoryOptions categories={categories.data ?? []} />
          </select>
        </Field>
        <div className="space-y-2">
          <Field label={text("Brand", "العلامة التجارية")}>
            <select
              className={input}
              name="brand_id"
              value={newBrand ? "__new" : (form.brand_id ?? "")}
              onChange={(e) => {
                if (e.target.value === "__new")
                  setNewBrand({ name: "", name_ar: "" });
                else {
                  setNewBrand(null);
                  set("brand_id", e.target.value || null);
                }
              }}
            >
              <option value="">{text("No brand", "بدون علامة")}</option>
              {(brands.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === "ar" && b.name_ar ? b.name_ar : b.name}
                </option>
              ))}
              <option value="__new">
                {text("+ New brand…", "+ علامة جديدة…")}
              </option>
            </select>
          </Field>
          {newBrand && (
            <div className="space-y-2 border p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label={text("Brand name", "اسم العلامة")}>
                  <input
                    className={input}
                    name="brand_name"
                    dir="ltr"
                    value={newBrand.name}
                    onChange={(e) =>
                      setNewBrand({ ...newBrand, name: e.target.value })
                    }
                  />
                </Field>
                <Field
                  label={text(
                    "Arabic name (optional)",
                    "الاسم بالعربية (اختياري)",
                  )}
                >
                  <input
                    className={input}
                    name="brand_name_ar"
                    dir="rtl"
                    value={newBrand.name_ar}
                    onChange={(e) =>
                      setNewBrand({ ...newBrand, name_ar: e.target.value })
                    }
                  />
                </Field>
              </div>
              <Feedback error={brandError} />
              <button
                type="button"
                className={secondary}
                onClick={() => void createBrand()}
              >
                {text("Create brand", "إنشاء العلامة")}
              </button>
            </div>
          )}
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="font-semibold">
          {text("Specifications (both languages)", "المواصفات (باللغتين)")}
        </legend>
        <FieldError error={errors["specs"]} />
        {form.specs.map((spec, index) => (
          <div
            key={index}
            className="grid items-end gap-2 border p-3 md:grid-cols-[1fr_1fr_1fr_1fr_auto]"
          >
            {(
              [
                ["label_en", text("Label (EN)", "العنوان (EN)"), "ltr"],
                ["label_ar", text("Label (AR)", "العنوان (AR)"), "rtl"],
                ["value_en", text("Value (EN)", "القيمة (EN)"), "ltr"],
                ["value_ar", text("Value (AR)", "القيمة (AR)"), "rtl"],
              ] as const
            ).map(([key, label, dir]) => (
              <Field
                key={key}
                label={label}
                error={errors[`specs.${index}.${key}`]}
              >
                <input
                  className={input}
                  name={`specs.${index}.${key}`}
                  dir={dir}
                  value={spec[key]}
                  onChange={(e) => setSpec(index, key, e.target.value)}
                />
              </Field>
            ))}
            <button
              type="button"
              className={secondary}
              aria-label={text("Remove specification", "حذف المواصفة")}
              onClick={() =>
                set(
                  "specs",
                  form.specs.filter((_, i) => i !== index),
                )
              }
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={secondary}
          onClick={() =>
            set("specs", [
              ...form.specs,
              { label_en: "", label_ar: "", value_en: "", value_ar: "" },
            ])
          }
        >
          <Plus size={16} />
          {text("Add specification", "إضافة مواصفة")}
        </button>
      </fieldset>

      {Object.keys(errors).length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {text(
            "Please correct the highlighted fields.",
            "يرجى تصحيح الحقول المشار إليها.",
          )}
        </p>
      )}
      <Feedback
        error={failure}
        {...(saved ? { ok: text("Saved.", "تم الحفظ.") } : {})}
      />
      <button className={button} disabled={busy}>
        {busy
          ? text("Saving…", "جارٍ الحفظ…")
          : record
            ? text("Save changes", "حفظ التغييرات")
            : text("Create draft product", "إنشاء منتج كمسودة")}
      </button>
    </form>
  );
}

// ------------------------------------------------------------------ status

function StatusPanel({
  api,
  record,
}: {
  api: CatalogAdminApi;
  record: ProductRecord;
}) {
  const text = useText();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const [done, setDone] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const canPublish = record.variants.some((v) => v.is_default && v.is_active);

  async function change(status: ProductStatus, ok: string) {
    setBusy(true);
    setError(null);
    setDone("");
    const failure = await attempt(() => api.setStatus(record.id, status));
    setBusy(false);
    setConfirmArchive(false);
    if (failure) return setError(failure);
    setDone(ok);
    await queryClient.invalidateQueries({ queryKey: catalogKey });
  }

  return (
    <section className={`${panel} space-y-4`}>
      <h3 className="font-display text-xl font-bold">
        {text("Visibility", "الظهور")}
      </h3>
      <p className="text-sm text-muted-foreground">
        {record.status === "active"
          ? text(
              "Published: visible in the shop (if its category is visible).",
              "منشور: يظهر في المتجر (إذا كانت فئته ظاهرة).",
            )
          : record.status === "archived"
            ? text(
                "Archived: hidden. Products are never deleted; restore to draft to work on it again.",
                "مؤرشف: مخفي. لا تُحذف المنتجات أبداً؛ أعده إلى مسودة للعمل عليه مجدداً.",
              )
            : text("Draft: hidden from customers.", "مسودة: مخفي عن العملاء.")}
      </p>
      <Feedback error={error} {...(done ? { ok: done } : {})} />
      <div className="flex flex-wrap gap-3">
        {record.status === "draft" && (
          <button
            className={button}
            disabled={busy || !canPublish}
            title={
              canPublish
                ? undefined
                : text(
                    "Add an active default variant first.",
                    "أضف صنفاً افتراضياً نشطاً أولاً.",
                  )
            }
            onClick={() =>
              void change("active", text("Published.", "تم النشر."))
            }
          >
            {text("Publish", "نشر")}
          </button>
        )}
        {record.status === "active" && (
          <button
            className={secondary}
            disabled={busy}
            onClick={() =>
              void change(
                "draft",
                text(
                  "Unpublished (back to draft).",
                  "تم إلغاء النشر (عاد مسودة).",
                ),
              )
            }
          >
            {text("Unpublish", "إلغاء النشر")}
          </button>
        )}
        {record.status !== "archived" && !confirmArchive && (
          <button
            className={danger}
            disabled={busy}
            onClick={() => setConfirmArchive(true)}
          >
            {text("Archive", "أرشفة")}
          </button>
        )}
        {record.status === "archived" && (
          <button
            className={secondary}
            disabled={busy}
            onClick={() =>
              void change(
                "draft",
                text("Restored to draft.", "أُعيد إلى مسودة."),
              )
            }
          >
            {text("Restore to draft", "إعادة إلى مسودة")}
          </button>
        )}
      </div>
      {!canPublish && record.status === "draft" && (
        <p className="text-sm">
          {text(
            "To publish, add an active default variant.",
            "للنشر، أضف صنفاً افتراضياً نشطاً.",
          )}
        </p>
      )}
      {confirmArchive && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={text("Confirm archive", "تأكيد الأرشفة")}
          className="space-y-3 border border-destructive p-4"
        >
          <p className="font-semibold">
            {text(
              "Archive this product? It is hidden from the shop and can no longer be ordered. Existing orders are not affected.",
              "أرشفة هذا المنتج؟ سيُخفى من المتجر ولا يمكن طلبه. الطلبات الحالية لا تتأثر.",
            )}
          </p>
          <div className="flex gap-3">
            <button
              className={danger}
              disabled={busy}
              onClick={() =>
                void change("archived", text("Archived.", "تمت الأرشفة."))
              }
            >
              {text("Confirm archive", "تأكيد الأرشفة")}
            </button>
            <button
              className="underline"
              onClick={() => setConfirmArchive(false)}
            >
              {text("Cancel", "إلغاء")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ variants and stock

function VariantsPanel({
  api,
  record,
}: {
  api: CatalogAdminApi;
  record: ProductRecord;
}) {
  const text = useText();
  const [adding, setAdding] = useState(false);
  return (
    <section className={`${panel} space-y-4`}>
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <Package size={20} />
        {text("Variants, prices and stock", "الأصناف والأسعار والمخزون")}
      </h3>
      {!record.variants.length && (
        <p className="text-sm">
          {text("No variants yet.", "لا توجد أصناف بعد.")}
        </p>
      )}
      {record.variants.map((variant) => (
        <VariantCard key={variant.id} api={api} variant={variant} />
      ))}
      {adding ? (
        <VariantForm
          api={api}
          productId={record.id}
          variant={null}
          firstVariant={!record.variants.length}
          onDone={() => setAdding(false)}
        />
      ) : (
        <button className={secondary} onClick={() => setAdding(true)}>
          <Plus size={16} />
          {text("Add variant", "إضافة صنف")}
        </button>
      )}
    </section>
  );
}

function bandText(text: Text, band: VariantRecord["stock_status"]) {
  return band === "in_stock"
    ? text("In stock", "متوفر")
    : band === "low_stock"
      ? text("Low stock", "مخزون منخفض")
      : text("Out of stock", "غير متوفر");
}

function VariantCard({
  api,
  variant,
}: {
  api: CatalogAdminApi;
  variant: VariantRecord;
}) {
  const text = useText();
  const { lang } = useStore();
  const [mode, setMode] = useState<"view" | "edit" | "stock">("view");
  const inv = variant.inventory;
  return (
    <div className="space-y-3 border p-4" data-variant={variant.sku}>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <strong dir="ltr">{variant.sku}</strong>
        {variant.is_default && (
          <span className="border border-primary px-2 py-0.5 text-xs text-primary">
            {text("Default", "افتراضي")}
          </span>
        )}
        {!variant.is_active && (
          <span className="border px-2 py-0.5 text-xs">
            {text("Inactive", "غير نشط")}
          </span>
        )}
        <span>{priceText(variant.price_lyd, lang)}</span>
        <span>
          {text("Min. order", "الحد الأدنى")}: {variant.min_order_qty}{" "}
          {variant.unit}
        </span>
      </div>
      <p className="text-sm">
        {text("On hand", "المتوفر")}: <strong>{inv?.on_hand ?? 0}</strong> ·{" "}
        {text("Reserved", "المحجوز")}: {inv?.reserved ?? 0} ·{" "}
        {text("Low-stock threshold", "حد المخزون المنخفض")}:{" "}
        {inv?.low_stock_threshold ?? "—"} ·{" "}
        {text("Shop shows", "يظهر في المتجر")}:{" "}
        {bandText(text, variant.stock_status)}
      </p>
      {mode === "view" && (
        <div className="flex flex-wrap gap-3">
          <button className={secondary} onClick={() => setMode("edit")}>
            {text("Edit variant", "تعديل الصنف")}
          </button>
          <button className={secondary} onClick={() => setMode("stock")}>
            {text("Adjust stock", "تعديل المخزون")}
          </button>
        </div>
      )}
      {mode === "edit" && (
        <VariantForm
          api={api}
          productId={null}
          variant={variant}
          firstVariant={false}
          onDone={() => setMode("view")}
        />
      )}
      {mode === "stock" && (
        <StockForm api={api} variant={variant} onDone={() => setMode("view")} />
      )}
    </div>
  );
}

function VariantForm({
  api,
  productId,
  variant,
  firstVariant,
  onDone,
}: {
  api: CatalogAdminApi;
  productId: string | null;
  variant: VariantRecord | null;
  firstVariant: boolean;
  onDone: () => void;
}) {
  const text = useText();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<VariantInput>(() =>
    variant
      ? {
          sku: variant.sku,
          price_lyd: variant.price_lyd,
          min_order_qty: String(variant.min_order_qty),
          unit: variant.unit,
          is_default: variant.is_default,
          is_active: variant.is_active,
        }
      : {
          sku: "",
          price_lyd: "",
          min_order_qty: "1",
          unit: "piece",
          is_default: firstVariant,
          is_active: true,
        },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof VariantInput>(key: K, value: VariantInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const normalized = { ...form, sku: normalizeSku(form.sku) };
    const found = validateVariant(normalized);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    const error = await attempt(() =>
      variant
        ? api.updateVariant(variant.id, normalized)
        : api.createVariant(productId!, normalized),
    );
    setBusy(false);
    if (error) return setFailure(error);
    await queryClient.invalidateQueries({ queryKey: catalogKey });
    onDone();
  }

  return (
    <form
      className="space-y-3 border border-primary p-4"
      onSubmit={(e) => void save(e)}
      noValidate
      aria-label={
        variant
          ? text("Edit variant", "تعديل الصنف")
          : text("New variant", "صنف جديد")
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="SKU" error={errors["sku"]}>
          <input
            className={input}
            name="sku"
            dir="ltr"
            value={form.sku}
            onChange={(e) => set("sku", e.target.value)}
          />
        </Field>
        <Field
          label={text("Price (LYD, 3 decimals)", "السعر (د.ل، 3 خانات عشرية)")}
          error={errors["price_lyd"]}
        >
          <input
            className={input}
            name="price_lyd"
            dir="ltr"
            inputMode="decimal"
            value={form.price_lyd}
            onChange={(e) => set("price_lyd", e.target.value)}
          />
        </Field>
        <Field
          label={text("Minimum order quantity", "الحد الأدنى للطلب")}
          error={errors["min_order_qty"]}
        >
          <input
            className={input}
            name="min_order_qty"
            dir="ltr"
            inputMode="numeric"
            value={form.min_order_qty}
            onChange={(e) => set("min_order_qty", e.target.value)}
          />
        </Field>
        <Field label={text("Unit", "الوحدة")} error={errors["unit"]}>
          <input
            className={input}
            name="unit"
            value={form.unit}
            onChange={(e) => set("unit", e.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="is_default"
            checked={form.is_default}
            disabled={variant?.is_default === true}
            onChange={(e) => set("is_default", e.target.checked)}
          />
          {text(
            "Default variant (shown in the shop)",
            "الصنف الافتراضي (يظهر في المتجر)",
          )}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="is_active"
            checked={form.is_active}
            onChange={(e) => set("is_active", e.target.checked)}
          />
          {text("Active", "نشط")}
        </label>
      </div>
      <FieldError error={errors["is_active"]} />
      <Feedback error={failure} />
      <div className="flex gap-3">
        <button className={button} disabled={busy}>
          {busy
            ? text("Saving…", "جارٍ الحفظ…")
            : text("Save variant", "حفظ الصنف")}
        </button>
        <button type="button" className="underline" onClick={onDone}>
          {text("Cancel", "إلغاء")}
        </button>
      </div>
    </form>
  );
}

function StockForm({
  api,
  variant,
  onDone,
}: {
  api: CatalogAdminApi;
  variant: VariantRecord;
  onDone: () => void;
}) {
  const text = useText();
  const queryClient = useQueryClient();
  const current = variant.inventory ?? {
    on_hand: 0,
    reserved: 0,
    low_stock_threshold: null,
  };
  const [onHand, setOnHand] = useState(String(current.on_hand));
  const [threshold, setThreshold] = useState(
    current.low_stock_threshold === null
      ? ""
      : String(current.low_stock_threshold),
  );
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found = validateStock(
      { onHand, threshold, reason },
      current.reserved,
    );
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    const error = await attempt(() =>
      api.adjustStock({
        variantId: variant.id,
        onHand: Number(onHand.trim()),
        threshold: threshold.trim() ? Number(threshold.trim()) : null,
        reason,
        expectedOnHand: current.on_hand,
      }),
    );
    setBusy(false);
    if (error) return setFailure(error);
    await queryClient.invalidateQueries({ queryKey: catalogKey });
    onDone();
  }

  return (
    <form
      className="space-y-3 border border-primary p-4"
      onSubmit={(e) => void save(e)}
      noValidate
      aria-label={text("Adjust stock", "تعديل المخزون")}
    >
      <p className="text-sm text-muted-foreground">
        {text(
          `Every change is recorded with your name and reason. ${current.reserved} units are reserved by open orders.`,
          `يُسجَّل كل تغيير باسمك وسببه. ${current.reserved} وحدة محجوزة لطلبات مفتوحة.`,
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={text("On-hand quantity", "الكمية المتوفرة")}
          error={errors["onHand"]}
        >
          <input
            className={input}
            name="on_hand"
            dir="ltr"
            inputMode="numeric"
            value={onHand}
            onChange={(e) => setOnHand(e.target.value)}
          />
        </Field>
        <Field
          label={text(
            "Low-stock threshold (optional)",
            "حد المخزون المنخفض (اختياري)",
          )}
          error={errors["threshold"]}
        >
          <input
            className={input}
            name="low_stock_threshold"
            dir="ltr"
            inputMode="numeric"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </Field>
      </div>
      <Field
        label={text("Reason (required)", "السبب (مطلوب)")}
        error={errors["reason"]}
      >
        <textarea
          className={input}
          name="reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <Feedback error={failure} />
      <div className="flex gap-3">
        <button className={button} disabled={busy}>
          {busy
            ? text("Saving…", "جارٍ الحفظ…")
            : text("Save stock", "حفظ المخزون")}
        </button>
        <button type="button" className="underline" onClick={onDone}>
          {text("Cancel", "إلغاء")}
        </button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ images

function ImagesPanel({
  api,
  record,
}: {
  api: CatalogAdminApi;
  record: ProductRecord;
}) {
  const text = useText();
  const { lang } = useStore();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const [done, setDone] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const images = record.media;
  const name = lang === "ar" ? record.name_ar : record.name_en;

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setError(null);
    setDone("");
    const failure = await attempt(action);
    setBusy(false);
    setConfirmDelete(null);
    if (failure) setError(failure);
    else setDone(ok);
    await queryClient.invalidateQueries({
      queryKey: [...catalogKey, "product", record.id],
    });
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    const problem = checkImageFile(file);
    if (problem) {
      setDone("");
      setError(errorMessage(problem));
      return;
    }
    await run(
      () => api.uploadImage(record.id, file),
      text("Image uploaded.", "تم رفع الصورة."),
    );
  }

  function move(media: MediaRecord, delta: -1 | 1) {
    const ids = images.map((m) => m.id);
    const from = ids.indexOf(media.id);
    const to = from + delta;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    void run(
      () => api.reorderImages(record.id, ids),
      text("Order saved.", "تم حفظ الترتيب."),
    );
  }

  return (
    <section className={`${panel} space-y-4`}>
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <ImagePlus size={20} />
        {text("Images", "الصور")}
      </h3>
      <Feedback error={error} {...(done ? { ok: done } : {})} />
      {!images.length && (
        <p className="text-sm">{text("No images yet.", "لا توجد صور بعد.")}</p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {images.map((media, index) => (
          <li
            key={media.id}
            className="space-y-2 border p-3"
            data-media={media.id}
          >
            {media.url ? (
              <img
                src={media.url}
                alt={`${name} ${index + 1}`}
                className="aspect-square w-full bg-muted object-contain"
              />
            ) : (
              <div className="flex aspect-square items-center justify-center bg-muted text-xs">
                {text("Preview unavailable", "المعاينة غير متاحة")}
              </div>
            )}
            {media.is_primary && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
                <Star size={14} /> {text("Primary image", "الصورة الرئيسية")}
              </span>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className={secondary}
                disabled={busy || index === 0}
                aria-label={text("Move earlier", "تقديم")}
                onClick={() => move(media, -1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                className={secondary}
                disabled={busy || index === images.length - 1}
                aria-label={text("Move later", "تأخير")}
                onClick={() => move(media, 1)}
              >
                <ArrowDown size={14} />
              </button>
              {!media.is_primary && (
                <button
                  className={secondary}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api.setPrimaryImage(media.id),
                      text("Primary image set.", "تم تعيين الصورة الرئيسية."),
                    )
                  }
                >
                  {text("Make primary", "تعيين كرئيسية")}
                </button>
              )}
              {confirmDelete === media.id ? (
                <>
                  <button
                    className={danger}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => api.deleteImage(record.id, media),
                        text("Image deleted.", "تم حذف الصورة."),
                      )
                    }
                  >
                    {text("Confirm delete", "تأكيد الحذف")}
                  </button>
                  <button
                    className="underline"
                    onClick={() => setConfirmDelete(null)}
                  >
                    {text("Cancel", "إلغاء")}
                  </button>
                </>
              ) : (
                <button
                  className={danger}
                  disabled={busy}
                  aria-label={text("Delete image", "حذف الصورة")}
                  onClick={() => setConfirmDelete(media.id)}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          {text("Upload an image", "رفع صورة")}
        </span>
        <input
          type="file"
          name="image"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="block text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void upload(file);
          }}
        />
        <span className="block text-xs text-muted-foreground">
          {text(
            `JPEG, PNG or WebP, up to ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
            `JPEG أو PNG أو WebP، حتى ${MAX_IMAGE_BYTES / 1024 / 1024} ميغابايت.`,
          )}
        </span>
      </label>
      {busy && <p role="status">{text("Working…", "جارٍ التنفيذ…")}</p>}
    </section>
  );
}

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ImagePlus, Plus, Tag, Trash2 } from "lucide-react";
import { useStore } from "@/features/store/state";
import { button, input, panel, useText } from "@/features/store/ui";
import type { BrandRecord, CatalogAdminApi } from "./service";
import { attempt, catalogKey, danger, errorMessage, secondary } from "./shared";
import { Feedback, Field } from "./fields";
import {
  LOGO_TYPES,
  MAX_LOGO_BYTES,
  checkLogoFile,
  slugify,
  validateBrand,
  type BrandInput,
  type Errors,
  type Message,
} from "./validation";

// Staff brand management: names, parent brand, display order, website, logo, archive/restore.
// Everything is enforced by the database (RLS, column grants, the parent-brand trigger and the
// brand-logos Storage policies); this screen only calls it.

const recordsKey = [...catalogKey, "brand-records"] as const;

function useBrandRecords(api: CatalogAdminApi) {
  return useQuery({
    queryKey: recordsKey,
    queryFn: () => api.listBrandRecords(),
  });
}

export function BrandsAdmin({ api }: { api: CatalogAdminApi }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing)
    return (
      <BrandEditor
        key={editing}
        api={api}
        brandId={editing === "new" ? null : editing}
        onBack={() => setEditing(null)}
        onCreated={setEditing}
      />
    );
  return <BrandList api={api} onOpen={setEditing} />;
}

function LogoPreview({
  brand,
  className = "h-10 w-24",
}: {
  brand: BrandRecord;
  className?: string;
}) {
  const text = useText();
  return (
    <span
      className={`flex shrink-0 items-center justify-center border bg-white p-1 ${className}`}
    >
      {brand.logo_url ? (
        <img
          src={brand.logo_url}
          alt={text(`${brand.name} logo`, `شعار ${brand.name}`)}
          className="max-h-full max-w-full object-contain"
        />
      ) : (
        <span className="text-[10px] text-muted-foreground">
          {text("No logo", "لا شعار")}
        </span>
      )}
    </span>
  );
}

function BrandList({
  api,
  onOpen,
}: {
  api: CatalogAdminApi;
  onOpen: (id: string) => void;
}) {
  const text = useText();
  const { lang } = useStore();
  const brands = useBrandRecords(api);
  const rows = brands.data ?? [];
  const nameOf = (id: string | null) =>
    rows.find((b) => b.id === id)?.name ?? "—";
  const missingLogos = rows.filter((b) => b.is_active && !b.logo_path);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          {text(
            "Brands appear on the storefront in this order. Upload each brand's official logo file (from its website or media kit), unedited.",
            "تظهر العلامات في المتجر بهذا الترتيب. ارفع ملف الشعار الرسمي لكل علامة (من موقعها أو ملفها الإعلامي) دون تعديل.",
          )}
        </p>
        <button className={button} onClick={() => onOpen("new")}>
          <Plus size={16} />
          {text("New brand", "علامة جديدة")}
        </button>
      </div>
      {brands.isPending ? (
        <p role="status">{text("Loading brands…", "جارٍ تحميل العلامات…")}</p>
      ) : brands.isError ? (
        <div role="alert">
          <p>{text("Couldn't load brands.", "تعذر تحميل العلامات.")}</p>
          <button className={button} onClick={() => void brands.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : !rows.length ? (
        <p>{text("No brands yet.", "لا توجد علامات بعد.")}</p>
      ) : (
        <>
          {missingLogos.length > 0 && (
            <p className="border-s-4 border-primary bg-accent p-3 text-sm">
              {text(
                `Logos still needed: ${missingLogos.map((b) => b.name).join(", ")}.`,
                `شعارات مطلوبة: ${missingLogos.map((b) => b.name).join("، ")}.`,
              )}
            </p>
          )}
          <div className="overflow-x-auto border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-3 text-start">{text("Logo", "الشعار")}</th>
                  <th className="p-3 text-start">{text("Brand", "العلامة")}</th>
                  <th className="p-3 text-start">
                    {text("Parent brand", "العلامة الرئيسية")}
                  </th>
                  <th className="p-3 text-end">{text("Order", "الترتيب")}</th>
                  <th className="p-3 text-start">{text("Status", "الحالة")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((b) => (
                  <tr key={b.id} data-brand={b.slug}>
                    <td className="p-3">
                      <LogoPreview brand={b} />
                    </td>
                    <td className="p-3">
                      <button
                        className="text-start font-semibold underline"
                        onClick={() => onOpen(b.id)}
                      >
                        {lang === "ar" && b.name_ar ? b.name_ar : b.name}
                      </button>
                      <span
                        className="block text-xs text-muted-foreground"
                        dir="ltr"
                      >
                        {b.slug}
                      </span>
                    </td>
                    <td className="p-3">
                      {b.parent_id ? nameOf(b.parent_id) : "—"}
                    </td>
                    <td className="p-3 text-end">{b.sort_order}</td>
                    <td className="p-3">
                      <span
                        className={`border px-2 py-1 text-xs font-bold ${b.is_active ? "border-primary text-primary" : "text-muted-foreground"}`}
                      >
                        {b.is_active
                          ? text("Shown", "ظاهرة")
                          : text("Archived", "مؤرشفة")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const emptyBrand: BrandInput = {
  name: "",
  name_ar: "",
  parent_id: null,
  website_url: "",
  sort_order: "0",
};

function BrandEditor({
  api,
  brandId,
  onBack,
  onCreated,
}: {
  api: CatalogAdminApi;
  brandId: string | null;
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const text = useText();
  const brands = useBrandRecords(api);
  const back = (
    <button
      className="inline-flex items-center gap-2 text-sm underline"
      onClick={onBack}
    >
      <ArrowLeft size={16} />
      {text("Back to brands", "العودة للعلامات")}
    </button>
  );
  if (brands.isPending)
    return <p role="status">{text("Loading brand…", "جارٍ تحميل العلامة…")}</p>;
  const record = brandId
    ? (brands.data?.find((b) => b.id === brandId) ?? null)
    : null;
  if (brandId && !record)
    return (
      <div role="alert" className="space-y-3">
        <p>
          {text(
            "Brand not found or not accessible.",
            "العلامة غير موجودة أو غير متاحة.",
          )}
        </p>
        {back}
      </div>
    );
  return (
    <div className="space-y-6">
      {back}
      <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
        <Tag size={22} />
        {record ? record.name : text("New brand", "علامة جديدة")}
      </h2>
      <BrandForm
        api={api}
        record={record}
        all={brands.data ?? []}
        onCreated={onCreated}
      />
      {record ? (
        <>
          <LogoPanel api={api} record={record} />
          <ArchivePanel api={api} record={record} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {text(
            "Upload the logo after the first save.",
            "ارفع الشعار بعد الحفظ الأول.",
          )}
        </p>
      )}
    </div>
  );
}

function useRefreshBrands() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: recordsKey }),
      queryClient.invalidateQueries({ queryKey: [...catalogKey, "brands"] }),
      queryClient.invalidateQueries({ queryKey: ["brands"] }),
    ]);
  };
}

function BrandForm({
  api,
  record,
  all,
  onCreated,
}: {
  api: CatalogAdminApi;
  record: BrandRecord | null;
  all: BrandRecord[];
  onCreated: (id: string) => void;
}) {
  const text = useText();
  const refresh = useRefreshBrands();
  const [form, setForm] = useState<BrandInput>(
    record
      ? {
          name: record.name,
          name_ar: record.name_ar ?? "",
          parent_id: record.parent_id,
          website_url: record.website_url ?? "",
          sort_order: String(record.sort_order),
        }
      : emptyBrand,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<Message | null>(null);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof BrandInput>(key: K, value: BrandInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const hasChildren = !!record && all.some((b) => b.parent_id === record.id);
  // Only top-level brands can be parents, and never the brand itself.
  const parents = all.filter((b) => !b.parent_id && b.id !== record?.id);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found = validateBrand(form);
    setErrors(found);
    setDone("");
    if (Object.keys(found).length) return;
    setBusy(true);
    let id: string | null = null;
    const failure = await attempt(async () => {
      id = await api.saveBrand(record?.id ?? null, form);
    });
    setBusy(false);
    if (failure) return setError(failure);
    setError(null);
    await refresh();
    if (!record && id) onCreated(id);
    else setDone(text("Brand saved.", "تم حفظ العلامة."));
  }

  return (
    <form
      aria-label={text("Brand details", "بيانات العلامة")}
      className={`${panel} grid gap-4 md:grid-cols-2`}
      onSubmit={save}
      noValidate
    >
      <Field
        label={text(
          "Name (as written by the brand)",
          "الاسم (كما تكتبه العلامة)",
        )}
        error={errors["name"]}
      >
        <input
          className={input}
          name="name"
          dir="ltr"
          value={form.name}
          maxLength={100}
          onChange={(e) => set("name", e.target.value)}
        />
      </Field>
      <Field
        label={text("Arabic name", "الاسم بالعربية")}
        error={errors["name_ar"]}
      >
        <input
          className={input}
          name="name_ar"
          dir="rtl"
          value={form.name_ar}
          maxLength={100}
          onChange={(e) => set("name_ar", e.target.value)}
        />
      </Field>
      <Field label={text("Parent brand", "العلامة الرئيسية")}>
        <select
          className={input}
          name="parent_id"
          value={form.parent_id ?? ""}
          disabled={hasChildren}
          onChange={(e) => set("parent_id", e.target.value || null)}
        >
          <option value="">
            {text("None (top-level brand)", "لا شيء (علامة رئيسية)")}
          </option>
          {parents.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {hasChildren && (
          <span className="block text-xs text-muted-foreground">
            {text(
              "This brand has sub-brands, so it stays top-level.",
              "لهذه العلامة علامات فرعية، لذا تبقى علامة رئيسية.",
            )}
          </span>
        )}
      </Field>
      <Field
        label={text(
          "Display order (lower first)",
          "ترتيب العرض (الأصغر أولاً)",
        )}
        error={errors["sort_order"]}
      >
        <input
          className={input}
          name="sort_order"
          inputMode="numeric"
          dir="ltr"
          value={form.sort_order}
          onChange={(e) => set("sort_order", e.target.value)}
        />
      </Field>
      <Field
        label={text("Official website (optional)", "الموقع الرسمي (اختياري)")}
        error={errors["website_url"]}
      >
        <input
          className={input}
          name="website_url"
          type="url"
          dir="ltr"
          placeholder="https://"
          value={form.website_url}
          onChange={(e) => set("website_url", e.target.value)}
        />
      </Field>
      <div className="space-y-1 text-sm">
        <span className="font-semibold">
          {text("Web address", "عنوان الصفحة")}
        </span>
        <p className="py-3 text-muted-foreground" dir="ltr">
          /shop?brand={record?.slug ?? (slugify(form.name) || "…")}
        </p>
      </div>
      <div className="space-y-3 md:col-span-2">
        <Feedback error={error} {...(done ? { ok: done } : {})} />
        <button className={button} disabled={busy}>
          {record
            ? text("Save brand", "حفظ العلامة")
            : text("Create brand", "إنشاء العلامة")}
        </button>
      </div>
    </form>
  );
}

function LogoPanel({
  api,
  record,
}: {
  api: CatalogAdminApi;
  record: BrandRecord;
}) {
  const text = useText();
  const refresh = useRefreshBrands();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const [done, setDone] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setError(null);
    setDone("");
    const failure = await attempt(action);
    setBusy(false);
    setConfirmRemove(false);
    if (failure) setError(failure);
    else setDone(ok);
    await refresh();
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    const problem = checkLogoFile(file);
    if (problem) {
      setDone("");
      setError(errorMessage(problem));
      return;
    }
    await run(
      () => api.uploadBrandLogo(record, file),
      text("Logo uploaded.", "تم رفع الشعار."),
    );
  }

  return (
    <section className={`${panel} space-y-4`}>
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <ImagePlus size={20} />
        {text("Logo", "الشعار")}
      </h3>
      <Feedback error={error} {...(done ? { ok: done } : {})} />
      <div className="flex flex-wrap items-center gap-4">
        <LogoPreview brand={record} className="h-28 w-56" />
        {record.logo_path &&
          (confirmRemove ? (
            <>
              <button
                className={danger}
                disabled={busy}
                onClick={() =>
                  void run(
                    () => api.removeBrandLogo(record),
                    text("Logo removed.", "تمت إزالة الشعار."),
                  )
                }
              >
                {text("Confirm remove", "تأكيد الإزالة")}
              </button>
              <button
                className="underline"
                onClick={() => setConfirmRemove(false)}
              >
                {text("Cancel", "إلغاء")}
              </button>
            </>
          ) : (
            <button
              className={danger}
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
            >
              <Trash2 size={14} />
              {text("Remove logo", "إزالة الشعار")}
            </button>
          ))}
      </div>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          {record.logo_path
            ? text("Replace the logo", "استبدال الشعار")
            : text("Upload the logo", "رفع الشعار")}
        </span>
        <input
          type="file"
          name="logo"
          accept={LOGO_TYPES.join(",")}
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
            `SVG, or PNG/WebP with a transparent background, up to ${MAX_LOGO_BYTES / 1024 / 1024} MB. Use the brand's official file and don't edit, recolour or crop it: logos are trademarks.`,
            `SVG، أو PNG/WebP بخلفية شفافة، حتى ${MAX_LOGO_BYTES / 1024 / 1024} ميغابايت. استخدم الملف الرسمي للعلامة دون تعديل أو تغيير ألوان أو قص: الشعارات علامات تجارية.`,
          )}
        </span>
      </label>
      {busy && <p role="status">{text("Working…", "جارٍ التنفيذ…")}</p>}
    </section>
  );
}

function ArchivePanel({
  api,
  record,
}: {
  api: CatalogAdminApi;
  record: BrandRecord;
}) {
  const text = useText();
  const refresh = useRefreshBrands();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const [done, setDone] = useState("");

  async function toggle() {
    setBusy(true);
    setDone("");
    const failure = await attempt(() =>
      api.setBrandActive(record.id, !record.is_active),
    );
    setBusy(false);
    setError(failure);
    if (!failure)
      setDone(
        record.is_active
          ? text("Brand archived.", "تمت أرشفة العلامة.")
          : text("Brand restored.", "تمت استعادة العلامة."),
      );
    await refresh();
  }

  return (
    <section className={`${panel} space-y-3`}>
      <h3 className="font-display text-xl font-bold">
        {text("Visibility", "الظهور")}
      </h3>
      <Feedback error={error} {...(done ? { ok: done } : {})} />
      <p className="text-sm text-muted-foreground">
        {record.is_active
          ? text(
              "Shown on the storefront. Archiving hides the brand and its name on products; brands are never deleted.",
              "ظاهرة في المتجر. الأرشفة تخفي العلامة واسمها على المنتجات؛ لا تُحذف العلامات أبداً.",
            )
          : text(
              "Archived: hidden from the storefront.",
              "مؤرشفة: مخفية من المتجر.",
            )}
      </p>
      <button
        className={record.is_active ? secondary : button}
        disabled={busy}
        onClick={() => void toggle()}
      >
        {record.is_active
          ? text("Archive brand", "أرشفة العلامة")
          : text("Restore brand", "استعادة العلامة")}
      </button>
    </section>
  );
}

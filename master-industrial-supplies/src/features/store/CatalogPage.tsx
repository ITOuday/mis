import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { AuthContext } from "@/features/auth/context";
import { logSearch } from "@/features/reports/service";
import { catalogService, type CatalogQuery } from "./catalog";
import { pageWindow } from "./pagination";
import { useStore } from "./state";
import { T } from "./translations";
import { StoreShell, ProductCard, Empty, input, useText } from "./ui";
import { BrandBanner } from "./BrandsPage";
import { groupBrands, useBrands } from "./brands";

const BRAND_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const PAGE_SIZE = 9;

function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  const text = useText();
  const cell = "min-w-10 border px-3 py-2 text-sm";
  return (
    <nav
      aria-label={text("Pagination", "الصفحات")}
      className="mt-8 flex flex-wrap items-center justify-center gap-2"
    >
      <button
        className={`${cell} bg-card disabled:opacity-40`}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        {text("Previous", "السابق")}
      </button>
      {pageWindow(page, pages).map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} aria-hidden className="px-1">
            …
          </span>
        ) : (
          <button
            key={n}
            aria-current={page === n ? "page" : undefined}
            aria-label={text(`Page ${n}`, `الصفحة ${n}`)}
            onClick={() => onChange(n)}
            className={`${cell} ${page === n ? "bg-secondary text-secondary-foreground" : "bg-card"}`}
          >
            {n}
          </button>
        ),
      )}
      <button
        className={`${cell} bg-card disabled:opacity-40`}
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {text("Next", "التالي")}
      </button>
    </nav>
  );
}

export function parseCatalogSearch(
  search: Record<string, unknown>,
): CatalogQuery {
  const category =
    (typeof search["category"] === "string" &&
      search["category"].trim() !== "") ||
    typeof search["category"] === "number"
      ? Number(search["category"])
      : NaN;
  const subcategory =
    (typeof search["subcategory"] === "string" &&
      search["subcategory"].trim() !== "") ||
    typeof search["subcategory"] === "number"
      ? Number(search["subcategory"])
      : NaN;
  return {
    ...(typeof search["q"] === "string"
      ? { q: search["q"].slice(0, 200) }
      : {}),
    ...(Number.isInteger(category) && category >= 0 && category < 8
      ? { category }
      : {}),
    ...(Number.isInteger(category) &&
    category >= 0 &&
    category < 8 &&
    Number.isInteger(subcategory) &&
    subcategory >= 0 &&
    subcategory < 4
      ? { subcategory }
      : {}),
    ...(search["sort"] === "price-asc" || search["sort"] === "price-desc"
      ? { sort: search["sort"] }
      : {}),
    ...(search["inStock"] === true || search["inStock"] === "true"
      ? { inStock: true }
      : {}),
    ...(typeof search["brand"] === "string" &&
    search["brand"].length <= 80 &&
    BRAND_SLUG.test(search["brand"])
      ? { brand: search["brand"] }
      : {}),
  };
}
/** The filter form's values as a catalog query (same rules as the URL). */
export function formToCatalogSearch(form: HTMLFormElement): CatalogQuery {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of new FormData(form)) {
    if (typeof value === "string" && value.trim() !== "") raw[key] = value;
  }
  return parseCatalogSearch(raw);
}

export function CatalogPage({
  query,
  search = false,
  onApply,
}: {
  query: CatalogQuery;
  search?: boolean;
  /**
   * Applies new filters without reloading the page (the routes update the URL). Without it the
   * form falls back to a normal page load.
   */
  onApply?: (next: CatalogQuery) => void;
}) {
  const { lang } = useStore();
  const text = useText();
  const queryKey = JSON.stringify(query);
  // Back to page 1 whenever the filters change.
  const [paging, setPaging] = useState({ key: queryKey, page: 1 });
  const page = paging.key === queryKey ? paging.page : 1;
  const setPage = (next: number) => setPaging({ key: queryKey, page: next });
  const { data, isPending, isError, refetch, isPlaceholderData } = useQuery({
    queryKey: ["catalog", query],
    queryFn: () => catalogService.list(query),
    // Keep showing the current products while the new filter loads.
    placeholderData: keepPreviousData,
  });
  // Anonymous search statistics (search text and number of results only), once per search.
  const auth = useContext(AuthContext);
  const logged = useRef<string | null>(null);
  useEffect(() => {
    const q = query.q?.trim();
    if (!q || !data || isPlaceholderData || !auth?.client) return;
    const key = `${q.toLowerCase()}|${queryKey}`;
    if (logged.current === key) return;
    logged.current = key;
    void logSearch(auth.client, q, data.length, lang);
  }, [query.q, queryKey, data, isPlaceholderData, auth?.client, lang]);
  function apply(event: FormEvent<HTMLFormElement>) {
    if (!onApply) return;
    event.preventDefault();
    onApply(formToCatalogSearch(event.currentTarget));
  }
  const brands = useBrands();
  const brandList = brands.data ?? [];
  const brand = query.brand
    ? (brandList.find((b) => b.slug === query.brand) ?? null)
    : null;
  const parent = brand?.parentId
    ? (brandList.find((b) => b.id === brand.parentId) ?? null)
    : null;
  const subBrands = brand
    ? (groupBrands(brandList).find((g) => g.id === brand.id)?.children ?? [])
    : [];
  const title = search
    ? text("Search results", "نتائج البحث")
    : query.category === undefined
      ? brand
        ? brand.name[lang]
        : text("All products", "كل المنتجات")
      : T[lang].catList[query.category]!;
  const subcategory =
    query.category !== undefined && query.subcategory !== undefined
      ? T[lang].subcategories[query.category]?.[query.subcategory]
      : undefined;
  return (
    <StoreShell title={subcategory ?? title} trail={title}>
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside>
          <form
            key={queryKey}
            action={search ? "/search" : "/shop"}
            onSubmit={apply}
            className="space-y-5 border bg-card p-5"
          >
            <h2 className="font-display text-xl font-bold">
              {text("Refine products", "تصفية المنتجات")}
            </h2>
            <label className="block space-y-2 text-sm">
              <span>{text("Search", "بحث")}</span>
              <input className={input} name="q" defaultValue={query.q ?? ""} />
            </label>
            <label className="block space-y-2 text-sm">
              <span>{text("Department", "القسم")}</span>
              <select
                name="category"
                defaultValue={query.category ?? ""}
                className={input}
                onChange={(e) => {
                  const sub =
                    e.currentTarget.form?.elements.namedItem("subcategory");
                  if (sub instanceof HTMLSelectElement) sub.value = "";
                  e.currentTarget.form?.requestSubmit();
                }}
              >
                <option value="">
                  {text("All departments", "كل الأقسام")}
                </option>
                {T[lang].catList.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {query.category !== undefined && (
              <label className="block space-y-2 text-sm">
                <span>{text("Subcategory", "القسم الفرعي")}</span>
                <select
                  className={input}
                  name="subcategory"
                  defaultValue={query.subcategory ?? ""}
                >
                  <option value="">
                    {text("All subcategories", "كل الأقسام الفرعية")}
                  </option>
                  {T[lang].subcategories[query.category]?.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(brandList.length > 0 || query.brand) && (
              <label className="block space-y-2 text-sm">
                <span>{text("Brand", "العلامة التجارية")}</span>
                <select
                  key={brands.isPending ? "loading" : "ready"}
                  className={input}
                  name="brand"
                  defaultValue={query.brand ?? ""}
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                >
                  <option value="">{text("All brands", "كل العلامات")}</option>
                  {groupBrands(brandList).flatMap((group) => [
                    <option key={group.id} value={group.slug}>
                      {group.name[lang]}
                    </option>,
                    ...group.children.map((child) => (
                      <option key={child.id} value={child.slug}>
                        {"\u00a0\u00a0– "}
                        {child.name[lang]}
                      </option>
                    )),
                  ])}
                  {query.brand && !brand && (
                    <option value={query.brand}>{query.brand}</option>
                  )}
                </select>
              </label>
            )}
            <label className="block space-y-2 text-sm">
              <span>{text("Sort by", "ترتيب حسب")}</span>
              <select
                className={input}
                name="sort"
                defaultValue={query.sort ?? ""}
              >
                <option value="">{text("Featured", "منتجات مختارة")}</option>
                <option value="price-asc">
                  {text("Price: low to high", "السعر: من الأقل للأعلى")}
                </option>
                <option value="price-desc">
                  {text("Price: high to low", "السعر: من الأعلى للأقل")}
                </option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="inStock"
                value="true"
                defaultChecked={query.inStock}
              />
              {text("In stock only", "المتوفر فقط")}
            </label>
            <button className="w-full bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">
              {text("Apply filters", "تطبيق التصفية")}
            </button>
            <a
              className="block text-center text-sm underline"
              href={search ? "/search" : "/shop"}
              onClick={(event) => {
                if (!onApply) return;
                event.preventDefault();
                onApply({});
              }}
            >
              {text("Clear filters", "مسح التصفية")}
            </a>
          </form>
        </aside>
        <div
          className={`min-w-0 transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}
          aria-busy={isPlaceholderData || undefined}
        >
          {brand && (
            <BrandBanner brand={brand} parent={parent} subBrands={subBrands} />
          )}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {data?.length ?? "…"} {text("products", "منتج")}
              {query.q && <> · “{query.q}”</>}
            </p>
            <span className="border-s-2 border-primary ps-3 text-xs uppercase tracking-widest">
              {text("Built for the job", "مجهزة للعمل")}
            </span>
          </div>
          {isPending ? (
            <p role="status" className="p-10">
              {text("Loading products…", "جارٍ تحميل المنتجات…")}
            </p>
          ) : isError ? (
            <div role="alert">
              <p>{text("Couldn't load products.", "تعذر تحميل المنتجات.")}</p>
              <button className="underline" onClick={() => refetch()}>
                {text("Try again", "حاول مجدداً")}
              </button>
            </div>
          ) : !data?.length ? (
            <Empty
              title={text("No products found", "لم يتم العثور على منتجات")}
              description={
                query.q
                  ? text(
                      "Check the spelling, use fewer words, or search by brand or product reference (for example a SKU). Removing a filter can also help.",
                      "تحقق من الإملاء، أو استخدم كلمات أقل، أو ابحث باسم العلامة أو مرجع المنتج (مثل رمز الصنف). كما يمكن أن يساعد حذف أحد الفلاتر.",
                    )
                  : text(
                      "Try another search or remove a filter.",
                      "جرّب بحثاً آخر أو احذف أحد الفلاتر.",
                    )
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data
                  .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                  .map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
              </div>
              {data.length > PAGE_SIZE && (
                <Pagination
                  page={page}
                  pages={Math.ceil(data.length / PAGE_SIZE)}
                  onChange={(next) => {
                    setPage(next);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </StoreShell>
  );
}

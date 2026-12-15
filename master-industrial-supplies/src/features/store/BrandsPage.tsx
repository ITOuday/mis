import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import {
  brandHref,
  groupBrands,
  useBrands,
  type Brand,
  type BrandGroup,
} from "./brands";
import { useStore } from "./state";
import { StoreShell, useText } from "./ui";

/**
 * The brand's official logo, shown unaltered, or its name when no logo has been uploaded yet.
 * Logos sit on a white tile because most are designed for light backgrounds.
 */
export function BrandLogo({
  brand,
  size = "md",
}: {
  brand: Brand;
  size?: "sm" | "md" | "lg";
}) {
  const { lang } = useStore();
  const height = size === "lg" ? "h-20" : size === "sm" ? "h-8" : "h-12";
  if (brand.logoUrl)
    return (
      <img
        src={brand.logoUrl}
        alt={brand.name[lang]}
        loading="lazy"
        decoding="async"
        className={`${height} w-auto max-w-full object-contain`}
      />
    );
  return (
    <span
      className={`${size === "lg" ? "text-3xl" : size === "sm" ? "text-sm" : "text-xl"} font-display font-bold uppercase tracking-wide text-secondary`}
      dir="ltr"
    >
      {brand.name.en}
    </span>
  );
}

function BrandTile({ brand }: { brand: BrandGroup }) {
  const { lang } = useStore();
  const text = useText();
  return (
    <li className="flex flex-col border bg-card">
      <a
        href={brandHref(brand.slug)}
        className="slash-sweep flex h-32 items-center justify-center bg-white p-6"
        aria-label={`${brand.name[lang]}: ${text("view products", "عرض المنتجات")}`}
      >
        <BrandLogo brand={brand} />
      </a>
      <div className="flex flex-1 flex-col gap-2 border-t p-4">
        <a
          href={brandHref(brand.slug)}
          className="font-semibold hover:text-primary"
        >
          {brand.name[lang]}
        </a>
        {brand.children.length > 0 && (
          <ul
            aria-label={text(
              `${brand.name.en} brands`,
              `علامات ${brand.name.ar}`,
            )}
            className="flex flex-wrap gap-2"
          >
            {brand.children.map((child) => (
              <li key={child.id}>
                <a
                  href={brandHref(child.slug)}
                  className="inline-block border px-2 py-1 text-xs font-semibold hover:border-primary hover:text-primary"
                >
                  {child.name[lang]}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

export function BrandsPage() {
  const text = useText();
  const brands = useBrands();
  const groups = groupBrands(brands.data ?? []);
  return (
    <StoreShell
      title={text("Our brands", "علاماتنا التجارية")}
      trail={text("Brands", "العلامات")}
    >
      <p className="mb-8 max-w-2xl text-muted-foreground">
        {text(
          "We supply genuine products from these manufacturers. Choose a brand to see its products.",
          "نوفر منتجات أصلية من هذه الشركات المصنعة. اختر علامة لعرض منتجاتها.",
        )}
      </p>
      {brands.isPending ? (
        <p role="status">{text("Loading brands…", "جارٍ تحميل العلامات…")}</p>
      ) : brands.isError ? (
        <div role="alert">
          <p>{text("Couldn't load brands.", "تعذر تحميل العلامات.")}</p>
          <button className="underline" onClick={() => void brands.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : !groups.length ? (
        <p>{text("No brands yet.", "لا توجد علامات بعد.")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {groups.map((brand) => (
            <BrandTile key={brand.id} brand={brand} />
          ))}
        </ul>
      )}
      <p className="mt-10 text-xs text-muted-foreground">
        {text(
          "Brand names and logos are trademarks of their owners and are shown to identify the products we sell.",
          "أسماء العلامات وشعاراتها علامات تجارية مملوكة لأصحابها، وتُعرض للتعريف بالمنتجات التي نبيعها.",
        )}
      </p>
    </StoreShell>
  );
}

/** Home page strip of brand logos. Renders nothing until brands exist. */
export function BrandStrip() {
  const { lang } = useStore();
  const text = useText();
  const brands = useBrands();
  const top = groupBrands(brands.data ?? []);
  if (!top.length) return null;
  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  return (
    <section aria-labelledby="brands-title">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h2
          id="brands-title"
          className="flex items-center gap-3 font-display text-2xl font-bold uppercase rtl:normal-case"
        >
          <span className="h-6 w-1.5 -skew-x-12 bg-primary" />
          {text("Our brands", "علاماتنا التجارية")}
        </h2>
        <a
          href="/brands"
          className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
        >
          {text("All brands", "كل العلامات")}
          <Arrow className="h-4 w-4" />
        </a>
      </div>
      <ul className="grid grid-cols-2 border-s border-t sm:grid-cols-3 lg:grid-cols-6">
        {top.map((brand) => (
          <li key={brand.id} className="border-b border-e bg-white">
            <a
              href={brandHref(brand.slug)}
              className="flex h-24 items-center justify-center p-4 outline-offset-[-2px] hover:outline hover:outline-2 hover:outline-primary"
              aria-label={brand.name[lang]}
            >
              <BrandLogo brand={brand} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Header shown above the product grid when the shop is filtered by a brand. */
export function BrandBanner({
  brand,
  parent,
  subBrands,
}: {
  brand: Brand;
  parent: Brand | null;
  subBrands: Brand[];
}) {
  const { lang } = useStore();
  const text = useText();
  return (
    <section className="mb-6 flex flex-wrap items-center gap-6 border bg-card p-5">
      <div className="flex h-24 w-48 items-center justify-center bg-white p-3">
        <BrandLogo brand={brand} size="lg" />
      </div>
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        {parent && (
          <p className="text-muted-foreground">
            {text("A brand of", "إحدى علامات")}{" "}
            <a
              className="font-semibold underline"
              href={brandHref(parent.slug)}
            >
              {parent.name[lang]}
            </a>
          </p>
        )}
        {subBrands.length > 0 && (
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">
              {text("Includes", "تشمل")}
            </span>
            {subBrands.map((child) => (
              <a
                key={child.id}
                href={brandHref(child.slug)}
                className="border px-2 py-1 text-xs font-semibold hover:border-primary hover:text-primary"
              >
                {child.name[lang]}
              </a>
            ))}
          </p>
        )}
        {brand.website && (
          <a
            href={brand.website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline"
          >
            {text("Manufacturer website", "موقع الشركة المصنعة")}
            <ExternalLink size={14} />
          </a>
        )}
      </div>
      <a
        href="/brands"
        className="inline-flex items-center gap-2 border px-4 py-2 text-sm font-semibold hover:border-primary"
      >
        {text("All brands", "كل العلامات")}
      </a>
    </section>
  );
}

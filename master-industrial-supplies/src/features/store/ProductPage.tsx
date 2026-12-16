import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Minus, Plus, Truck, ShieldCheck, ShoppingCart } from "lucide-react";
import { catalogService, isAvailable, isPriceOnRequest } from "./catalog";
import { useStore } from "./state";
import { T } from "./translations";
import {
  StoreShell,
  Empty,
  Money,
  icons,
  button,
  panel,
  ProductCard,
  availabilityLabel,
  useText,
} from "./ui";
import { QuoteButton } from "@/features/quotes/QuoteButton";
import { brandHref } from "./brands";
import type { Product } from "./catalog";

export function ProductPage({ id }: { id: string }) {
  const { lang, add } = useStore();
  const text = useText();
  const [chosen, setQuantity] = useState<number | null>(null);
  const {
    data: p,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["product", id],
    queryFn: () => catalogService.get(id),
  });
  const related = useQuery({
    queryKey: ["related", p?.category],
    queryFn: () => catalogService.list({ category: p!.category }),
    enabled: !!p,
  });
  if (isPending)
    return (
      <StoreShell title={text("Product details", "تفاصيل المنتج")}>
        <p role="status">{text("Loading product…", "جارٍ تحميل المنتج…")}</p>
      </StoreShell>
    );
  if (isError)
    return (
      <StoreShell title={text("Product details", "تفاصيل المنتج")}>
        <p role="alert">
          {text("Couldn't load this product.", "تعذر تحميل المنتج.")}
        </p>
        <button onClick={() => refetch()} className={button}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </StoreShell>
    );
  if (!p)
    return (
      <StoreShell title={text("Product not found", "المنتج غير موجود")}>
        <Empty
          title={text("Product not found", "المنتج غير موجود")}
          description={text(
            "This reference is not in our catalog.",
            "هذا المرجع غير موجود في الكتالوج.",
          )}
        />
      </StoreShell>
    );
  const Icon = icons[p.category]!;
  const demo = p.source === "demo";
  const available = isAvailable(p);
  const onRequest = isPriceOnRequest(p);
  const max = Math.max(p.minQuantity, Math.min(999, p.maxQuantity));
  const quantity = Math.min(
    max,
    Math.max(p.minQuantity, chosen ?? p.minQuantity),
  );
  return (
    <StoreShell title={p.name[lang]} trail={p.sku}>
      <a
        className="mb-6 inline-block text-sm text-muted-foreground underline"
        href={`/shop?category=${p.category}&subcategory=${p.subcategory}`}
      >
        {T[lang].catList[p.category]} /{" "}
        {T[lang].subcategories[p.category]?.[p.subcategory]}
      </a>
      <div className="grid gap-8 md:grid-cols-2">
        {p.images.length ? (
          <ProductGallery images={p.images} />
        ) : (
          <div className="relative flex min-h-80 items-center justify-center border bg-muted">
            <Icon size={160} strokeWidth={0.8} className="text-secondary/60" />
            <span className="absolute bottom-4 text-xs text-muted-foreground">
              {demo
                ? text(
                    "Illustration · Demo product",
                    "رسم توضيحي · منتج تجريبي",
                  )
                : text("Illustration", "رسم توضيحي")}
            </span>
          </div>
        )}
        <div className={panel}>
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            {p.brand && p.brandSlug ? (
              <a href={brandHref(p.brandSlug)} className="hover:underline">
                {p.brand}
              </a>
            ) : (
              p.brand
            )}
            {p.brand ? " · " : ""}
            {p.sku}
          </p>
          <h2 className="mt-4 font-display text-3xl font-bold">
            {p.name[lang]}
          </h2>
          <p className="mt-4 text-4xl">
            {onRequest ? (
              <span className="font-display font-bold">
                {text("Price on request", "السعر عند الطلب")}
              </span>
            ) : (
              <Money value={p.price} />
            )}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {onRequest
              ? text(
                  "Send us a quote request with the references and quantities you need.",
                  "أرسل لنا طلب عرض سعر بالمراجع والكميات التي تحتاجها.",
                )
              : demo
                ? text(
                    "Sample unit price. Final taxes and delivery require a live quote.",
                    "سعر توضيحي للوحدة. الضرائب والتوصيل النهائيان يتطلبان عرض سعر فعلياً.",
                  )
                : text(
                    "Unit price in LYD. Delivery and taxes are confirmed with your order.",
                    "سعر الوحدة بالدينار الليبي. يتم تأكيد التوصيل والضرائب مع طلبك.",
                  )}
          </p>
          <p
            className={`my-6 text-sm font-semibold ${available || onRequest ? "text-foreground" : "text-destructive"}`}
          >
            {availabilityLabel(p, text)}
            {available && p.stockCount !== null
              ? ` · ${p.stockCount} ${text("available", "قطعة")}`
              : ""}
            {p.minQuantity > 1
              ? ` · ${text("Minimum order", "الحد الأدنى للطلب")}: ${p.minQuantity}`
              : ""}
          </p>
          <div className="flex flex-wrap items-stretch gap-3">
            <div className="flex items-center border">
              <button
                aria-label={text("Decrease quantity", "تقليل الكمية")}
                className="p-3 disabled:opacity-30"
                disabled={quantity <= p.minQuantity}
                onClick={() => setQuantity(quantity - 1)}
              >
                <Minus size={16} />
              </button>
              <input
                aria-label={text("Quantity", "الكمية")}
                className="w-14 bg-transparent text-center"
                type="number"
                min={p.minQuantity}
                max={max}
                value={quantity}
                onChange={(e) =>
                  setQuantity(Math.floor(Number(e.target.value) || 1))
                }
              />
              <button
                aria-label={text("Increase quantity", "زيادة الكمية")}
                disabled={!available || quantity >= max}
                className="p-3 disabled:opacity-30"
                onClick={() => setQuantity(quantity + 1)}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className={button}
              disabled={!available}
              onClick={() => add(p, quantity)}
            >
              <ShoppingCart size={18} />
              {text("Add to cart", "أضف للسلة")}
            </button>
            <QuoteButton
              product={p}
              className={
                available
                  ? "self-center px-2 text-sm font-semibold underline"
                  : button
              }
            >
              {text("Add to quote request", "أضف إلى طلب عرض السعر")}
            </QuoteButton>
            {available && (
              <a className="self-center px-2 text-sm underline" href="/cart">
                {text("View cart", "عرض السلة")}
              </a>
            )}
          </div>
          {p.references.length > 1 && (
            <div className="mt-8 border-t pt-5">
              <h3 className="mb-3 text-sm font-semibold">
                {text(
                  `Available references (${p.references.length})`,
                  `المراجع المتوفرة (${p.references.length})`,
                )}
              </h3>
              <ul
                className="flex max-h-48 flex-wrap gap-2 overflow-y-auto"
                aria-label={text("Product references", "مراجع المنتج")}
              >
                {p.references.map((ref) => (
                  <li
                    key={ref.sku}
                    dir="ltr"
                    className="border px-2 py-1 font-mono text-xs"
                  >
                    {ref.sku}
                  </li>
                ))}
              </ul>
              {onRequest && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {text(
                    "Mention the exact references in your quote request.",
                    "اذكر المراجع الدقيقة في طلب عرض السعر.",
                  )}
                </p>
              )}
            </div>
          )}
          <div className="mt-8 space-y-3 border-t pt-5 text-sm text-muted-foreground">
            <p className="flex items-center gap-2">
              <Truck size={18} />
              {text(
                "Delivery to Tripoli, Benghazi and across Libya",
                "توصيل إلى طرابلس وبنغازي وجميع أنحاء ليبيا",
              )}
            </p>
            <p className="flex items-center gap-2">
              <ShieldCheck size={18} />
              {text(
                "For professional and industrial applications",
                "للاستخدامات المهنية والصناعية",
              )}
            </p>
          </div>
        </div>
      </div>
      <section className="mt-10 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="mb-4 font-display text-2xl font-bold">
            {text("Overview", "نظرة عامة")}
          </h2>
          <p className="leading-relaxed text-muted-foreground">
            {text(
              `${p.name.en}${p.brand ? ` from ${p.brand}` : ""}, part of our ${T.en.catList[p.category]} range. Review the reference and specifications before purchase.${demo ? " This catalog uses illustrative product data; confirm suitability with your supplier." : ""}`,
              `${p.name.ar}${p.brand ? ` من ${p.brand}` : ""} ضمن مجموعة ${T.ar.catList[p.category]}. راجع المرجع والمواصفات قبل الشراء.${demo ? " بيانات هذا الكتالوج توضيحية؛ تأكد من ملاءمة المنتج مع المورّد." : ""}`,
            )}
          </p>
        </div>
        <div>
          <h2 className="mb-4 font-display text-2xl font-bold">
            {text("Specifications", "المواصفات")}
          </h2>
          <dl className="divide-y border bg-card">
            {[
              [text("Reference", "المرجع"), p.sku],
              ...(p.brand ? [[text("Brand", "العلامة"), p.brand]] : []),
              ...p.specs.map((spec) => [spec.label[lang], spec.value[lang]]),
            ].map(([key, value]) => (
              <div
                key={key}
                className="flex justify-between gap-4 px-4 py-3 text-sm"
              >
                <dt className="text-muted-foreground">{key}</dt>
                <dd className="text-end font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      {!!related.data?.some((item) => item.id !== p.id) && (
        <section className="mt-12">
          <h2 className="mb-5 font-display text-2xl font-bold">
            {text("More in this department", "المزيد في هذا القسم")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.data
              .filter((item) => item.id !== p.id)
              .slice(0, 4)
              .map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
          </div>
        </section>
      )}
    </StoreShell>
  );
}

/** Main photo with clickable thumbnails (shown when there is more than one photo). */
function ProductGallery({ images }: { images: Product["images"] }) {
  const { lang } = useStore();
  const text = useText();
  const [index, setIndex] = useState(0);
  const current = images[index] ?? images[0]!;
  return (
    <div className="space-y-3">
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden border bg-muted">
        <img
          src={current.url}
          alt={current.alt[lang]}
          className="h-full w-full object-contain"
        />
      </div>
      {images.length > 1 && (
        <ul
          aria-label={text("Product photos", "صور المنتج")}
          className="flex gap-2 overflow-x-auto"
        >
          {images.map((image, i) => (
            <li key={image.url}>
              <button
                type="button"
                aria-label={text(`Photo ${i + 1}`, `الصورة ${i + 1}`)}
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={`block h-16 w-20 overflow-hidden border bg-muted ${i === index ? "border-primary outline outline-2 outline-primary" : ""}`}
              >
                <img
                  src={image.url}
                  alt=""
                  className="h-full w-full object-contain"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

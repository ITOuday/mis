import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Minus, Plus, Truck, ShieldCheck, ShoppingCart } from "lucide-react";
import { catalogService } from "./catalog";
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
  useText,
} from "./ui";

export function ProductPage({ id }: { id: string }) {
  const { lang, add } = useStore();
  const text = useText();
  const [quantity, setQuantity] = useState(1);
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
        <div className="relative flex min-h-80 items-center justify-center border bg-muted">
          <Icon size={160} strokeWidth={0.8} className="text-secondary/60" />
          <span className="absolute bottom-4 text-xs text-muted-foreground">
            {text("Illustration · Demo product", "رسم توضيحي · منتج تجريبي")}
          </span>
        </div>
        <div className={panel}>
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            {p.brand} · {p.sku}
          </p>
          <h2 className="mt-4 font-display text-3xl font-bold">
            {p.name[lang]}
          </h2>
          <p className="mt-4 text-4xl">
            <Money value={p.price} />
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {text(
              "Sample unit price. Final taxes and delivery require a live quote.",
              "سعر توضيحي للوحدة. الضرائب والتوصيل النهائيان يتطلبان عرض سعر فعلياً.",
            )}
          </p>
          <p
            className={`my-6 text-sm font-semibold ${p.stock ? "text-foreground" : "text-destructive"}`}
          >
            {p.stock
              ? `${text("In stock", "متوفر")} · ${p.stock} ${text("available", "قطعة")}`
              : text("Currently out of stock", "غير متوفر حالياً")}
          </p>
          <div className="flex flex-wrap items-stretch gap-3">
            <div className="flex items-center border">
              <button
                aria-label={text("Decrease quantity", "تقليل الكمية")}
                className="p-3 disabled:opacity-30"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => q - 1)}
              >
                <Minus size={16} />
              </button>
              <input
                aria-label={text("Quantity", "الكمية")}
                className="w-14 bg-transparent text-center"
                type="number"
                min={1}
                max={p.stock || 1}
                value={quantity}
                onChange={(e) =>
                  setQuantity(
                    Math.min(
                      p.stock || 1,
                      Math.max(1, Math.floor(Number(e.target.value) || 1)),
                    ),
                  )
                }
              />
              <button
                aria-label={text("Increase quantity", "زيادة الكمية")}
                disabled={quantity >= p.stock}
                className="p-3 disabled:opacity-30"
                onClick={() => setQuantity((q) => q + 1)}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className={button}
              disabled={!p.stock}
              onClick={() => add(p, quantity)}
            >
              <ShoppingCart size={18} />
              {text("Add to cart", "أضف للسلة")}
            </button>
            <a className="self-center px-2 text-sm underline" href="/cart">
              {text("View cart", "عرض السلة")}
            </a>
          </div>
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
              `${p.name.en} from ${p.brand}, part of our ${T.en.catList[p.category]} range. Review the reference and specifications before purchase. This catalog uses illustrative product data; confirm suitability with your supplier.`,
              `${p.name.ar} من ${p.brand} ضمن مجموعة ${T.ar.catList[p.category]}. راجع المرجع والمواصفات قبل الشراء. بيانات هذا الكتالوج توضيحية؛ تأكد من ملاءمة المنتج مع المورّد.`,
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
              [text("Brand", "العلامة"), p.brand],
              [text("Application", "الاستخدام"), p.specs["supply"]![lang]],
              [text("Condition", "الحالة"), p.specs["condition"]![lang]],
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

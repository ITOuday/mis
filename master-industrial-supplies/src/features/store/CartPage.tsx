import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { catalogService, catalogSource, isAvailable } from "./catalog";
import { useStore } from "./state";
import { StoreShell, Empty, Money, icons, button, panel, useText } from "./ui";

export function useCartProducts() {
  const store = useStore();
  const query = useQuery({
    queryKey: ["catalog", "all"],
    queryFn: () => catalogService.list({}),
  });
  const lines = store.cart.flatMap((line) => {
    const product = query.data?.find((p) => p.id === line.productId);
    return product ? [{ ...line, product }] : [];
  });
  const unavailable = !!query.data && lines.length !== store.cart.length;
  const invalid =
    unavailable ||
    lines.some(
      (l) =>
        !isAvailable(l.product) ||
        l.quantity > l.product.maxQuantity ||
        l.quantity < l.product.minQuantity,
    );
  return {
    ...query,
    ...store,
    lines,
    invalid,
    unavailable,
    subtotal: lines.reduce((sum, l) => sum + l.quantity * l.product.price, 0),
  };
}
export function OrderSummary({
  subtotal,
  children,
}: {
  subtotal: number;
  children?: React.ReactNode;
}) {
  const text = useText();
  return (
    <aside className={`${panel} h-fit`}>
      <h2 className="mb-6 font-display text-2xl font-bold">
        {text("Order summary", "ملخص الطلب")}
      </h2>
      <dl className="space-y-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt>{text("Products subtotal", "المجموع الفرعي")}</dt>
          <dd>
            <Money value={subtotal} />
          </dd>
        </div>
        <div className="flex justify-between gap-4 text-muted-foreground">
          <dt>{text("Delivery & taxes", "التوصيل والضرائب")}</dt>
          <dd>{text("To be confirmed", "يتم التأكيد لاحقاً")}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t pt-4 text-lg">
          <dt>{text("Estimated subtotal", "المجموع التقديري")}</dt>
          <dd>
            <Money value={subtotal} />
          </dd>
        </div>
      </dl>
      <p className="my-5 text-xs leading-relaxed text-muted-foreground">
        {catalogSource === "live"
          ? text(
              "No online payment. Prices and stock are confirmed when you place the order; our team contacts you about delivery.",
              "لا دفع عبر الإنترنت. يتم تأكيد الأسعار والمخزون عند إرسال الطلب، وسيتواصل فريقنا معك بشأن التوصيل.",
            )
          : text(
              "Demo prices only. No payment is collected and no actual order is submitted.",
              "الأسعار تجريبية فقط. لا يتم تحصيل دفعات أو إرسال طلب حقيقي.",
            )}
      </p>
      {children}
    </aside>
  );
}
export function CartPage() {
  const {
    lang,
    ready,
    lines,
    cart,
    update,
    isPending,
    isError,
    refetch,
    invalid,
    unavailable,
    subtotal,
  } = useCartProducts();
  const text = useText();
  return (
    <StoreShell
      title={text("Your cart", "سلة التسوق")}
      trail={text("Cart", "السلة")}
    >
      {!ready || isPending ? (
        <p role="status">{text("Loading your cart…", "جارٍ تحميل السلة…")}</p>
      ) : isError ? (
        <div role="alert">
          <p>{text("Couldn't load your cart.", "تعذر تحميل السلة.")}</p>
          <button onClick={() => refetch()} className={button}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : !cart.length ? (
        <Empty
          title={text("Your cart is empty", "سلتك فارغة")}
          description={text(
            "Find the right supplies for your next job.",
            "اعثر على المستلزمات المناسبة لمهمتك القادمة.",
          )}
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <div>
            {invalid && (
              <p
                role="alert"
                className="mb-5 border border-destructive p-4 text-sm text-destructive"
              >
                {text(
                  "Some items are unavailable or exceed current stock. Update your cart before continuing.",
                  "بعض المنتجات غير متوفرة أو تتجاوز المخزون. حدّث السلة للمتابعة.",
                )}
              </p>
            )}
            {unavailable &&
              cart
                .filter(
                  (l) => !lines.some((item) => item.productId === l.productId),
                )
                .map((l) => (
                  <div
                    key={l.productId}
                    className="mb-3 flex items-center justify-between border p-4"
                  >
                    <span>
                      {text("Unavailable item", "منتج غير متوفر")} (
                      {l.productId})
                    </span>
                    <button
                      className="underline"
                      onClick={() => update(l.productId, 0)}
                    >
                      {text("Remove", "إزالة")}
                    </button>
                  </div>
                ))}
            <div className="divide-y border bg-card">
              {lines.map(({ product: p, quantity }) => {
                const Icon = icons[p.category]!;
                return (
                  <article
                    key={p.id}
                    className="flex flex-wrap items-center gap-4 p-4 sm:p-6"
                  >
                    <a
                      href={`/product/${p.id}`}
                      className="flex h-20 w-20 shrink-0 items-center justify-center bg-muted"
                      aria-label={p.name[lang]}
                    >
                      <Icon size={36} strokeWidth={1.2} />
                    </a>
                    <div className="min-w-32 flex-1">
                      <a
                        className="font-semibold hover:text-primary"
                        href={`/product/${p.id}`}
                      >
                        {p.name[lang]}
                      </a>
                      <p className="my-1 text-xs text-muted-foreground">
                        {p.sku}
                      </p>
                      <Money value={p.price} />
                      {!isAvailable(p) ? (
                        <p className="mt-1 text-xs text-destructive">
                          {text("Out of stock", "غير متوفر")}
                        </p>
                      ) : quantity > p.maxQuantity ? (
                        <p className="mt-1 text-xs text-destructive">
                          {text("Available", "المتوفر")}: {p.maxQuantity}
                        </p>
                      ) : quantity < p.minQuantity ? (
                        <p className="mt-1 text-xs text-destructive">
                          {text("Minimum order", "الحد الأدنى للطلب")}:{" "}
                          {p.minQuantity}
                        </p>
                      ) : null}
                    </div>
                    <QuantityInput
                      label={`${text("Quantity", "الكمية")}: ${p.name[lang]}`}
                      caption={text("Quantity", "الكمية")}
                      quantity={quantity}
                      min={Math.max(1, p.minQuantity)}
                      max={Math.max(1, p.maxQuantity)}
                      onChange={(n) => update(p.id, n)}
                    />
                    <div className="w-24 text-end">
                      <Money value={p.price * quantity} />
                      <button
                        onClick={() => update(p.id, 0)}
                        aria-label={`${text("Remove", "إزالة")}: ${p.name[lang]}`}
                        className="ms-auto mt-3 block p-2 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <a href="/shop" className="mt-6 inline-block text-sm underline">
              {text("Continue shopping", "متابعة التسوق")}
            </a>
          </div>
          <div className="space-y-4">
            <OrderSummary subtotal={subtotal}>
              {invalid ? (
                <button className={`${button} w-full`} disabled>
                  {text("Update cart to continue", "حدّث السلة للمتابعة")}
                </button>
              ) : (
                <a href="/checkout" className={`${button} w-full`}>
                  {text("Proceed to checkout", "المتابعة لإتمام الطلب")}
                </a>
              )}
            </OrderSummary>
            <a
              href="/quote"
              className="block border bg-card p-4 text-center text-sm font-semibold hover:border-primary"
            >
              {text(
                "Need a project quote? Prepare a request",
                "تحتاج عرض سعر لمشروعك؟ جهّز طلبك",
              )}
            </a>
          </div>
        </div>
      )}
    </StoreShell>
  );
}

/**
 * Quantity box that can be cleared while typing. Valid whole numbers are applied as typed (capped at
 * the available stock); on leaving the field an empty or too-small value snaps to the minimum.
 */
export function QuantityInput({
  label,
  caption,
  quantity,
  min,
  max,
  onChange,
}: {
  label: string;
  caption: string;
  quantity: number;
  min: number;
  max: number;
  onChange: (quantity: number) => void;
}) {
  const [draft, setDraft] = useState(String(quantity));
  useEffect(() => setDraft(String(quantity)), [quantity]);
  return (
    <label className="text-xs">
      {caption}
      <input
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isInteger(n) && n > 0)
            onChange(Math.min(max, n));
        }}
        onBlur={() => {
          const n = Number(draft);
          const next =
            draft === "" || !Number.isInteger(n) || n < min
              ? min
              : Math.min(max, n);
          setDraft(String(next));
          if (next !== quantity) onChange(next);
        }}
        className="mt-1 block w-20 border bg-background p-2 text-sm"
      />
    </label>
  );
}

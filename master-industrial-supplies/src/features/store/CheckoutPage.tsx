import { useContext, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, LockKeyhole } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AuthContext } from "@/features/auth/context";
import {
  OrderError,
  placeOrder,
  requestConfirmationEmail,
  type EmailRequestStatus,
  type OrderContact,
  type PlacedOrder,
} from "@/features/orders/service";
import { catalogSource } from "./catalog";
import { useCartProducts, OrderSummary } from "./CartPage";
import { StoreShell, Empty, button, input, panel, Money, useText } from "./ui";

/** Server calls used by checkout; injectable for tests. */
export type CheckoutApi = {
  placeOrder: (input: Parameters<typeof placeOrder>[1]) => Promise<PlacedOrder>;
  requestConfirmationEmail: (orderId: string) => Promise<EmailRequestStatus>;
};
const supabaseCheckoutApi = (client: SupabaseClient): CheckoutApi => ({
  placeOrder: (input) => placeOrder(client, input),
  requestConfirmationEmail: (orderId) =>
    requestConfirmationEmail(client, orderId),
});

// One idempotency key per checkout attempt, kept for the browser tab so a retry after a
// network failure or reload reuses it and cannot create a second order. A changed cart or
// contact details start a new attempt.
const attemptStorageKey = "mis-checkout-attempt";
function idempotencyKeyFor(fingerprint: string) {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(attemptStorageKey) ?? "null",
    ) as {
      fingerprint?: string;
      key?: string;
    } | null;
    if (stored?.fingerprint === fingerprint && stored.key) return stored.key;
  } catch {
    /* Start a new attempt. */
  }
  const key = crypto.randomUUID();
  try {
    sessionStorage.setItem(
      attemptStorageKey,
      JSON.stringify({ fingerprint, key }),
    );
  } catch {
    /* Storage is optional; the key still protects in-tab retries. */
  }
  return key;
}
function forgetAttempt() {
  try {
    sessionStorage.removeItem(attemptStorageKey);
  } catch {
    /* ignore */
  }
}

type CheckoutDraft = {
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  address: string;
  notes: string;
};
// In live mode, public.place_order() receives variant IDs/quantities and the contact details,
// then validates stock and recalculates all prices on the server.
export type OrderDraft = {
  customer: CheckoutDraft;
  items: { productId: string; quantity: number }[];
};
export function CheckoutPage({
  live = catalogSource === "live",
  api,
}: {
  live?: boolean;
  api?: CheckoutApi;
} = {}) {
  const {
    lang,
    ready,
    isPending,
    isError,
    refetch,
    lines,
    invalid,
    subtotal,
    cart,
    clear,
  } = useCartProducts();
  const text = useText();
  const auth = useContext(AuthContext);
  const queryClient = useQueryClient();
  const user = auth?.user ?? null;
  const orderApi =
    api ?? (auth?.client ? supabaseCheckoutApi(auth.client) : null);
  const [step, setStep] = useState<"details" | "review" | "done">("details");
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<OrderError | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [emailStatus, setEmailStatus] = useState<
    EmailRequestStatus | "sending" | null
  >(null);
  const [customer, setCustomer] = useState<CheckoutDraft>({
    name: String(user?.user_metadata?.["full_name"] ?? ""),
    email: user?.email ?? "",
    phone: "",
    company: String(user?.user_metadata?.["company"] ?? ""),
    city: "Tripoli",
    address: "",
    notes: "",
  });
  const [snapshot, setSnapshot] = useState<OrderDraft | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !event.currentTarget.reportValidity() ||
      !customer.name.trim() ||
      !customer.address.trim() ||
      invalid ||
      !lines.length
    )
      return;
    setSnapshot({
      customer: { ...customer },
      items: cart.map((l) => ({ ...l })),
    });
    setStep("review");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function sendEmail(orderId: string) {
    if (!orderApi) return;
    setEmailStatus("sending");
    setEmailStatus(await orderApi.requestConfirmationEmail(orderId));
  }
  async function submitOrder() {
    if (!orderApi || !snapshot || placing) return;
    const contact: OrderContact = { ...snapshot.customer, locale: lang };
    const items = lines.map((l) => ({
      variantId: l.product.variantId ?? "",
      quantity: l.quantity,
    }));
    const key = idempotencyKeyFor(JSON.stringify({ items, contact }));
    setPlacing(true);
    setOrderError(null);
    try {
      const order = await orderApi.placeOrder({
        items,
        contact,
        idempotencyKey: key,
      });
      // The order is committed: clear the cart and the attempt, then request the email.
      forgetAttempt();
      clear();
      setPlaced(order);
      setStep("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      await sendEmail(order.order_id);
    } catch (error) {
      const failure =
        error instanceof OrderError ? error : new OrderError("unknown");
      setOrderError(failure);
      if (
        failure.code === "insufficient_stock" ||
        failure.code === "product_unavailable" ||
        failure.code === "below_min_order_qty"
      ) {
        forgetAttempt();
        void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      }
    } finally {
      setPlacing(false);
    }
  }
  const errorText = (error: OrderError) => {
    switch (error.code) {
      case "insufficient_stock":
        return text(
          `Not enough stock for ${error.detail ?? "an item"}. Your cart was not ordered; please update it.`,
          `لا يوجد مخزون كافٍ للمنتج ${error.detail ?? ""}. لم يتم إرسال الطلب؛ يرجى تحديث السلة.`,
        );
      case "product_unavailable":
        return text(
          "A product in your cart is no longer available. Please update your cart.",
          "أحد المنتجات في السلة لم يعد متوفراً. يرجى تحديث السلة.",
        );
      case "below_min_order_qty":
        return text(
          `The quantity for ${error.detail ?? "an item"} is below its minimum order.`,
          `كمية المنتج ${error.detail ?? ""} أقل من الحد الأدنى للطلب.`,
        );
      case "invalid_contact":
        return text(
          `Please check your ${error.detail ?? "details"}.`,
          "يرجى مراجعة بيانات التواصل.",
        );
      case "email_not_verified":
        return text(
          "Please verify your email address before ordering.",
          "يرجى تأكيد بريدك الإلكتروني قبل الطلب.",
        );
      case "not_authenticated":
        return text(
          "Your session has ended. Please sign in again.",
          "انتهت الجلسة. يرجى تسجيل الدخول مجدداً.",
        );
      case "network":
        return text(
          "We couldn't reach the server. Your order may not have been placed; retrying is safe and will not create a duplicate.",
          "تعذر الاتصال بالخادم. إعادة المحاولة آمنة ولن تنشئ طلباً مكرراً.",
        );
      default:
        return text(
          "Something went wrong while placing your order. Retrying is safe and will not create a duplicate.",
          "حدث خطأ أثناء إرسال الطلب. إعادة المحاولة آمنة ولن تنشئ طلباً مكرراً.",
        );
    }
  };
  const fields = [
    ["name", text("Full name", "الاسم الكامل"), "text", true],
    ["email", text("Email address", "البريد الإلكتروني"), "email", true],
    ["phone", text("Phone number", "رقم الهاتف"), "tel", true],
    ["company", text("Company (optional)", "الشركة (اختياري)"), "text", false],
  ] as const;
  return (
    <StoreShell
      title={text("Checkout", "إتمام الطلب")}
      trail={text("Checkout", "إتمام الطلب")}
    >
      <p className="mb-6 border-s-4 border-primary bg-accent p-4 text-sm">
        {live
          ? text(
              "No online payment is taken. After you place the order, our team contacts you to confirm delivery and final pricing.",
              "لا يتم تحصيل أي دفعة عبر الإنترنت. بعد إرسال الطلب سيتواصل فريقنا معك لتأكيد التوصيل والسعر النهائي.",
            )
          : text(
              "Demo checkout — do not enter sensitive information. Nothing is sent to a server and no payment is taken.",
              "إتمام طلب تجريبي — لا تدخل معلومات حساسة. لا يتم إرسال أي بيانات إلى خادم أو تحصيل أي دفعات.",
            )}
      </p>
      {live && step === "done" && placed ? (
        <div className={`${panel} mx-auto max-w-2xl text-center`}>
          <CheckCircle2 size={56} className="mx-auto text-primary" />
          <h2 className="mt-6 font-display text-3xl font-bold">
            {text("Order received", "تم استلام طلبك")}
          </h2>
          <p className="mt-4 text-lg">
            {text("Order number", "رقم الطلب")}:{" "}
            <strong data-testid="order-number">{placed.order_number}</strong>
          </p>
          <p className="mt-2">
            {text("Products subtotal", "إجمالي المنتجات")}:{" "}
            <Money value={placed.total_lyd} />
          </p>
          <p className="my-5 text-muted-foreground">
            {text(
              "No payment has been taken. Our team will contact you to confirm availability, delivery and final pricing.",
              "لم يتم تحصيل أي دفعة. سيتواصل فريقنا معك لتأكيد التوفر والتوصيل والسعر النهائي.",
            )}
          </p>
          <p role="status" className="mb-5 text-sm">
            {emailStatus === "sending" || emailStatus === "in_progress"
              ? text(
                  "Sending your confirmation email…",
                  "جارٍ إرسال بريد التأكيد…",
                )
              : emailStatus === "sent" || emailStatus === "already_sent"
                ? text(
                    `A confirmation email was sent to ${user?.email ?? "your account email"}.`,
                    `تم إرسال بريد التأكيد إلى ${user?.email ?? "بريد حسابك"}.`,
                  )
                : emailStatus === "not_configured"
                  ? text(
                      "Your order is saved. Email confirmations are not enabled yet; you can see the order in your account.",
                      "تم حفظ طلبك. رسائل التأكيد غير مفعّلة بعد؛ يمكنك رؤية الطلب في حسابك.",
                    )
                  : emailStatus
                    ? text(
                        "Your order is saved, but we couldn't send the confirmation email.",
                        "تم حفظ طلبك، لكن تعذر إرسال بريد التأكيد.",
                      )
                    : null}
          </p>
          {(emailStatus === "failed" || emailStatus === "error") && (
            <button
              className={`${button} mb-5`}
              onClick={() => void sendEmail(placed.order_id)}
            >
              {text("Retry confirmation email", "إعادة إرسال بريد التأكيد")}
            </button>
          )}
          <div>
            <a href="/account" className={button}>
              {text("View my orders", "عرض طلباتي")}
            </a>
            <a href="/shop" className="ms-5 underline">
              {text("Continue shopping", "متابعة التسوق")}
            </a>
          </div>
        </div>
      ) : live && (!auth || auth.loading) ? (
        <p role="status">
          {text("Checking your account…", "جارٍ التحقق من حسابك…")}
        </p>
      ) : live && !orderApi ? (
        <div role="alert" className={panel}>
          {text(
            "Ordering is temporarily unavailable. Please contact us.",
            "الطلب غير متاح مؤقتاً. يرجى التواصل معنا.",
          )}
        </div>
      ) : live && !user ? (
        <div className={`${panel} mx-auto max-w-2xl text-center`}>
          <LockKeyhole size={40} className="mx-auto text-primary" />
          <h2 className="mt-4 font-display text-2xl font-bold">
            {text("Sign in to place your order", "سجّل الدخول لإرسال طلبك")}
          </h2>
          <p className="my-4 text-muted-foreground">
            {text(
              "Orders are linked to your professional account so you can follow them and receive confirmations.",
              "ترتبط الطلبات بحسابك المهني لتتمكن من متابعتها واستلام التأكيدات.",
            )}
          </p>
          <a className={button} href="/account?mode=signin&redirect=/checkout">
            {text("Sign in", "تسجيل الدخول")}
          </a>
          <a
            className="ms-5 underline"
            href="/account?mode=register&redirect=/checkout"
          >
            {text("Create an account", "إنشاء حساب")}
          </a>
        </div>
      ) : live && user && !user.email_confirmed_at ? (
        <div role="alert" className={panel}>
          {text(
            "Please verify your email address before ordering. Check your inbox for the confirmation link.",
            "يرجى تأكيد بريدك الإلكتروني قبل الطلب. تحقق من صندوق الوارد.",
          )}
        </div>
      ) : step === "done" ? (
        <div className={`${panel} mx-auto max-w-2xl text-center`}>
          <CheckCircle2 size={56} className="mx-auto text-primary" />
          <h2 className="mt-6 font-display text-3xl font-bold">
            {text(
              "Demo order preview complete",
              "اكتملت معاينة الطلب التجريبي",
            )}
          </h2>
          <p className="my-5 text-muted-foreground">
            {text(
              "No real order has been placed. Your cart is still saved for later. A live orders API can be connected to this flow.",
              "لم يتم إرسال طلب حقيقي. لا تزال سلتك محفوظة. يمكن ربط هذه الخطوات بواجهة طلبات فعلية لاحقاً.",
            )}
          </p>
          <a href="/shop" className={button}>
            {text("Continue shopping", "متابعة التسوق")}
          </a>
          <a href="/cart" className="ms-5 underline">
            {text("View cart", "عرض السلة")}
          </a>
        </div>
      ) : !ready || isPending ? (
        <p role="status">
          {text("Loading checkout…", "جارٍ تحميل صفحة الطلب…")}
        </p>
      ) : isError ? (
        <div role="alert">
          <p>{text("Couldn't load checkout.", "تعذر تحميل صفحة الطلب.")}</p>
          <button onClick={() => refetch()} className={button}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : !lines.length ? (
        <Empty
          title={text("Your cart is empty", "سلتك فارغة")}
          description={text(
            "Add products before checkout.",
            "أضف منتجات قبل إتمام الطلب.",
          )}
        />
      ) : invalid ? (
        <div role="alert" className={panel}>
          <h2 className="text-xl font-bold">
            {text("Your cart needs attention", "تحتاج السلة إلى تحديث")}
          </h2>
          <p className="my-4">
            {text(
              "Please check quantities and unavailable products before checkout.",
              "يرجى مراجعة الكميات والمنتجات غير المتوفرة.",
            )}
          </p>
          <a className={button} href="/cart">
            {text("Return to cart", "العودة للسلة")}
          </a>
        </div>
      ) : (
        <>
          <ol className="mb-8 flex gap-6 text-sm font-semibold">
            <li
              className={
                step === "details" ? "text-primary" : "text-muted-foreground"
              }
            >
              01 · {text("Delivery details", "بيانات التوصيل")}
            </li>
            <li
              className={
                step === "review" ? "text-primary" : "text-muted-foreground"
              }
            >
              02 ·{" "}
              {live
                ? text("Review and place order", "المراجعة وإرسال الطلب")
                : text("Review demo order", "مراجعة الطلب التجريبي")}
            </li>
          </ol>
          <div className="grid items-start gap-8 lg:grid-cols-[1fr_360px]">
            {step === "details" ? (
              <form onSubmit={review} className={`${panel} space-y-6`}>
                <h2 className="font-display text-2xl font-bold">
                  {text("Contact & delivery", "التواصل والتوصيل")}
                </h2>
                <div className="grid gap-5 sm:grid-cols-2">
                  {fields.map(([key, label, type, required]) => (
                    <label key={key} className="block space-y-2 text-sm">
                      <span>
                        {label}
                        {required && " *"}
                      </span>
                      <input
                        className={input}
                        type={type}
                        required={required}
                        minLength={key === "phone" ? 6 : 2}
                        maxLength={150}
                        autoComplete={
                          key === "name"
                            ? "name"
                            : key === "company"
                              ? "organization"
                              : key === "phone"
                                ? "tel"
                                : "email"
                        }
                        value={customer[key]}
                        onChange={(e) =>
                          setCustomer({ ...customer, [key]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                <label className="block space-y-2 text-sm">
                  <span>{text("Delivery city", "مدينة التوصيل")} *</span>
                  <select
                    required
                    className={input}
                    value={customer.city}
                    onChange={(e) =>
                      setCustomer({ ...customer, city: e.target.value })
                    }
                  >
                    {[
                      ["Tripoli", "طرابلس"],
                      ["Benghazi", "بنغازي"],
                      ["Misrata", "مصراتة"],
                      ["Other", "مدينة أخرى"],
                    ].map(([en, ar]) => (
                      <option key={en} value={en}>
                        {text(en!, ar!)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-2 text-sm">
                  <span>{text("Delivery address", "عنوان التوصيل")} *</span>
                  <textarea
                    required
                    minLength={8}
                    maxLength={500}
                    autoComplete="street-address"
                    rows={3}
                    className={input}
                    value={customer.address}
                    onChange={(e) =>
                      setCustomer({ ...customer, address: e.target.value })
                    }
                  />
                </label>
                <label className="block space-y-2 text-sm">
                  <span>
                    {text(
                      "Delivery notes (optional)",
                      "ملاحظات التوصيل (اختياري)",
                    )}
                  </span>
                  <textarea
                    className={input}
                    maxLength={1000}
                    rows={2}
                    value={customer.notes}
                    onChange={(e) =>
                      setCustomer({ ...customer, notes: e.target.value })
                    }
                  />
                </label>
                <div className="border bg-muted p-4 text-sm">
                  <p className="flex items-center gap-2 font-semibold">
                    <LockKeyhole size={16} />
                    {text("Payment is not enabled", "الدفع غير مفعّل")}
                  </p>
                  <p className="mt-2 text-muted-foreground">
                    {live
                      ? text(
                          "No card information is requested. Payment and delivery are arranged with our team after you order.",
                          "لا نطلب بيانات بطاقات. يتم ترتيب الدفع والتوصيل مع فريقنا بعد الطلب.",
                        )
                      : text(
                          "Payment and delivery options will be provided by the future backend. No card information is requested.",
                          "ستُقدَّم خيارات الدفع والتوصيل من النظام لاحقاً. لا نطلب بيانات بطاقات.",
                        )}
                  </p>
                </div>
                <button className={button}>
                  {live
                    ? text("Review order", "مراجعة الطلب")
                    : text("Review demo order", "مراجعة الطلب التجريبي")}
                </button>
              </form>
            ) : (
              <section className={`${panel} space-y-6`}>
                <h2 className="font-display text-2xl font-bold">
                  {text("Review your details", "مراجعة البيانات")}
                </h2>
                <div className="flex items-start justify-between gap-4">
                  <address className="whitespace-pre-wrap text-sm not-italic leading-7">
                    {snapshot?.customer.name}
                    <br />
                    {snapshot?.customer.company && (
                      <>
                        {snapshot.customer.company}
                        <br />
                      </>
                    )}
                    {snapshot?.customer.email}
                    <br />
                    {snapshot?.customer.phone}
                    <br />
                    {snapshot?.customer.city}
                    <br />
                    {snapshot?.customer.address}
                  </address>
                  <button
                    className="text-sm underline"
                    onClick={() => setStep("details")}
                  >
                    {text("Edit", "تعديل")}
                  </button>
                </div>
                {snapshot?.customer.notes && (
                  <p className="whitespace-pre-wrap border-t pt-4 text-sm">
                    {snapshot.customer.notes}
                  </p>
                )}
                <ul className="divide-y border-y">
                  {lines.map((l) => (
                    <li
                      key={l.productId}
                      className="flex justify-between gap-4 py-4 text-sm"
                    >
                      <span>
                        {l.product.name[lang]} × {l.quantity}
                      </span>
                      <Money value={l.product.price * l.quantity} />
                    </li>
                  ))}
                </ul>
                <label className="flex items-start gap-3 text-sm">
                  <input
                    className="mt-1"
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  {live
                    ? text(
                        "I confirm this order. No payment is taken online; the team will contact me about delivery.",
                        "أؤكد هذا الطلب. لا يتم الدفع عبر الإنترنت؛ سيتواصل الفريق معي بشأن التوصيل.",
                      )
                    : text(
                        "I understand this is a demo and no actual order will be placed.",
                        "أفهم أن هذه تجربة ولن يتم إرسال طلب حقيقي.",
                      )}
                </label>
                {live && orderError && (
                  <div
                    role="alert"
                    className="border border-destructive p-4 text-sm text-destructive"
                  >
                    <p>{errorText(orderError)}</p>
                    {[
                      "insufficient_stock",
                      "product_unavailable",
                      "below_min_order_qty",
                    ].includes(orderError.code) && (
                      <a href="/cart" className="mt-2 inline-block underline">
                        {text("Return to cart", "العودة للسلة")}
                      </a>
                    )}
                  </div>
                )}
                {live ? (
                  <button
                    disabled={!confirmed || placing}
                    onClick={() => void submitOrder()}
                    className={button}
                  >
                    {placing
                      ? text("Placing order…", "جارٍ إرسال الطلب…")
                      : orderError
                        ? text(
                            "Retry placing order",
                            "إعادة محاولة إرسال الطلب",
                          )
                        : text("Place order", "إرسال الطلب")}
                  </button>
                ) : (
                  <button
                    disabled={!confirmed}
                    onClick={() => {
                      if (confirmed) {
                        setStep("done");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }
                    }}
                    className={button}
                  >
                    {text("Complete demo preview", "إكمال المعاينة التجريبية")}
                  </button>
                )}
              </section>
            )}
            <OrderSummary subtotal={subtotal} />
          </div>
        </>
      )}
    </StoreShell>
  );
}

import { useState, type FormEvent } from "react";
import { CheckCircle2, LockKeyhole } from "lucide-react";
import { useCartProducts, OrderSummary } from "./CartPage";
import { StoreShell, Empty, button, input, panel, Money, useText } from "./ui";

type CheckoutDraft = {
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  address: string;
  notes: string;
};
// A future orders API should accept this payload and product IDs/quantities, then
// validate stock and recalculate all prices on the server. No customer data is persisted.
export type OrderDraft = {
  customer: CheckoutDraft;
  items: { productId: string; quantity: number }[];
};
export function CheckoutPage() {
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
  } = useCartProducts();
  const text = useText();
  const [step, setStep] = useState<"details" | "review" | "done">("details");
  const [customer, setCustomer] = useState<CheckoutDraft>({
    name: "",
    email: "",
    phone: "",
    company: "",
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
        {text(
          "Demo checkout — do not enter sensitive information. Nothing is sent to a server and no payment is taken.",
          "إتمام طلب تجريبي — لا تدخل معلومات حساسة. لا يتم إرسال أي بيانات إلى خادم أو تحصيل أي دفعات.",
        )}
      </p>
      {step === "done" ? (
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
              02 · {text("Review demo order", "مراجعة الطلب التجريبي")}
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
                    {text(
                      "Payment and delivery options will be provided by the future backend. No card information is requested.",
                      "ستُقدَّم خيارات الدفع والتوصيل من النظام لاحقاً. لا نطلب بيانات بطاقات.",
                    )}
                  </p>
                </div>
                <button className={button}>
                  {text("Review demo order", "مراجعة الطلب التجريبي")}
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
                  {text(
                    "I understand this is a demo and no actual order will be placed.",
                    "أفهم أن هذه تجربة ولن يتم إرسال طلب حقيقي.",
                  )}
                </label>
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
              </section>
            )}
            <OrderSummary subtotal={subtotal} />
          </div>
        </>
      )}
    </StoreShell>
  );
}

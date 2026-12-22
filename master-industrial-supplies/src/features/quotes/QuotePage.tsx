import { newUuid } from "@/lib/uuid";
import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, ClipboardList } from "lucide-react";
import { useAuth } from "@/features/auth/useAuth";
import { useCartProducts } from "@/features/store/CartPage";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";
import { RequirementsField } from "./RequirementsField";
import { QuoteListEditor } from "./QuoteListEditor";
import { clearQuoteList, useQuoteList } from "./quoteList";
import {
  submitQuote,
  type QuoteInput,
  type QuoteSubmitResult,
} from "./service";

// Public quote request form. Anyone can send one (no account needed); signed-in customers get
// their details pre-filled. Nothing is emailed at submission: an admin reviews the request first,
// then the customer is emailed that it is being handled, and the team follows up by hand.

export type QuoteSubmitter = (
  input: QuoteInput,
  idempotencyKey: string,
) => Promise<QuoteSubmitResult>;

const fieldNames: Record<string, [string, string]> = {
  name: ["full name", "الاسم الكامل"],
  email: ["email", "البريد الإلكتروني"],
  phone: ["phone number", "رقم الهاتف"],
  company: ["company", "الشركة"],
  city: ["city", "المدينة"],
  requirements: ["product requirements", "متطلبات المنتجات"],
  timeline: ["preferred timeline", "الموعد المفضل"],
  items: ["cart items", "منتجات السلة"],
};

export function QuotePage({ submit }: { submit?: QuoteSubmitter } = {}) {
  const text = useText();
  const { client, user } = useAuth();
  const { lang, lines, ready, isPending } = useCartProducts();
  const send: QuoteSubmitter | null =
    submit ?? (client ? (i, k) => submitQuote(client, i, k) : null);
  // One key per request: a retry after a network error cannot create a duplicate.
  const key = useRef<string>(newUuid());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{
    reference: string | null;
    email: string;
  } | null>(null);
  const [includeCart, setIncludeCart] = useState(true);
  const quoteLines = useQuoteList();

  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const prefill = {
    name: typeof meta["full_name"] === "string" ? meta["full_name"] : "",
    company: typeof meta["company"] === "string" ? meta["company"] : "",
    email: user?.email ?? "",
  };
  const cartItems = lines.map((l) => ({
    sku: l.product.sku,
    name: l.product.name[lang],
    quantity: l.quantity,
  }));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    const value = (k: string) => (data[k] ?? "").trim();
    // Products from the quotation cart first, then the shopping cart (if included); one line
    // per reference.
    const listed = [
      ...quoteLines.map((l) => ({
        sku: l.sku,
        name: l.name[lang],
        quantity: l.quantity,
      })),
      ...(includeCart ? cartItems : []),
    ].filter((item, i, all) => all.findIndex((x) => x.sku === item.sku) === i);
    const requirements =
      value("requirements") ||
      (listed.length
        ? text(
            "Quote requested for the products listed.",
            "طلب عرض سعر للمنتجات المدرجة.",
          )
        : "");
    if (
      !value("name") ||
      !value("email") ||
      !value("city") ||
      requirements.length < 10
    ) {
      setError(
        text(
          "Please fill in your name, email and city, and add products or describe what you need (at least 10 characters).",
          "يرجى إدخال الاسم والبريد الإلكتروني والمدينة، وإضافة منتجات أو وصف ما تحتاجه (10 أحرف على الأقل).",
        ),
      );
      return;
    }
    // Hidden field that people never see: if it is filled, a bot sent the form.
    if (value("website")) {
      setSent({ reference: null, email: value("email") });
      return;
    }
    if (!send) {
      setError(
        text(
          "Quote requests can't be sent right now. Please contact us by phone or email.",
          "لا يمكن إرسال طلبات عروض الأسعار حالياً. يرجى التواصل معنا بالهاتف أو البريد الإلكتروني.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    const result = await send(
      {
        name: value("name"),
        email: value("email"),
        phone: value("phone"),
        company: value("company"),
        city: value("city"),
        requirements: value("requirements")
          ? (data["requirements"] ?? "")
          : requirements,
        timeline: value("timeline"),
        locale: lang,
        items: listed.slice(0, 100),
      },
      key.current,
    );
    setBusy(false);
    if (result.ok) {
      setSent({ reference: result.reference, email: value("email") });
      clearQuoteList();
      return;
    }
    if (result.error === "rate_limited")
      setError(
        text(
          "You have sent several requests today. Our team will contact you about them; for anything urgent, please call or email us.",
          "أرسلت عدة طلبات اليوم. سيتواصل معك فريقنا بشأنها؛ للأمور العاجلة يرجى الاتصال بنا أو مراسلتنا.",
        ),
      );
    else if (result.error === "invalid_request") {
      const field = result.field ? fieldNames[result.field] : undefined;
      setError(
        field
          ? text(
              `Please check your ${field[0]}.`,
              `يرجى التحقق من ${field[1]}.`,
            )
          : text(
              "Please check the form and try again.",
              "يرجى مراجعة النموذج والمحاولة مجدداً.",
            ),
      );
    } else
      setError(
        text(
          "Your request could not be sent. Check your connection and try again; it will not be sent twice.",
          "تعذر إرسال طلبك. تحقق من الاتصال وحاول مجدداً؛ لن يُرسل مرتين.",
        ),
      );
  }

  return (
    <StoreShell
      title={text("Request a quote", "اطلب عرض سعر")}
      trail={text("Quote request", "طلب عرض سعر")}
      company
    >
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        <div className={panel}>
          {sent ? (
            <section role="status" className="space-y-5">
              <CheckCircle2 className="text-primary" size={40} />
              <h2 className="font-display text-2xl font-bold">
                {text("Request sent — thank you", "تم إرسال الطلب — شكراً لك")}
              </h2>
              {sent.reference && (
                <p>
                  {text("Your reference:", "المرجع:")}{" "}
                  <strong dir="ltr">{sent.reference}</strong>
                </p>
              )}
              <p className="leading-7">
                {text(
                  `Our team will review your request and email you at ${sent.email} once it is being handled, then contact you to agree the final prices and details. No order has been placed and nothing is due.`,
                  `سيراجع فريقنا طلبك ويراسلك على ${sent.email} عند بدء معالجته، ثم يتواصل معك للاتفاق على الأسعار والتفاصيل النهائية. لم يتم إنشاء أي طلب شراء ولا يوجد أي مبلغ مستحق.`,
                )}
              </p>
              <div className="flex flex-wrap gap-3">
                <a className={button} href="/shop">
                  {text("Continue browsing", "متابعة التصفح")}
                </a>
                <button
                  className="border px-5 py-3 text-sm font-semibold hover:border-primary"
                  onClick={() => {
                    key.current = newUuid();
                    setSent(null);
                  }}
                >
                  {text("Send another request", "إرسال طلب آخر")}
                </button>
              </div>
            </section>
          ) : (
            <form
              key={user?.id ?? "guest"}
              method="post"
              onSubmit={(e) => void onSubmit(e)}
              className="relative space-y-5"
              aria-label={text("Quote request form", "نموذج طلب عرض سعر")}
            >
              <h2 className="font-display text-2xl font-bold">
                {text("Tell us what you need", "أخبرنا بما تحتاجه")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {text(
                  "No account needed. We reply by email and phone with prices and availability.",
                  "لا حاجة إلى حساب. نرد بالبريد الإلكتروني والهاتف بالأسعار والتوفر.",
                )}
              </p>
              <div className="grid gap-5 sm:grid-cols-2">
                {(
                  [
                    [
                      "name",
                      "Full name",
                      "الاسم الكامل",
                      "text",
                      true,
                      prefill.name,
                      "name",
                    ],
                    [
                      "email",
                      "Email",
                      "البريد الإلكتروني",
                      "email",
                      true,
                      prefill.email,
                      "email",
                    ],
                    [
                      "phone",
                      "Phone (recommended)",
                      "الهاتف (يُنصح به)",
                      "tel",
                      false,
                      "",
                      "tel",
                    ],
                    [
                      "company",
                      "Company (optional)",
                      "الشركة (اختياري)",
                      "text",
                      false,
                      prefill.company,
                      "organization",
                    ],
                    [
                      "city",
                      "Delivery city",
                      "مدينة التوصيل",
                      "text",
                      true,
                      "",
                      "address-level2",
                    ],
                  ] as const
                ).map(
                  ([name, en, ar, type, required, initial, autoComplete]) => (
                    <label key={name} className="block space-y-2 text-sm">
                      <span>
                        {text(en, ar)}
                        {required ? " *" : ""}
                      </span>
                      <input
                        name={name}
                        type={type}
                        required={required}
                        defaultValue={initial}
                        autoComplete={autoComplete}
                        minLength={
                          name === "phone" ? 6 : required ? 2 : undefined
                        }
                        maxLength={
                          name === "email" ? 254 : name === "phone" ? 25 : 150
                        }
                        {...(name === "phone"
                          ? { pattern: "\\+?[0-9 ()\\-]{6,25}", dir: "ltr" }
                          : {})}
                        className={input}
                      />
                    </label>
                  ),
                )}
              </div>
              <RequirementsField required={!quoteLines.length} />
              <QuoteListEditor lines={quoteLines} />
              {ready && !isPending && cartItems.length > 0 && (
                <fieldset className="space-y-2 border p-4 text-sm">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      name="include_cart"
                      checked={includeCart}
                      onChange={(e) => setIncludeCart(e.target.checked)}
                    />
                    {text(
                      `Include the ${cartItems.length} item(s) in my cart`,
                      `تضمين ${cartItems.length} من منتجات سلتي`,
                    )}
                  </label>
                  {includeCart && (
                    <ul className="space-y-1 ps-6 text-muted-foreground">
                      {cartItems.map((item) => (
                        <li key={item.sku}>
                          {item.name} <span dir="ltr">({item.sku})</span> ×{" "}
                          {item.quantity}
                        </li>
                      ))}
                    </ul>
                  )}
                </fieldset>
              )}
              <label className="block space-y-2 text-sm">
                <span>
                  {text(
                    "Preferred timeline (optional)",
                    "الموعد المفضل (اختياري)",
                  )}
                </span>
                <input
                  name="timeline"
                  maxLength={200}
                  className={input}
                  placeholder={text(
                    "For example: within 3 weeks",
                    "مثلاً: خلال 3 أسابيع",
                  )}
                />
              </label>
              {/* Spam trap: hidden from people and screen readers. */}
              <div
                aria-hidden="true"
                className="absolute -start-[10000px] h-px w-px overflow-hidden"
              >
                <label>
                  Website
                  <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                {text(
                  "We use these details only to answer your request. Don't include passwords or payment details.",
                  "نستخدم هذه البيانات للرد على طلبك فقط. لا تُدرج كلمات مرور أو بيانات دفع.",
                )}
              </p>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <button disabled={busy} className={button}>
                {busy
                  ? text("Sending…", "جارٍ الإرسال…")
                  : text("Send quote request", "إرسال طلب عرض السعر")}
              </button>
            </form>
          )}
        </div>
        <aside className="space-y-6">
          <div className={`${panel} bg-secondary text-secondary-foreground`}>
            <ClipboardList size={36} className="mb-5 text-primary" />
            <h2 className="font-display text-2xl font-bold">
              {text("What happens next", "ماذا يحدث بعد ذلك")}
            </h2>
            <ol className="mt-5 list-inside list-decimal space-y-4 text-sm leading-7 text-secondary-foreground/75">
              {[
                ["Our team reviews your request.", "يراجع فريقنا طلبك."],
                [
                  "You get an email confirming it is being handled.",
                  "تصلك رسالة بريد إلكتروني تؤكد أنه قيد المعالجة.",
                ],
                [
                  "We contact you with prices and availability to agree the final order.",
                  "نتواصل معك بالأسعار والتوفر للاتفاق على الطلب النهائي.",
                ],
              ].map(([en, ar]) => (
                <li key={en}>{text(en!, ar!)}</li>
              ))}
            </ol>
          </div>
          <div className={panel}>
            <h2 className="font-display text-lg font-bold">
              {text("A clearer brief, a faster quote", "تفاصيل أوضح، عرض أسرع")}
            </h2>
            <ul className="mt-3 list-inside list-disc space-y-2 text-sm text-muted-foreground">
              {[
                [
                  "Exact references or intended use",
                  "المراجع الدقيقة أو الاستخدام المقصود",
                ],
                [
                  "Quantities and required specifications",
                  "الكميات والمواصفات المطلوبة",
                ],
                ["Destination and preferred timeline", "الوجهة والموعد المفضل"],
              ].map(([en, ar]) => (
                <li key={en}>{text(en!, ar!)}</li>
              ))}
            </ul>
          </div>
          <a href="/contact" className="block border p-5 text-sm underline">
            {text(
              "Have a general question? Contact us",
              "لديك سؤال عام؟ تواصل معنا",
            )}
          </a>
        </aside>
      </div>
    </StoreShell>
  );
}

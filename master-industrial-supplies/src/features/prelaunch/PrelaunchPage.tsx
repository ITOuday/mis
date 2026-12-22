import { newUuid } from "@/lib/uuid";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  CheckCircle2,
  Globe,
  MessageSquareText,
  PackageSearch,
  Truck,
} from "lucide-react";
import { useAuth } from "@/features/auth/useAuth";
import { useStore } from "@/features/store/state";
import { button, input, panel, useText } from "@/features/store/ui";
import {
  categoryOptions,
  channelOptions,
  contactMethodOptions,
  frequencyOptions,
  orderSizeOptions,
  customerTypeOptions,
  sectorOptions,
  type Option,
} from "./options";
import {
  requestThanksEmail,
  submitSignup,
  type SignupInput,
  type SignupSubmitResult,
} from "./service";

// Public pre-launch page (/join): interested businesses say what they need and agree to be
// contacted at launch. No account needed. Spam trap, explicit consent (never pre-ticked), and the
// database validates and rate limits every sign-up.

export type SignupSubmitter = (
  input: SignupInput,
  idempotencyKey: string,
) => Promise<SignupSubmitResult>;

const fieldNames: Record<string, [string, string]> = {
  customer_type: ["who you are buying for", "لمن تشتري"],
  name: ["name", "الاسم"],
  email: ["email", "البريد الإلكتروني"],
  phone: ["phone number", "رقم الهاتف"],
  company: ["company", "الشركة"],
  city: ["city", "المدينة"],
  sector: ["sector", "القطاع"],
  categories: ["product categories", "فئات المنتجات"],
  needs: ["answer about what you need", "إجابة ما تحتاجه"],
  wish: ["wish", "أمنيتك"],
  consent: ["consent", "الموافقة"],
};

export function PrelaunchPage({
  submit,
  onCreated,
}: {
  submit?: SignupSubmitter;
  /** Called with the new sign-up id (sends the thank-you email). */
  onCreated?: (id: string) => void;
} = {}) {
  const text = useText();
  const { lang, setLang } = useStore();
  const { client } = useAuth();
  const send: SignupSubmitter | null =
    submit ?? (client ? (i, k) => submitSignup(client, i, k) : null);
  const afterCreate =
    onCreated ??
    (client ? (id: string) => void requestThanksEmail(client, id) : null);
  // One key per sign-up: a retry after a network error cannot create a duplicate.
  const key = useRef<string>(newUuid());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ email: string | null } | null>(null);
  const [categories, setCategories] = useState<string[]>([]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const value = (k: string) => String(data.get(k) ?? "").trim();
    const method = value("contact_method");
    if (!value("email") && !value("phone")) {
      setError(
        text(
          "Please give an email address or a phone number so we can reach you.",
          "يرجى إدخال بريد إلكتروني أو رقم هاتف لنتمكن من التواصل معك.",
        ),
      );
      return;
    }
    if (!categories.length) {
      setError(
        text(
          "Please choose at least one product category.",
          "يرجى اختيار فئة منتجات واحدة على الأقل.",
        ),
      );
      return;
    }
    if (method === "email" && !value("email")) {
      setError(
        text(
          "You chose email: please add your email address.",
          "اخترت البريد الإلكتروني: يرجى إضافة عنوان بريدك.",
        ),
      );
      return;
    }
    if ((method === "phone" || method === "whatsapp") && !value("phone")) {
      setError(
        text(
          "You chose phone or WhatsApp: please add your phone number.",
          "اخترت الهاتف أو واتساب: يرجى إضافة رقم هاتفك.",
        ),
      );
      return;
    }
    // Hidden field that people never see: if it is filled, a bot sent the form.
    if (value("website")) {
      setSent({ email: null });
      return;
    }
    if (!send) {
      setError(
        text(
          "Sign-up is unavailable right now. Please email contact@masteris.ly.",
          "التسجيل غير متاح حالياً. يرجى مراسلتنا على contact@masteris.ly.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    const result = await send(
      {
        customer_type: value("customer_type"),
        name: value("name"),
        email: value("email"),
        phone: value("phone"),
        company: value("company"),
        city: value("city"),
        sector: value("sector"),
        categories,
        needs: String(data.get("needs") ?? ""),
        purchase_frequency: value("purchase_frequency"),
        order_size: value("order_size"),
        current_channel: value("current_channel"),
        contact_method: method,
        wish: String(data.get("wish") ?? ""),
        locale: value("locale") === "ar" ? "ar" : "en",
        consent: data.get("consent") === "yes",
      },
      key.current,
    );
    setBusy(false);
    if (result.ok) {
      if (result.created && result.id && result.emailQueued)
        afterCreate?.(result.id);
      setSent({ email: result.emailQueued ? value("email") : null });
      window.scrollTo?.({ top: 0 });
      return;
    }
    if (result.error === "rate_limited")
      setError(
        text(
          "We are receiving many sign-ups right now. Please try again in a few minutes.",
          "نستقبل عدداً كبيراً من التسجيلات حالياً. يرجى المحاولة بعد بضع دقائق.",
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
          "Your answers could not be sent. Check your connection and try again; you will not be signed up twice.",
          "تعذر إرسال إجاباتك. تحقق من الاتصال وحاول مجدداً؛ لن يتم تسجيلك مرتين.",
        ),
      );
  }

  const toggleCategory = (value: string) =>
    setCategories((current) =>
      current.includes(value)
        ? current.filter((c) => c !== value)
        : [...current, value],
    );

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-background text-foreground"
    >
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <img
            src="/mis-logo.jpg"
            alt="Master Industrial Supplies"
            width={180}
            height={60}
            className="h-10 w-auto sm:h-12"
          />
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            className="flex items-center gap-2 border px-3 py-2 text-sm font-semibold hover:border-primary"
          >
            <Globe size={16} />
            {lang === "en" ? "العربية" : "English"}
          </button>
        </div>
      </header>
      <section className="bg-secondary text-secondary-foreground">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            {text("Opening soon", "قريباً")}
          </p>
          <h1 className="mt-3 max-w-3xl font-display text-3xl font-bold uppercase leading-tight sm:text-5xl">
            {text(
              "Industrial & workplace supplies in Libya, for businesses and individuals",
              "مستلزمات صناعية ومهنية في ليبيا، للشركات والأفراد",
            )}
          </h1>
          <p className="mt-4 max-w-2xl text-secondary-foreground/75 sm:text-lg">
            {text(
              "We are preparing our shop. Tell us what you need, for your business or for yourself: we will stock the right products and contact you as soon as we open.",
              "نجهّز متجرنا الآن. أخبرنا بما تحتاجه، لعملك أو لنفسك: سنوفر المنتجات المناسبة ونتواصل معك فور افتتاحنا.",
            )}
          </p>
          <ul className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
            {(
              [
                [
                  PackageSearch,
                  "Tools, safety, electrical, fluid & more",
                  "عدد وسلامة وكهرباء وسوائل والمزيد",
                ],
                [
                  MessageSquareText,
                  "Quotes for larger quantities",
                  "عروض أسعار للكميات الكبيرة",
                ],
                [
                  Truck,
                  "Delivery in Libya, pay on delivery",
                  "توصيل داخل ليبيا والدفع عند الاستلام",
                ],
              ] as const
            ).map(([Icon, en, ar]) => (
              <li key={en} className="flex items-center gap-2">
                <Icon size={20} className="shrink-0 text-primary" />
                {text(en, ar)}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <div className={panel}>
          {sent ? (
            <section role="status" className="space-y-4">
              <CheckCircle2 className="text-primary" size={40} />
              <h2 className="font-display text-2xl font-bold">
                {text("Thank you — you're on the list", "شكراً لك — تم تسجيلك")}
              </h2>
              <p className="leading-7">
                {text(
                  "Your answers help us choose what to offer from day one. We will contact you when the shop opens.",
                  "تساعدنا إجاباتك على اختيار ما نقدمه من اليوم الأول. سنتواصل معك عند افتتاح المتجر.",
                )}
              </p>
              {sent.email && (
                <p className="text-sm text-muted-foreground">
                  {text(
                    `We've sent a short confirmation to ${sent.email}. If you don't see it, check your spam folder.`,
                    `أرسلنا رسالة تأكيد قصيرة إلى ${sent.email}. إذا لم تجدها، تحقق من مجلد الرسائل غير المرغوب فيها.`,
                  )}
                </p>
              )}
            </section>
          ) : (
            <form
              method="post"
              onSubmit={(e) => void onSubmit(e)}
              className="relative space-y-8"
              aria-label={text("Early access sign-up", "التسجيل المبكر")}
            >
              <div>
                <h2 className="font-display text-2xl font-bold">
                  {text("Join the early list", "انضم إلى القائمة المبكرة")}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {text(
                    "About 2 minutes. Fields marked * are required.",
                    "نحو دقيقتين. الحقول المعلّمة بـ * مطلوبة.",
                  )}
                </p>
              </div>

              <Fieldset legend={text("About you", "عنك")}>
                <div
                  role="radiogroup"
                  aria-label={text("Who are you buying for? *", "لمن تشتري؟ *")}
                >
                  <p className="mb-2 text-sm">
                    {text("Who are you buying for? *", "لمن تشتري؟ *")}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {customerTypeOptions.map((o) => (
                      <label
                        key={o.value}
                        className="flex min-h-11 cursor-pointer items-center gap-3 border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                      >
                        <input
                          type="radio"
                          name="customer_type"
                          value={o.value}
                          required
                          className="size-4 accent-primary"
                        />
                        {lang === "ar" ? o.ar : o.en}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={text("Your name *", "اسمك *")}>
                    <input
                      name="name"
                      required
                      minLength={2}
                      maxLength={150}
                      autoComplete="name"
                      className={input}
                    />
                  </Field>
                  <Field label={text("Company (if any)", "الشركة (إن وجدت)")}>
                    <input
                      name="company"
                      maxLength={150}
                      autoComplete="organization"
                      className={input}
                    />
                  </Field>
                  <Field label={text("Email", "البريد الإلكتروني")}>
                    <input
                      name="email"
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                      dir="ltr"
                      className={input}
                    />
                  </Field>
                  <Field label={text("Phone / WhatsApp", "الهاتف / واتساب")}>
                    <input
                      name="phone"
                      type="tel"
                      minLength={6}
                      maxLength={25}
                      pattern="\+?[0-9 ()\-]{6,25}"
                      autoComplete="tel"
                      dir="ltr"
                      className={input}
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  {text(
                    "* An email address or a phone number is required.",
                    "* يلزم بريد إلكتروني أو رقم هاتف.",
                  )}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={text("City *", "المدينة *")}>
                    <input
                      name="city"
                      required
                      minLength={2}
                      maxLength={150}
                      autoComplete="address-level2"
                      className={input}
                    />
                  </Field>
                  <Field label={text("Sector (if any)", "القطاع (إن وجد)")}>
                    <Select name="sector" options={sectorOptions} />
                  </Field>
                </div>
              </Fieldset>

              <Fieldset legend={text("What you need", "ما تحتاجه")}>
                <div>
                  <p className="mb-2 text-sm">
                    {text(
                      "Which products do you buy? *",
                      "ما المنتجات التي تشتريها؟ *",
                    )}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {categoryOptions.map((o) => (
                      <label
                        key={o.value}
                        className={`flex cursor-pointer items-center gap-3 border px-3 py-3 text-sm ${categories.includes(o.value) ? "border-primary bg-primary/5 font-semibold" : "hover:border-primary"}`}
                      >
                        <input
                          type="checkbox"
                          name="categories"
                          value={o.value}
                          checked={categories.includes(o.value)}
                          onChange={() => toggleCategory(o.value)}
                          className="h-4 w-4 accent-primary"
                        />
                        {text(o.en, o.ar)}
                      </label>
                    ))}
                  </div>
                </div>
                <Field
                  label={text(
                    "What do you need most? *",
                    "ما الذي تحتاجه أكثر؟ *",
                  )}
                >
                  <textarea
                    name="needs"
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={3}
                    className={input}
                    placeholder={text(
                      "For example: safety gloves and helmets for 40 workers, pressure gauges, welding supplies…",
                      "مثلاً: قفازات وخوذ سلامة لـ 40 عاملاً، مقاييس ضغط، مستلزمات لحام…",
                    )}
                  />
                </Field>
              </Fieldset>

              <Fieldset
                legend={text(
                  "How you buy (optional)",
                  "طريقة الشراء (اختياري)",
                )}
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label={text("How often?", "كم مرة؟")}>
                    <Select
                      name="purchase_frequency"
                      options={frequencyOptions}
                    />
                  </Field>
                  <Field label={text("Typical order", "قيمة الطلب المعتادة")}>
                    <Select name="order_size" options={orderSizeOptions} />
                  </Field>
                  <Field label={text("You buy today from", "تشتري حالياً من")}>
                    <Select name="current_channel" options={channelOptions} />
                  </Field>
                </div>
                <Field
                  label={text(
                    "What do you wish a supplier offered you?",
                    "ما الذي تتمنى أن يقدمه لك المورّد؟",
                  )}
                >
                  <textarea
                    name="wish"
                    maxLength={2000}
                    rows={2}
                    className={input}
                    placeholder={text(
                      "For example: faster delivery, certified brands, credit terms, technical advice…",
                      "مثلاً: توصيل أسرع، علامات معتمدة، دفع آجل، استشارة فنية…",
                    )}
                  />
                </Field>
              </Fieldset>

              <Fieldset legend={text("Staying in touch", "التواصل")}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={text("Best way to reach you", "أفضل وسيلة للتواصل")}
                  >
                    <Select
                      name="contact_method"
                      options={contactMethodOptions}
                    />
                  </Field>
                  <Field label={text("Language", "اللغة")}>
                    <select
                      key={lang}
                      name="locale"
                      defaultValue={lang}
                      className={input}
                    >
                      <option value="ar">العربية</option>
                      <option value="en">English</option>
                    </select>
                  </Field>
                </div>
                <label className="flex items-start gap-3 border p-4 text-sm leading-6">
                  <input
                    type="checkbox"
                    name="consent"
                    value="yes"
                    required
                    className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  />
                  <span>
                    {text(
                      "* Yes, Master Industrial Supplies may contact me about the shop opening and its offers. I can unsubscribe at any time.",
                      "* نعم، يمكن لـ Master Industrial Supplies التواصل معي بشأن افتتاح المتجر وعروضه. يمكنني إلغاء الاشتراك في أي وقت.",
                    )}{" "}
                    <a href="/privacy" className="underline">
                      {text("Privacy", "الخصوصية")}
                    </a>
                  </span>
                </label>
              </Fieldset>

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
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <button disabled={busy} className={`${button} w-full sm:w-auto`}>
                {busy
                  ? text("Sending…", "جارٍ الإرسال…")
                  : text("Join the list", "سجّلني")}
              </button>
            </form>
          )}
        </div>
      </main>
      <footer className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-secondary-foreground/70">
          <span>
            © Master Industrial Supplies ·{" "}
            <a href="mailto:contact@masteris.ly" className="hover:underline">
              contact@masteris.ly
            </a>
          </span>
          <nav className="flex gap-4" aria-label={text("Legal", "قانوني")}>
            <a href="/privacy" className="hover:underline">
              {text("Privacy", "الخصوصية")}
            </a>
            <a href="/terms" className="hover:underline">
              {text("Website terms", "شروط الموقع")}
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Fieldset({
  legend,
  children,
}: {
  legend: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 w-full border-b pb-2 font-display text-lg font-bold">
        {legend}
      </legend>
      {children}
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-2 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Select({ name, options }: { name: string; options: Option[] }) {
  const text = useText();
  return (
    <select name={name} defaultValue="" className={input}>
      <option value="">{text("Choose…", "اختر…")}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {text(o.en, o.ar)}
        </option>
      ))}
    </select>
  );
}

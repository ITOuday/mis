import { useStore } from "@/features/store/state";
import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Truck,
  RotateCcw,
  Shield,
  FileText,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
} from "lucide-react";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";
import { useCartProducts } from "@/features/store/CartPage";

type AccountMode = "signin" | "register" | "reset";
export function AccountPage() {
  const { ready } = useStore();
  const text = useText();
  const [mode, setMode] = useState<AccountMode>("signin");
  const [complete, setComplete] = useState<AccountMode | null>(null);
  const [visible, setVisible] = useState(false);
  function switchMode(next: AccountMode) {
    setMode(next);
    setComplete(null);
    setVisible(false);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    event.currentTarget.reset();
    setVisible(false);
    setComplete(mode);
  }
  return (
    <StoreShell
      title={text("Professional account", "حساب مهني")}
      trail={text("Account", "الحساب")}
      company
    >
      <div className="grid gap-10 md:grid-cols-2">
        <section className="bg-secondary p-7 text-secondary-foreground md:p-10">
          <Building2 className="mb-8 text-primary" size={48} strokeWidth={1} />
          <p className="mb-4 text-xs font-bold uppercase tracking-widest text-primary">
            {text("Built for business", "مصمم للشركات")}
          </p>
          <h2 className="font-display text-4xl font-bold">
            {text("A workspace for your purchasing.", "مساحة لمشتريات شركتك.")}
          </h2>
          <p className="mt-5 leading-8 text-secondary-foreground/70">
            {text(
              "Preview the account experience for your team. Live accounts, order history and company pricing will require a connected backend.",
              "عاين تجربة حساب فريقك. تتطلب الحسابات الفعلية وسجل الطلبات وأسعار الشركات ربط النظام بخادم.",
            )}
          </p>
          <ul className="mt-8 space-y-4 text-sm">
            {[
              [
                "Browse the full catalog without an account",
                "تصفح الكتالوج دون حساب",
              ],
              [
                "Keep your cart saved in this browser",
                "احتفظ بسلتك في هذا المتصفح",
              ],
              [
                "Prepare a quote request for your project",
                "جهّز طلب عرض سعر لمشروعك",
              ],
            ].map(([en, ar]) => (
              <li key={en} className="flex gap-3">
                <CheckCircle2 size={18} className="shrink-0 text-primary" />
                {text(en!, ar!)}
              </li>
            ))}
          </ul>
          <a
            className="mt-8 inline-flex items-center gap-2 text-sm underline"
            href="/quote"
          >
            {text("Prepare a quote request", "جهّز طلب عرض سعر")}
            <ArrowRight size={16} className="rtl:rotate-180" />
          </a>
        </section>
        <div className={panel}>
          <p className="mb-6 border-s-4 border-primary bg-accent p-4 text-sm leading-7">
            {text(
              "Demo only. No account is created, no sign-in occurs and no reset email is sent. Use a sample email and a made-up password, never your real credentials.",
              "للعرض فقط. لا يتم إنشاء حساب أو تسجيل دخول أو إرسال بريد لإعادة التعيين. استخدم بريداً تجريبياً وكلمة مرور وهمية، وليس بياناتك الحقيقية.",
            )}
          </p>
          {complete ? (
            <section role="status" className="space-y-5">
              <CheckCircle2 className="text-primary" size={40} />
              <h2 className="font-display text-2xl font-bold">
                {complete === "reset"
                  ? text(
                      "Reset preview complete",
                      "اكتملت معاينة إعادة التعيين",
                    )
                  : complete === "register"
                    ? text(
                        "Registration preview complete",
                        "اكتملت معاينة التسجيل",
                      )
                    : text(
                        "Sign-in preview complete",
                        "اكتملت معاينة تسجيل الدخول",
                      )}
              </h2>
              <p className="text-sm leading-7 text-muted-foreground">
                {text(
                  "Nothing was submitted or stored. Authentication will be enabled when an account API is connected.",
                  "لم يتم إرسال أو تخزين أي بيانات. سيُفعَّل تسجيل الدخول عند ربط واجهة الحسابات.",
                )}
              </p>
              <button className={button} onClick={() => switchMode("signin")}>
                {text("Back to sign in", "العودة لتسجيل الدخول")}
              </button>
            </section>
          ) : (
            <>
              <div className="mb-6 flex gap-5 border-b pb-4">
                {(["signin", "register"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => switchMode(m)}
                    className={`text-sm font-bold ${mode === m ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {m === "signin"
                      ? text("Sign in", "تسجيل الدخول")
                      : text("Create account", "إنشاء حساب")}
                  </button>
                ))}
              </div>
              <form
                key={mode}
                onSubmit={submit}
                method="post"
                className="space-y-5"
                aria-label={text("Demo account form", "نموذج حساب تجريبي")}
              >
                <h2 className="font-display text-2xl font-bold">
                  {mode === "reset"
                    ? text("Reset your password", "إعادة تعيين كلمة المرور")
                    : mode === "register"
                      ? text("Create a professional account", "إنشاء حساب مهني")
                      : text("Welcome back", "مرحباً بعودتك")}
                </h2>
                {mode === "register" && (
                  <>
                    <label className="block space-y-2 text-sm">
                      <span>{text("Full name", "الاسم الكامل")} *</span>
                      <input
                        required
                        name="name"
                        minLength={2}
                        maxLength={150}
                        className={input}
                        autoComplete="off"
                      />
                    </label>
                    <label className="block space-y-2 text-sm">
                      <span>{text("Company", "الشركة")} *</span>
                      <input
                        required
                        name="company"
                        minLength={2}
                        maxLength={150}
                        className={input}
                        autoComplete="off"
                      />
                    </label>
                  </>
                )}
                <label className="block space-y-2 text-sm">
                  <span>{text("Sample email", "بريد تجريبي")} *</span>
                  <input
                    type="email"
                    required
                    name="email"
                    className={input}
                    maxLength={150}
                    autoComplete="off"
                    placeholder="demo@example.com"
                  />
                </label>
                {mode !== "reset" && (
                  <div className="space-y-2">
                    <label htmlFor="account-password" className="text-sm">
                      {text("Made-up password", "كلمة مرور وهمية")} *
                    </label>
                    <div className="flex">
                      <input
                        id="account-password"
                        type={visible ? "text" : "password"}
                        required
                        name="password"
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        className={input}
                        aria-describedby="password-help"
                      />
                      <button
                        type="button"
                        aria-label={
                          visible
                            ? text("Hide password", "إخفاء كلمة المرور")
                            : text("Show password", "إظهار كلمة المرور")
                        }
                        aria-pressed={visible}
                        onClick={() => setVisible(!visible)}
                        className="border border-s-0 px-3"
                      >
                        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <p
                      id="password-help"
                      className="text-xs text-muted-foreground"
                    >
                      {text(
                        "At least 8 characters. Do not enter a real password.",
                        "8 أحرف على الأقل. لا تدخل كلمة مرور حقيقية.",
                      )}
                    </p>
                  </div>
                )}
                {mode === "register" && (
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" required className="mt-1" />
                    <span>
                      {text(
                        "I understand this is a demo account preview.",
                        "أفهم أن هذه معاينة حساب تجريبية.",
                      )}{" "}
                      <a href="/privacy" className="underline">
                        {text("Privacy information", "معلومات الخصوصية")}
                      </a>
                    </span>
                  </label>
                )}
                <button disabled={!ready} className={`${button} w-full`}>
                  {mode === "reset"
                    ? text("Preview password reset", "معاينة إعادة التعيين")
                    : mode === "register"
                      ? text("Preview registration", "معاينة التسجيل")
                      : text("Preview sign in", "معاينة الدخول")}
                </button>
                <button
                  className="text-sm underline"
                  type="button"
                  onClick={() =>
                    switchMode(mode === "reset" ? "signin" : "reset")
                  }
                >
                  {mode === "reset"
                    ? text("Back to sign in", "العودة لتسجيل الدخول")
                    : text("Forgot password?", "نسيت كلمة المرور؟")}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </StoreShell>
  );
}

export function QuotePage() {
  const text = useText();
  const { lang, lines, ready, isPending, isError } = useCartProducts();
  const [preview, setPreview] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const data = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    if (!data["name"]?.trim() || !data["requirements"]?.trim()) {
      setError(
        text(
          "Please enter your name and product requirements.",
          "يرجى إدخال الاسم ومتطلبات المنتجات.",
        ),
      );
      return;
    }
    setError("");
    setPreview(data);
  }
  const cartText = lines
    .map((l) => `${l.product.sku} — ${l.product.name[lang]} × ${l.quantity}`)
    .join("\n");
  return (
    <StoreShell
      title={text("Request a quote", "اطلب عرض سعر")}
      trail={text("Quote request", "طلب عرض سعر")}
      company
    >
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        <div className={panel}>
          <p className="mb-6 border-s-4 border-primary bg-accent p-4 text-sm leading-7">
            {text(
              "Demo quote builder. No enquiry is sent and no price or availability is guaranteed. Use sample contact details.",
              "نموذج عرض سعر تجريبي. لا يتم إرسال استفسار أو ضمان سعر أو توفر. استخدم بيانات تواصل تجريبية.",
            )}
          </p>
          <form
            hidden={!!preview}
            method="post"
            onSubmit={submit}
            className="space-y-5"
            aria-label={text("Quote request form", "نموذج طلب عرض سعر")}
          >
            <h2 className="font-display text-2xl font-bold">
              {text("Tell us what you need", "أخبرنا بما تحتاجه")}
            </h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {(
                [
                  ["name", "Full name", "الاسم الكامل", "text", true],
                  ["email", "Email", "البريد الإلكتروني", "email", true],
                  [
                    "company",
                    "Company (optional)",
                    "الشركة (اختياري)",
                    "text",
                    false,
                  ],
                  ["city", "Delivery city", "مدينة التوصيل", "text", true],
                ] as const
              ).map(([name, en, ar, type, required]) => (
                <label key={name} className="block space-y-2 text-sm">
                  <span>
                    {text(en, ar)}
                    {required ? " *" : ""}
                  </span>
                  <input
                    name={name}
                    type={type}
                    required={required}
                    minLength={2}
                    maxLength={150}
                    className={input}
                  />
                </label>
              ))}
            </div>
            <label className="block space-y-2 text-sm">
              <span>{text("Product requirements", "متطلبات المنتجات")} *</span>
              <textarea
                id="quote-requirements"
                name="requirements"
                className={input}
                rows={7}
                minLength={10}
                maxLength={6000}
                required
                placeholder={text(
                  "List product references, quantities, sizes and specifications…",
                  "أضف مراجع المنتجات والكميات والمقاسات والمواصفات…",
                )}
              />
            </label>
            {ready && !isPending && lines.length > 0 && (
              <button
                type="button"
                className="text-sm font-semibold text-primary underline"
                onClick={() => {
                  const field = document.getElementById(
                    "quote-requirements",
                  ) as HTMLTextAreaElement | null;
                  if (field) {
                    field.value = [field.value, cartText]
                      .filter(Boolean)
                      .join("\n")
                      .slice(0, 6000);
                    field.focus();
                  }
                }}
              >
                {text(
                  "Append items from my cart",
                  "إضافة منتجات السلة إلى المتطلبات",
                )}
              </button>
            )}
            {isError && (
              <p className="text-xs text-muted-foreground">
                {text(
                  "Cart items could not be loaded. You can still enter references manually.",
                  "تعذر تحميل منتجات السلة. يمكنك إدخال المراجع يدوياً.",
                )}
              </p>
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
            <p className="text-xs text-muted-foreground">
              {text(
                "Your details remain on this page only. No files or confidential documents are needed for this preview.",
                "تبقى بياناتك في هذه الصفحة فقط. لا حاجة إلى ملفات أو مستندات سرية للمعاينة.",
              )}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button disabled={!ready} className={button}>
              {text("Review quote request", "مراجعة طلب عرض السعر")}
            </button>
          </form>
          {preview && (
            <section role="status" className="space-y-5">
              <CheckCircle2 className="text-primary" size={40} />
              <h2 className="font-display text-2xl font-bold">
                {text(
                  "Quote request preview — not sent",
                  "معاينة طلب عرض السعر — لم يُرسل",
                )}
              </h2>
              <dl className="space-y-4 text-sm">
                {(
                  [
                    ["name", "Name", "الاسم"],
                    ["email", "Email", "البريد الإلكتروني"],
                    ["company", "Company", "الشركة"],
                    ["city", "Delivery city", "مدينة التوصيل"],
                    ["requirements", "Requirements", "المتطلبات"],
                    ["timeline", "Preferred timeline", "الموعد المفضل"],
                  ] as const
                ).map(
                  ([key, en, ar]) =>
                    preview[key] && (
                      <div key={key}>
                        <dt className="mb-1 text-muted-foreground">
                          {text(en, ar)}
                        </dt>
                        <dd className="whitespace-pre-wrap break-words leading-7">
                          {preview[key]}
                        </dd>
                      </div>
                    ),
                )}
              </dl>
              <p className="border-t pt-4 text-sm text-muted-foreground">
                {text(
                  "No quote has been requested from a supplier. A future enquiries API can submit this draft after confirmation.",
                  "لم يتم طلب عرض سعر من أي مورّد. يمكن لواجهة استفسارات مستقبلية إرسال هذه المسودة بعد التأكيد.",
                )}
              </p>
              <button className={button} onClick={() => setPreview(null)}>
                {text("Edit request", "تعديل الطلب")}
              </button>
            </section>
          )}
        </div>
        <aside className="space-y-6">
          <div className={`${panel} bg-secondary text-secondary-foreground`}>
            <ClipboardList size={36} className="mb-5 text-primary" />
            <h2 className="font-display text-2xl font-bold">
              {text(
                "A clearer brief. A useful quote.",
                "تفاصيل أوضح. عرض أنسب.",
              )}
            </h2>
            <ul className="mt-5 list-inside list-disc space-y-4 text-sm leading-7 text-secondary-foreground/75">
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

export type InformationKind = "delivery" | "returns" | "privacy" | "terms";
export function InformationPage({ kind }: { kind: InformationKind }) {
  const text = useText();
  const content = {
    delivery: {
      title: text("Delivery information", "معلومات التوصيل"),
      icon: Truck,
      intro: text(
        "Plan your delivery before placing a real order. Coverage, timing and charges depend on the items and destination.",
        "خطط للتوصيل قبل تقديم طلب فعلي. يعتمد نطاق التوصيل ومواعيده ورسومه على المنتجات والوجهة.",
      ),
      sections: [
        [
          text("Coverage & destination", "النطاق والوجهة"),
          text(
            "The storefront is designed for businesses in Libya. Share your city, full address, access restrictions and a contact number when confirming a live delivery. No coverage is guaranteed by this demo.",
            "المتجر موجّه للشركات في ليبيا. حدد المدينة والعنوان الكامل وقيود الوصول ورقم التواصل عند تأكيد توصيل فعلي. لا تضمن هذه النسخة التجريبية نطاقاً معيناً.",
          ),
        ],
        [
          text("Timing & charges", "المواعيد والرسوم"),
          text(
            "The demo does not calculate delivery fees or promise a dispatch date. Delivery estimates, any free-delivery thresholds and charges must be confirmed in a written quote before purchase.",
            "لا تحسب النسخة التجريبية رسوم التوصيل ولا تَعِد بموعد إرسال. يجب تأكيد المواعيد وأي حدود للتوصيل المجاني والرسوم في عرض مكتوب قبل الشراء.",
          ),
        ],
        [
          text("Large or specialist items", "المنتجات الكبيرة أو المتخصصة"),
          text(
            "Heavy equipment, bulky shelving and specialist products may need specific transport or unloading arrangements. Include these details in your quote request.",
            "قد تحتاج المعدات الثقيلة والرفوف الكبيرة والمنتجات المتخصصة إلى ترتيبات نقل أو تفريغ خاصة. أضف هذه التفاصيل إلى طلب عرض السعر.",
          ),
        ],
        [
          text("Receiving a delivery", "استلام الشحنة"),
          text(
            "For a future real order, check quantities and packaging against the confirmed order. Document any visible damage and ask the supplier for its reporting process.",
            "عند استلام طلب فعلي مستقبلاً، راجع الكميات والتغليف وفق الطلب المؤكد. وثّق أي تلف ظاهر واطلب من المورّد إجراءات الإبلاغ.",
          ),
        ],
      ],
    },
    returns: {
      title: text("Returns & warranty", "الإرجاع والضمان"),
      icon: RotateCcw,
      intro: text(
        "Product-specific return and warranty terms must be confirmed before purchase. This page is guidance, not a published returns guarantee.",
        "يجب تأكيد شروط الإرجاع والضمان الخاصة بالمنتج قبل الشراء. هذه الصفحة للإرشاد وليست ضماناً منشوراً للإرجاع.",
      ),
      sections: [
        [
          text("Before ordering", "قبل الطلب"),
          text(
            "Confirm technical specifications, sizes and suitability. Ask the supplier for written return eligibility, any exclusions, time limits and warranty coverage for the exact product.",
            "تأكد من المواصفات الفنية والمقاسات والملاءمة. اطلب من المورّد شروط أهلية الإرجاع والاستثناءات والمهل وتغطية الضمان للمنتج المحدد كتابةً.",
          ),
        ],
        [
          text("If an item has a problem", "إذا ظهرت مشكلة في منتج"),
          text(
            "Keep the invoice, product reference, packaging and any relevant photographs. Describe the issue and stop using equipment if continued use may be unsafe.",
            "احتفظ بالفاتورة ومرجع المنتج والتغليف والصور ذات الصلة. صف المشكلة وأوقف استخدام المعدات إذا كان استمرار الاستخدام قد يشكل خطراً.",
          ),
        ],
        [
          text("Approval before dispatch", "الموافقة قبل الإرسال"),
          text(
            "Do not send goods back without agreed instructions. Return transport, inspection, replacement or refund arrangements need confirmation with the supplier; this demo cannot authorise them.",
            "لا تُرجع المنتجات دون تعليمات متفق عليها. يجب تأكيد نقل المرتجعات والفحص والاستبدال أو رد المبلغ مع المورّد؛ لا يمكن لهذه النسخة التجريبية اعتمادها.",
          ),
        ],
        [
          text("Demo orders", "الطلبات التجريبية"),
          text(
            "No real purchases are made through this demo, so it has no real returns, refunds or warranty claims to process.",
            "لا تتم مشتريات فعلية عبر هذه النسخة، لذلك لا توجد مرتجعات أو مبالغ مستردة أو مطالبات ضمان فعلية لمعالجتها.",
          ),
        ],
      ],
    },
    privacy: {
      title: text("Privacy information", "معلومات الخصوصية"),
      icon: Shield,
      intro: text(
        "This describes the current frontend demo. A complete privacy notice, verified operator details and any required consent controls must be reviewed before a live launch.",
        "تصف هذه المعلومات النسخة التجريبية الحالية للواجهة. يجب مراجعة إشعار خصوصية كامل وبيانات المشغّل المؤكدة وأي ضوابط موافقة مطلوبة قبل الإطلاق الفعلي.",
      ),
      sections: [
        [
          text("Browser storage", "تخزين المتصفح"),
          text(
            "The site saves your language choice (mis-lang) and cart product IDs and quantities (mis-cart) in localStorage when available. This is browser-specific, not an online account. Clear site data in your browser settings to remove it.",
            "يحفظ الموقع اختيار اللغة (mis-lang) ومعرّفات منتجات السلة وكمياتها (mis-cart) في التخزين المحلي عند توفره. هذا خاص بالمتصفح وليس حساباً عبر الإنترنت. يمكنك حذف ذلك بمسح بيانات الموقع من إعدادات المتصفح.",
          ),
        ],
        [
          text("Forms & credentials", "النماذج وبيانات الدخول"),
          text(
            "Contact, quote and checkout details stay in page memory for previews and are not submitted to an application API or stored in localStorage. Account forms do not authenticate anyone; entered fields are cleared on demo submission. Do not enter real passwords or sensitive information.",
            "تبقى بيانات التواصل وعرض السعر وإتمام الطلب في ذاكرة الصفحة للمعاينة ولا تُرسل إلى واجهة التطبيق أو تُحفظ في التخزين المحلي. نماذج الحساب لا تسجّل دخول أحد وتُمسح حقولها عند الإرسال التجريبي. لا تدخل كلمات مرور حقيقية أو معلومات حساسة.",
          ),
        ],
        [
          text("External resources & hosting", "الموارد الخارجية والاستضافة"),
          text(
            "The site loads Google Fonts and may load a remotely hosted logo. Those providers and the hosting platform receive normal network request information such as IP addresses. Their own policies and platform settings also apply.",
            "يحمّل الموقع خطوط Google وقد يحمّل شعاراً مستضافاً خارجياً. يتلقى هؤلاء المزوّدون ومنصة الاستضافة معلومات طلبات الشبكة المعتادة مثل عنوان IP. تنطبق أيضاً سياساتهم وإعدادات المنصة.",
          ),
        ],
        [
          text("Before connecting live services", "قبل ربط الخدمات الفعلية"),
          text(
            "Authentication, orders, payments, enquiries and analytics will require an updated notice covering purpose, retention, processors and how users can exercise applicable rights. No analytics or advertising tools are added by this frontend implementation.",
            "يتطلب تسجيل الدخول والطلبات والدفع والاستفسارات والتحليلات إشعاراً محدثاً يوضح الغرض والاحتفاظ بالبيانات ومعالجيها وكيفية ممارسة الحقوق المعمول بها. لم تُضف هذه الواجهة أدوات تحليل أو إعلانات.",
          ),
        ],
      ],
    },
    terms: {
      title: text("Website terms", "شروط الموقع"),
      icon: FileText,
      intro: text(
        "Demonstration website notice—not final commercial terms. Business-approved terms must be provided before accepting actual orders.",
        "إشعار لموقع تجريبي — وليس شروطاً تجارية نهائية. يجب توفير شروط معتمدة من الشركة قبل قبول طلبات فعلية.",
      ),
      sections: [
        [
          text("Demo use", "الاستخدام التجريبي"),
          text(
            "You can browse sample products, save a local cart and preview forms. These actions do not create an account, a binding order, a quote or a payment transaction.",
            "يمكنك تصفح منتجات تجريبية وحفظ سلة محلية ومعاينة النماذج. لا تنشئ هذه الإجراءات حساباً أو طلباً ملزماً أو عرض سعر أو معاملة دفع.",
          ),
        ],
        [
          text("Product information", "معلومات المنتجات"),
          text(
            "Prices, brands, stock, specifications and category illustrations are sample data. Verify all product information, compliance requirements and suitability before a real purchase or professional use.",
            "الأسعار والعلامات والمخزون والمواصفات ورسوم الأقسام بيانات تجريبية. تحقق من جميع المعلومات ومتطلبات المطابقة والملاءمة قبل شراء فعلي أو استخدام مهني.",
          ),
        ],
        [
          text("Future commercial orders", "الطلبات التجارية المستقبلية"),
          text(
            "Live orders will require confirmed pricing, applicable taxes, delivery arrangements, payment terms, return conditions and warranty details. None of these is agreed simply by using this demo.",
            "ستتطلب الطلبات الفعلية أسعاراً مؤكدة وضرائب مطبقة وترتيبات توصيل وشروط دفع وإرجاع وضمان. لا يُتفق على أي منها بمجرد استخدام هذه النسخة التجريبية.",
          ),
        ],
        [
          text("Questions & approved policies", "الأسئلة والسياسات المعتمدة"),
          text(
            "Use the information pages to understand the demo. Contact details, governing terms and policies need verification by the business before publication as live commercial information.",
            "استخدم صفحات المعلومات لفهم النسخة التجريبية. يجب التحقق من بيانات التواصل والشروط والسياسات من الشركة قبل نشرها كمعلومات تجارية فعلية.",
          ),
        ],
      ],
    },
  }[kind];
  const Icon = content.icon;
  return (
    <StoreShell title={content.title} trail={content.title} company>
      <div className="grid items-start gap-10 md:grid-cols-[240px_1fr]">
        <aside className="space-y-6">
          <Icon size={48} strokeWidth={1} className="text-primary" />
          <nav
            aria-label={text("Help & policies", "المساعدة والسياسات")}
            className="flex flex-col divide-y border bg-card"
          >
            {(
              [
                ["delivery", "Delivery", "التوصيل"],
                ["returns", "Returns & warranty", "الإرجاع والضمان"],
                ["privacy", "Privacy", "الخصوصية"],
                ["terms", "Website terms", "شروط الموقع"],
              ] as const
            ).map(([path, en, ar]) => (
              <a
                key={path}
                href={`/${path}`}
                aria-current={kind === path ? "page" : undefined}
                className="p-4 text-sm hover:text-primary aria-[current=page]:border-s-4 aria-[current=page]:border-primary aria-[current=page]:font-bold"
              >
                {text(en, ar)}
              </a>
            ))}
          </nav>
        </aside>
        <article className="max-w-3xl">
          <p className="mb-9 border-s-4 border-primary bg-accent p-5 leading-8">
            {content.intro}
          </p>
          <div className="space-y-8">
            {content.sections.map(([title, body]) => (
              <section key={title}>
                <h2 className="mb-3 font-display text-2xl font-bold">
                  {title}
                </h2>
                <p className="text-sm leading-8 text-muted-foreground">
                  {body}
                </p>
              </section>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-3 border-t pt-6">
            <a className={button} href="/quote">
              {text("Prepare a quote request", "جهّز طلب عرض سعر")}
            </a>
            <a className="self-center p-3 text-sm underline" href="/faq">
              {text("Read FAQs", "الأسئلة الشائعة")}
            </a>
          </div>
        </article>
      </div>
    </StoreShell>
  );
}

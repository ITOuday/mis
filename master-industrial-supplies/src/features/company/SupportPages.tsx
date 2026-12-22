import { useStore } from "@/features/store/state";
import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Truck,
  RotateCcw,
  Shield,
  FileText,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  LogOut,
} from "lucide-react";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";
import { useAuth } from "@/features/auth/useAuth";
import {
  isOpenBeforeLaunch,
  useLaunchRestricted,
} from "@/features/launch/gate";
import { MyOrders } from "@/features/orders/MyOrders";
import { MarketingPreference } from "@/features/customers/MarketingPreference";

export type AccountMode = "signin" | "register" | "reset" | "update-password";
/** Pages a sign-in may return to (allowlisted; never an arbitrary URL). */
export type AccountRedirect = "/checkout" | "/cart";
type AccountFeedback = "verify" | "reset" | "password-updated" | null;

export function AccountPage({
  initialMode = "signin",
  redirect,
}: {
  initialMode?: AccountMode;
  redirect?: AccountRedirect | undefined;
}) {
  const { lang } = useStore();
  const { client, user, loading, sessionError } = useAuth();
  const text = useText();
  const [mode, setMode] = useState<AccountMode>(initialMode);
  const [feedback, setFeedback] = useState<AccountFeedback>(null);
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function switchMode(next: AccountMode) {
    setMode(next);
    setFeedback(null);
    setError("");
    setVisible(false);
  }

  function authErrorMessage(value: unknown) {
    const message = value instanceof Error ? value.message : String(value);
    const normalized = message.toLowerCase();
    if (normalized.includes("invalid login credentials")) {
      return text(
        "Email or password is incorrect.",
        "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
      );
    }
    if (normalized.includes("email not confirmed")) {
      return text(
        "Verify your email before signing in.",
        "تحقق من بريدك الإلكتروني قبل تسجيل الدخول.",
      );
    }
    if (normalized.includes("already registered")) {
      return text(
        "An account already exists for this email. Try signing in.",
        "يوجد حساب بهذا البريد بالفعل. حاول تسجيل الدخول.",
      );
    }
    if (
      normalized.includes("rate limit") ||
      normalized.includes("too many requests")
    ) {
      return text(
        "Too many attempts. Please wait a moment and try again.",
        "محاولات كثيرة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.",
      );
    }
    return (
      message ||
      text(
        "Authentication failed. Please try again.",
        "تعذر إتمام المصادقة. حاول مرة أخرى.",
      )
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (!client) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const submittedEmail = String(formData.get("email") ?? "")
      .trim()
      .toLowerCase();
    const password = String(formData.get("password") ?? "");
    setError("");
    setFeedback(null);
    setEmail(submittedEmail);
    setBusy(true);

    try {
      if (mode === "register") {
        const fullName = String(formData.get("name") ?? "").trim();
        const company = String(formData.get("company") ?? "").trim();
        // Opt-out model: news emails are on unless the box is unticked.
        const marketingOptIn = formData.get("marketing") === "on";
        const { data, error: signUpError } = await client.auth.signUp({
          email: submittedEmail,
          password,
          options: {
            data: {
              full_name: fullName,
              company,
              marketing_opt_in: marketingOptIn,
            },
            emailRedirectTo: new URL(
              redirect ? `/account?redirect=${redirect}` : "/account",
              window.location.origin,
            ).toString(),
          },
        });
        if (signUpError) throw signUpError;
        if (!data.session) setFeedback("verify");
      } else if (mode === "signin") {
        const { error: signInError } = await client.auth.signInWithPassword({
          email: submittedEmail,
          password,
        });
        if (signInError) throw signInError;
      } else if (mode === "reset") {
        const { error: resetError } = await client.auth.resetPasswordForEmail(
          submittedEmail,
          {
            redirectTo: new URL(
              "/account?mode=update-password",
              window.location.origin,
            ).toString(),
          },
        );
        if (resetError) throw resetError;
        setFeedback("reset");
      } else {
        if (password !== String(formData.get("confirmPassword") ?? "")) {
          throw new Error(
            text("The passwords do not match.", "كلمتا المرور غير متطابقتين."),
          );
        }
        const { error: updateError } = await client.auth.updateUser({
          password,
        });
        if (updateError) throw updateError;
        setFeedback("password-updated");
        setMode("signin");
      }
      form.reset();
      setVisible(false);
    } catch (submitError) {
      setError(authErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!client || !email) return;
    setBusy(true);
    setError("");
    try {
      const { error: resendError } = await client.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: new URL(
            "/account",
            window.location.origin,
          ).toString(),
        },
      });
      if (resendError) throw resendError;
      setFeedback("verify");
    } catch (resendError) {
      setError(authErrorMessage(resendError));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const { error: signOutError } = await client.auth.signOut();
      if (signOutError) throw signOutError;
      switchMode("signin");
    } catch (signOutError) {
      setError(authErrorMessage(signOutError));
    } finally {
      setBusy(false);
    }
  }

  const modeTitle = {
    signin: text("Welcome back", "مرحباً بعودتك"),
    register: text("Create a professional account", "إنشاء حساب مهني"),
    reset: text("Reset your password", "إعادة تعيين كلمة المرور"),
    "update-password": text("Choose a new password", "اختر كلمة مرور جديدة"),
  }[mode];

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
            {text("For businesses and individuals", "للشركات والأفراد")}
          </p>
          <h2 className="font-display text-4xl font-bold">
            {text("A workspace for your purchasing.", "مساحة لمشترياتك.")}
          </h2>
          <p className="mt-5 leading-8 text-secondary-foreground/70">
            {text(
              "Create an account, for your business or for yourself, to access your purchasing workspace. Your sign-in is protected by Supabase Auth.",
              "أنشئ حساباً، لعملك أو لنفسك، للوصول إلى مساحة مشترياتك. تتم حماية تسجيل الدخول عبر Supabase Auth.",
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
          {!client && (
            <p
              role="alert"
              className="mb-6 border-s-4 border-destructive bg-destructive/10 p-4 text-sm leading-7"
            >
              {text(
                "Authentication is not configured for this deployment. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) to enable account access.",
                "لم تتم تهيئة المصادقة لهذا النشر. أضف VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY (أو VITE_SUPABASE_PUBLISHABLE_KEY) لتفعيل الحسابات.",
              )}
            </p>
          )}
          {loading ? (
            <p role="status" className="text-sm text-muted-foreground">
              {text("Checking your session…", "جارٍ التحقق من جلستك…")}
            </p>
          ) : user && mode !== "update-password" ? (
            <section className="space-y-5">
              <CheckCircle2 className="text-primary" size={40} />
              <div>
                <h2 className="font-display text-2xl font-bold">
                  {text("You're signed in", "تم تسجيل دخولك")}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {user.email}
                </p>
              </div>
              {feedback === "password-updated" && (
                <p
                  role="status"
                  className="border-s-4 border-primary bg-accent p-4 text-sm"
                >
                  {text(
                    "Your password has been updated.",
                    "تم تحديث كلمة المرور.",
                  )}
                </p>
              )}
              {redirect && (
                <a className={button} href={redirect}>
                  {redirect === "/checkout"
                    ? text("Continue to checkout", "المتابعة لإتمام الطلب")
                    : text("Back to cart", "العودة للسلة")}
                </a>
              )}
              <MyOrders />
              <MarketingPreference source="account" />
              <button className={button} disabled={busy} onClick={signOut}>
                <LogOut className="me-2 h-4 w-4" />
                {text("Sign out", "تسجيل الخروج")}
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
                className="space-y-5"
                aria-label={text("Account form", "نموذج الحساب")}
                aria-busy={busy}
              >
                <h2 className="font-display text-2xl font-bold">{modeTitle}</h2>
                {error && (
                  <p
                    role="alert"
                    className="border-s-4 border-destructive bg-destructive/10 p-4 text-sm"
                  >
                    {error}
                  </p>
                )}
                {sessionError && (
                  <p
                    role="alert"
                    className="border-s-4 border-destructive bg-destructive/10 p-4 text-sm"
                  >
                    {text(
                      "Your sign-in session could not be restored. Please sign in again.",
                      "تعذر استعادة جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً.",
                    )}
                  </p>
                )}
                {feedback && (
                  <p
                    role="status"
                    className="border-s-4 border-primary bg-accent p-4 text-sm leading-7"
                  >
                    {feedback === "verify"
                      ? text(
                          `Check ${email} for your verification link. You must verify your email before signing in.`,
                          `تحقق من ${email} لفتح رابط التوثيق. يجب توثيق البريد قبل تسجيل الدخول.`,
                        )
                      : feedback === "reset"
                        ? text(
                            "If an account exists for this address, a password reset link is on its way.",
                            "إذا كان هناك حساب بهذا البريد، فسيصلك رابط إعادة تعيين كلمة المرور.",
                          )
                        : text(
                            "Your password has been updated.",
                            "تم تحديث كلمة المرور.",
                          )}
                  </p>
                )}
                {feedback === "verify" && (
                  <button
                    type="button"
                    className="text-sm font-semibold text-primary underline"
                    disabled={busy}
                    onClick={resendVerification}
                  >
                    {text(
                      "Resend verification email",
                      "إعادة إرسال رسالة التوثيق",
                    )}
                  </button>
                )}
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
                        autoComplete="name"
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
                        autoComplete="organization"
                      />
                    </label>
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        name="marketing"
                        defaultChecked
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        {text(
                          "Send me occasional emails about new products and services. You can unsubscribe at any time.",
                          "أرسلوا لي من حين لآخر رسائل عن المنتجات والخدمات الجديدة. يمكنني إلغاء الاشتراك في أي وقت.",
                        )}
                      </span>
                    </label>
                  </>
                )}
                {mode !== "update-password" && (
                  <label className="block space-y-2 text-sm">
                    <span>{text("Email address", "البريد الإلكتروني")} *</span>
                    <input
                      type="email"
                      required
                      name="email"
                      className={input}
                      maxLength={150}
                      autoComplete="email"
                      defaultValue={email}
                      onChange={(event) => setEmail(event.currentTarget.value)}
                    />
                  </label>
                )}
                {mode !== "reset" && (
                  <div className="space-y-2">
                    <label htmlFor="account-password" className="text-sm">
                      {mode === "update-password"
                        ? text("New password", "كلمة المرور الجديدة")
                        : text("Password", "كلمة المرور")}{" "}
                      *
                    </label>
                    <div className="flex">
                      <input
                        id="account-password"
                        type={visible ? "text" : "password"}
                        required
                        name="password"
                        minLength={mode === "signin" ? 1 : 12}
                        maxLength={128}
                        autoComplete={
                          mode === "signin"
                            ? "current-password"
                            : "new-password"
                        }
                        className={input}
                        aria-describedby={
                          mode === "signin" ? undefined : "password-help"
                        }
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
                    {mode !== "signin" && (
                      <>
                        <p
                          id="password-help"
                          className="text-xs text-muted-foreground"
                        >
                          {text(
                            "Use at least 12 characters. A unique passphrase is recommended.",
                            "استخدم 12 حرفاً على الأقل. يُنصح بعبارة مرور فريدة.",
                          )}
                        </p>
                        {mode === "update-password" && (
                          <label className="block space-y-2 text-sm">
                            <span>
                              {text(
                                "Confirm new password",
                                "تأكيد كلمة المرور الجديدة",
                              )}{" "}
                              *
                            </span>
                            <input
                              required
                              type="password"
                              name="confirmPassword"
                              minLength={12}
                              maxLength={128}
                              autoComplete="new-password"
                              className={input}
                            />
                          </label>
                        )}
                      </>
                    )}
                  </div>
                )}
                {mode === "register" && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      required
                      name="terms"
                      className="mt-1"
                    />
                    <span>
                      {text("I agree to the", "أوافق على")}{" "}
                      <a href="/terms" className="underline">
                        {text("Terms of use", "شروط الاستخدام")}
                      </a>{" "}
                      {text("and", "و")}{" "}
                      <a href="/privacy" className="underline">
                        {text("Privacy policy", "سياسة الخصوصية")}
                      </a>
                    </span>
                  </label>
                )}
                <button
                  disabled={!client || loading || busy}
                  className={`${button} w-full`}
                >
                  {busy
                    ? text("Please wait…", "يرجى الانتظار…")
                    : mode === "reset"
                      ? text("Send reset link", "إرسال رابط إعادة التعيين")
                      : mode === "register"
                        ? text("Create account", "إنشاء حساب")
                        : mode === "update-password"
                          ? text("Update password", "تحديث كلمة المرور")
                          : text("Sign in", "تسجيل الدخول")}
                </button>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {mode !== "update-password" && (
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
                  )}
                  {mode === "update-password" && (
                    <button
                      className="text-sm underline"
                      type="button"
                      onClick={() => switchMode("signin")}
                    >
                      {text("Back to sign in", "العودة لتسجيل الدخول")}
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </StoreShell>
  );
}

// The quote request form lives with the rest of the quote flow.
export { QuotePage } from "@/features/quotes/QuotePage";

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
            "The storefront serves businesses and individuals in Libya. Share your city, full address, access restrictions and a contact number when confirming a live delivery. No coverage is guaranteed by this demo.",
            "المتجر يخدم الشركات والأفراد في ليبيا. حدد المدينة والعنوان الكامل وقيود الوصول ورقم التواصل عند تأكيد توصيل فعلي. لا تضمن هذه النسخة التجريبية نطاقاً معيناً.",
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
        "This page explains what personal information Master Industrial Supplies (masteris.ly) collects, why, and how you can control it. For any question or request, write to contact@masteris.ly. We will update this page when the shop opens.",
        "توضح هذه الصفحة المعلومات الشخصية التي تجمعها Master Industrial Supplies ‏(masteris.ly)، وسبب جمعها، وكيف يمكنك التحكم بها. لأي سؤال أو طلب، راسلنا على contact@masteris.ly. سنحدّث هذه الصفحة عند افتتاح المتجر.",
      ),
      sections: [
        [
          text("Pre-launch sign-ups", "التسجيل قبل الافتتاح"),
          text(
            "If you join our early list, we keep your answers (who you are buying for, name, company if any, email, phone, city, sector, the products you need and how you buy) to plan our range and to contact you about the shop opening and its offers. We do this only because you ticked the consent box. With an email address, you also get one thank-you email and appear in our customer records. You can unsubscribe with the link in any email or ask us at contact@masteris.ly to delete your answers.",
            "إذا انضممت إلى قائمتنا المبكرة، نحتفظ بإجاباتك (لمن تشتري، والاسم، والشركة إن وجدت، والبريد، والهاتف، والمدينة، والقطاع، والمنتجات التي تحتاجها وطريقة شرائك) لتخطيط منتجاتنا وللتواصل معك بشأن افتتاح المتجر وعروضه. نفعل ذلك فقط لأنك وافقت بوضع علامة في خانة الموافقة. إذا أدخلت بريداً إلكترونياً، تصلك رسالة شكر واحدة وتُضاف إلى سجلات العملاء لدينا. يمكنك إلغاء الاشتراك من الرابط في أي رسالة أو مراسلتنا على contact@masteris.ly لحذف إجاباتك.",
          ),
        ],
        [
          text("Accounts", "الحسابات"),
          text(
            "Your account email and password are handled by our sign-in provider (Supabase Auth); we never see your password. Your name and company are stored with your account, and your sign-in session is kept in this browser. Verification and password-reset emails are sent by email.",
            "يتولى مزوّد تسجيل الدخول لدينا (Supabase Auth) معالجة بريدك وكلمة مرورك؛ ولا نطّلع على كلمة المرور أبداً. يُحفظ اسمك وشركتك مع حسابك، وتُحفظ جلسة الدخول في هذا المتصفح. تُرسل رسائل التوثيق واستعادة كلمة المرور بالبريد الإلكتروني.",
          ),
        ],
        [
          text(
            "Orders, quotes & customer records",
            "الطلبات وعروض الأسعار وسجلات العملاء",
          ),
          text(
            "When you place an order or request a quote, we store the details you give us (name, contact details, delivery address, products and notes) to process, deliver and follow up on it, and we send you emails about it. We keep one customer record with your details and a summary of your orders and requests, so our team can serve you. If you answer a delivery survey or leave a review, we keep your answers. If you have ordered before and not for a while, we may send an occasional news email (at most once every 6 months). You can say no when signing up, change it in your account or at checkout, or use the unsubscribe link in any such email; order and delivery emails are not affected.",
            "عند تقديم طلب أو طلب عرض سعر، نحفظ البيانات التي تقدّمها (الاسم، وبيانات التواصل، وعنوان التوصيل، والمنتجات، والملاحظات) لمعالجته وتوصيله ومتابعته، ونرسل لك رسائل بشأنه. نحتفظ بسجل واحد للعميل يتضمن بياناتك وملخصاً لطلباتك، ليتمكن فريقنا من خدمتك. إذا أجبت على استبيان التوصيل أو تركت تقييماً، نحتفظ بإجاباتك. إذا سبق لك الطلب ولم تطلب منذ فترة، قد نرسل لك رسالة أخبار من حين لآخر (مرة كل 6 أشهر على الأكثر). يمكنك الرفض عند التسجيل، أو تغيير ذلك من حسابك أو عند إتمام الطلب، أو استخدام رابط إلغاء الاشتراك في أي رسالة من هذا النوع؛ ولا يؤثر ذلك على رسائل الطلبات والتوصيل.",
          ),
        ],
        [
          text("Browser storage", "تخزين المتصفح"),
          text(
            "The site saves your language choice in a cookie and in localStorage (mis-lang), so pages open in your language, and your cart product IDs and quantities in localStorage (mis-cart). If you are signed in, your language choice is also saved in your account so it follows you to other devices. Clear site data in your browser settings to remove what is stored in the browser.",
            "يحفظ الموقع اختيار اللغة في ملف تعريف ارتباط وفي التخزين المحلي (mis-lang) لتُفتح الصفحات بلغتك، ومعرّفات منتجات السلة وكمياتها في التخزين المحلي (mis-cart). إذا كنت مسجلاً الدخول، يُحفظ اختيار اللغة أيضاً في حسابك ليرافقك على أجهزتك الأخرى. يمكنك حذف ما يُخزَّن في المتصفح بمسح بيانات الموقع من إعدادات المتصفح.",
          ),
        ],
        [
          text("Search statistics", "إحصاءات البحث"),
          text(
            "When you search the shop, we record the search words, the number of products found and the page language, without your name, account, IP address or any other identifier, to learn which products customers look for. These records are kept for about 13 months.",
            "عند البحث في المتجر نسجل كلمات البحث وعدد المنتجات التي وُجدت ولغة الصفحة، دون اسمك أو حسابك أو عنوان IP أو أي معرّف آخر، لمعرفة المنتجات التي يبحث عنها العملاء. تُحفظ هذه السجلات نحو 13 شهراً.",
          ),
        ],
        [
          text("Visitor statistics", "إحصاءات الزوار"),
          text(
            "We use Vercel Web Analytics to count page views without cookies: the page visited, the referring site, the country, and the device, browser and operating system type. Visitors are not identified and no advertising tools are used. Private links (such as survey and unsubscribe links) are counted without their personal code.",
            "نستخدم Vercel Web Analytics لإحصاء مشاهدات الصفحات دون ملفات تعريف ارتباط: الصفحة التي تمت زيارتها، والموقع المُحيل، والبلد، ونوع الجهاز والمتصفح ونظام التشغيل. لا يتم التعرف على هوية الزوار ولا تُستخدم أدوات إعلانية. تُحتسب الروابط الخاصة (مثل روابط الاستبيان وإلغاء الاشتراك) دون رمزها الشخصي.",
          ),
        ],
        [
          text("Service providers", "مزوّدو الخدمات"),
          text(
            "We use Supabase (database and sign-in), Resend (sending emails) and Vercel (hosting and visitor statistics) to run the site; they handle data for us under their own terms. The site also loads fonts from Google Fonts. These providers receive normal network information such as your IP address. We do not sell your information or use advertising trackers.",
            "نستخدم Supabase (قاعدة البيانات وتسجيل الدخول) وResend (إرسال الرسائل) وVercel (الاستضافة وإحصاءات الزوار) لتشغيل الموقع؛ ويعالجون البيانات لصالحنا وفق شروطهم. ويحمّل الموقع الخطوط من Google Fonts. يتلقى هؤلاء المزوّدون معلومات الشبكة المعتادة مثل عنوان IP. لا نبيع معلوماتك ولا نستخدم أدوات تتبع إعلانية.",
          ),
        ],
        [
          text("Your choices", "خياراتك"),
          text(
            "You can ask us at contact@masteris.ly to see, correct or delete your information, and stop news emails at any time with the unsubscribe link. Records we must keep for orders and accounting may be kept after a deletion request.",
            "يمكنك مراسلتنا على contact@masteris.ly للاطلاع على معلوماتك أو تصحيحها أو حذفها، وإيقاف رسائل الأخبار في أي وقت من رابط إلغاء الاشتراك. قد نحتفظ بالسجلات اللازمة للطلبات والمحاسبة بعد طلب الحذف.",
          ),
        ],
      ],
    },
    terms: {
      title: text("Website terms", "شروط الموقع"),
      icon: FileText,
      intro: text(
        "Our shop is not open yet. Until it opens, this website is used to collect early sign-ups. The full terms of sale will be published here before we accept orders.",
        "متجرنا لم يُفتتح بعد. حتى افتتاحه، يُستخدم هذا الموقع لجمع التسجيلات المبكرة. ستُنشر شروط البيع الكاملة هنا قبل أن نقبل الطلبات.",
      ),
      sections: [
        [
          text("Early sign-up", "التسجيل المبكر"),
          text(
            "Joining our early list is free. It does not create an order, a quote or any obligation for you or for us; it lets us know what you need and contact you when we open.",
            "الانضمام إلى قائمتنا المبكرة مجاني. ولا يُنشئ طلباً أو عرض سعر أو أي التزام عليك أو علينا؛ بل يتيح لنا معرفة ما تحتاجه والتواصل معك عند الافتتاح.",
          ),
        ],
        [
          text("Product information", "معلومات المنتجات"),
          text(
            "Product ranges, prices and availability may change before the shop opens. Always check product information, compliance requirements and suitability for your use before buying.",
            "قد تتغير المنتجات والأسعار والتوفر قبل افتتاح المتجر. تحقق دائماً من معلومات المنتج ومتطلبات المطابقة وملاءمته لاستخدامك قبل الشراء.",
          ),
        ],
        [
          text("Orders after opening", "الطلبات بعد الافتتاح"),
          text(
            "Prices, delivery, payment, returns and warranty will be set out in the terms of sale published when the shop opens. Nothing is agreed simply by visiting this website.",
            "ستُحدَّد الأسعار والتوصيل والدفع والإرجاع والضمان في شروط البيع التي ستُنشر عند افتتاح المتجر. لا يُتفق على أي شيء بمجرد زيارة هذا الموقع.",
          ),
        ],
        [
          text("Questions", "الأسئلة"),
          text(
            "Write to contact@masteris.ly with any question about these terms or our website.",
            "راسلنا على contact@masteris.ly لأي سؤال حول هذه الشروط أو موقعنا.",
          ),
        ],
      ],
    },
  }[kind];
  const Icon = content.icon;
  const restricted = useLaunchRestricted();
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
            )
              .filter(([path]) => !restricted || isOpenBeforeLaunch(`/${path}`))
              .map(([path, en, ar]) => (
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

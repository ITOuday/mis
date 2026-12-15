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
  LogOut,
} from "lucide-react";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";
import { useCartProducts } from "@/features/store/CartPage";
import { useAuth } from "@/features/auth/useAuth";
import { MyOrders } from "@/features/orders/MyOrders";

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
        const { data, error: signUpError } = await client.auth.signUp({
          email: submittedEmail,
          password,
          options: {
            data: { full_name: fullName, company },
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
            {text("Built for business", "مصمم للشركات")}
          </p>
          <h2 className="font-display text-4xl font-bold">
            {text("A workspace for your purchasing.", "مساحة لمشتريات شركتك.")}
          </h2>
          <p className="mt-5 leading-8 text-secondary-foreground/70">
            {text(
              "Create a verified business account to access your purchasing workspace. Your sign-in is protected by Supabase Auth.",
              "أنشئ حساباً تجارياً موثقاً للوصول إلى مساحة مشترياتك. تتم حماية تسجيل الدخول عبر Supabase Auth.",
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
            "Contact, quote and checkout details stay in page memory for previews and are not submitted to an application API or stored in localStorage. Account email and password are processed by Supabase Auth; name and company are stored as account metadata. Auth sessions are persisted in this browser by Supabase, and verification and recovery emails are sent through the configured SMTP provider.",
            "تبقى بيانات التواصل وعرض السعر وإتمام الطلب في ذاكرة الصفحة للمعاينة ولا تُرسل إلى واجهة التطبيق أو تُحفظ في التخزين المحلي. تتم معالجة البريد وكلمة المرور عبر Supabase Auth، ويُحفظ الاسم والشركة ضمن بيانات الحساب. يحفظ Supabase جلسة الدخول في هذا المتصفح، وتُرسل رسائل التوثيق واستعادة الحساب عبر مزود SMTP المُهيأ.",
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

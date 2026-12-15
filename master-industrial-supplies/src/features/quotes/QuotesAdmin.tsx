import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardCheck, Mail, Phone } from "lucide-react";
import { useStore } from "@/features/store/state";
import { button, input, panel, useText } from "@/features/store/ui";
import type {
  QuoteOutcome,
  QuoteRow,
  QuoteStatus,
  QuotesApi,
  ReviewResult,
} from "./service";

// Admin quote requests: review (emails the customer once that the request is being handled),
// manual follow-up with a staff note, then close with an outcome. Everything is enforced in the
// database (admin-only RLS and functions); this screen only decides what to render.

import { quotesKey } from "./useQuoteCount";
const secondary =
  "inline-flex items-center justify-center gap-2 border px-4 py-2 text-sm font-semibold hover:border-primary disabled:cursor-not-allowed disabled:opacity-40";

type Text = (en: string, ar: string) => string;

function formatDate(value: string | null, lang: "en" | "ar") {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(lang === "ar" ? "ar-LY" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

export function QuoteStatusBadge({
  status,
  outcome,
}: {
  status: QuoteStatus;
  outcome: QuoteOutcome | null;
}) {
  const text = useText();
  const label =
    status === "new"
      ? text("New", "جديد")
      : status === "in_review"
        ? text("In review", "قيد المعالجة")
        : `${text("Closed", "مغلق")} · ${outcomeText(text, outcome)}`;
  return (
    <span
      className={`whitespace-nowrap border px-2 py-1 text-xs font-bold ${status === "new" ? "border-primary bg-primary text-primary-foreground" : status === "in_review" ? "border-primary text-primary" : "text-muted-foreground"}`}
    >
      {label}
    </span>
  );
}

function outcomeText(text: Text, outcome: QuoteOutcome | null) {
  switch (outcome) {
    case "won":
      return text("Won (order agreed)", "تم الاتفاق");
    case "lost":
      return text("Lost", "لم يتم الاتفاق");
    case "no_response":
      return text("No response", "لا رد");
    case "spam":
      return text("Spam / invalid", "غير صالح");
    default:
      return "";
  }
}

function emailText(text: Text, quote: QuoteRow) {
  switch (quote.email_status) {
    case "sent":
      return text(
        "Customer notified by email.",
        "تم إشعار العميل بالبريد الإلكتروني.",
      );
    case "pending":
    case "failed":
      return quote.status === "closed"
        ? text(
            "Email not sent (request closed).",
            "لم يُرسل البريد (الطلب مغلق).",
          )
        : text(
            "The email to the customer has not been sent yet. You can retry.",
            "لم يُرسل البريد إلى العميل بعد. يمكنك إعادة المحاولة.",
          );
    case "sending":
      return text("Email being sent…", "جارٍ إرسال البريد…");
    default:
      return text("No email sent.", "لم يُرسل أي بريد.");
  }
}

function reviewFeedback(text: Text, result: ReviewResult) {
  const reviewed = result.status === "in_review";
  if (!reviewed) {
    const known: Record<string, [string, string]> = {
      not_authorized: [
        "You are not authorized to review quote requests.",
        "ليست لديك صلاحية معالجة طلبات عروض الأسعار.",
      ],
      not_authenticated: [
        "Your session has ended. Sign in again.",
        "انتهت جلستك. سجّل الدخول مجدداً.",
      ],
      quote_closed: [
        "This request is already closed.",
        "هذا الطلب مغلق بالفعل.",
      ],
      quote_not_found: ["Request not found.", "الطلب غير موجود."],
    };
    const m = known[result.status] ?? [
      "Something went wrong. Nothing was changed; you can retry.",
      "حدث خطأ. لم يتغير شيء؛ يمكنك إعادة المحاولة.",
    ];
    return { ok: false, message: text(m[0], m[1]) };
  }
  const email = result.email ?? "";
  if (email === "sent" || email === "already_sent")
    return {
      ok: true,
      message: text(
        "Marked in review. The customer has been emailed that their request is being handled.",
        "تم وضع الطلب قيد المعالجة وإشعار العميل بالبريد الإلكتروني.",
      ),
    };
  if (email === "not_configured")
    return {
      ok: false,
      message: text(
        "Marked in review, but email sending is not configured on the server. The email will be sent when you retry after it is set up.",
        "تم وضع الطلب قيد المعالجة، لكن إرسال البريد غير مُعد على الخادم. سيُرسل البريد عند إعادة المحاولة بعد الإعداد.",
      ),
    };
  return {
    ok: false,
    message: text(
      "Marked in review, but the email could not be sent. Retry the email; it will be sent only once.",
      "تم وضع الطلب قيد المعالجة، لكن تعذر إرسال البريد. أعد المحاولة؛ سيُرسل مرة واحدة فقط.",
    ),
  };
}

export function QuotesAdmin({ api }: { api: QuotesApi }) {
  const text = useText();
  const { lang } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<QuoteStatus | "open" | "all">("open");
  const quotes = useQuery({ queryKey: quotesKey, queryFn: () => api.list() });

  if (quotes.isPending)
    return (
      <p role="status">
        {text("Loading quote requests…", "جارٍ تحميل طلبات عروض الأسعار…")}
      </p>
    );
  if (quotes.isError)
    return (
      <div role="alert">
        <p>
          {text(
            "Couldn't load quote requests.",
            "تعذر تحميل طلبات عروض الأسعار.",
          )}
        </p>
        <button className={button} onClick={() => void quotes.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  const current = selected
    ? quotes.data.find((q) => q.id === selected)
    : undefined;
  if (current)
    return (
      <QuoteDetail
        key={current.id}
        api={api}
        quote={current}
        onBack={() => setSelected(null)}
      />
    );

  const count = (s: QuoteStatus) =>
    quotes.data.filter((q) => q.status === s).length;
  const rows = quotes.data.filter((q) =>
    filter === "all"
      ? true
      : filter === "open"
        ? q.status !== "closed"
        : q.status === filter,
  );
  const filters = [
    [
      "open",
      text(
        `Open (${count("new") + count("in_review")})`,
        `مفتوحة (${count("new") + count("in_review")})`,
      ),
    ],
    ["new", text(`New (${count("new")})`, `جديدة (${count("new")})`)],
    [
      "in_review",
      text(
        `In review (${count("in_review")})`,
        `قيد المعالجة (${count("in_review")})`,
      ),
    ],
    [
      "closed",
      text(`Closed (${count("closed")})`, `مغلقة (${count("closed")})`),
    ],
    ["all", text("All", "الكل")],
  ] as const;

  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={text("Filter quote requests", "تصفية طلبات عروض الأسعار")}
      >
        {filters.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={filter === id}
            className={`border px-3 py-1.5 text-sm font-semibold ${filter === id ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary"}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p>
          {text("No quote requests here.", "لا توجد طلبات عروض أسعار هنا.")}
        </p>
      ) : (
        <div className="overflow-x-auto border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-3 text-start">{text("Request", "الطلب")}</th>
                <th className="p-3 text-start">
                  {text("Received", "تاريخ الاستلام")}
                </th>
                <th className="p-3 text-start">{text("Customer", "العميل")}</th>
                <th className="p-3 text-start">{text("City", "المدينة")}</th>
                <th className="p-3 text-start">{text("Status", "الحالة")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((q) => (
                <tr key={q.id} data-quote={q.reference}>
                  <td className="p-3">
                    <button
                      className="font-semibold underline"
                      onClick={() => setSelected(q.id)}
                    >
                      {q.reference}
                    </button>
                    <span className="block max-w-xs truncate text-xs text-muted-foreground">
                      {q.requirements}
                    </span>
                  </td>
                  <td className="p-3">{formatDate(q.submitted_at, lang)}</td>
                  <td className="p-3">
                    {q.contact_name}
                    {q.company ? ` · ${q.company}` : ""}
                  </td>
                  <td className="p-3">{q.city}</td>
                  <td className="p-3">
                    <QuoteStatusBadge status={q.status} outcome={q.outcome} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function QuoteDetail({
  api,
  quote,
  onBack,
}: {
  api: QuotesApi;
  quote: QuoteRow;
  onBack: () => void;
}) {
  const text = useText();
  const { lang } = useStore();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: quotesKey });
  const [busy, setBusy] = useState(false);
  const [confirmReview, setConfirmReview] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [note, setNote] = useState(quote.staff_note ?? "");
  const [closing, setClosing] = useState(false);
  const [outcome, setOutcome] = useState<QuoteOutcome | "">("");
  const [closeNote, setCloseNote] = useState("");

  async function run(action: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    setFeedback(null);
    try {
      setFeedback(await action());
    } catch {
      setFeedback({
        ok: false,
        message: text(
          "Something went wrong. Nothing was changed; you can retry.",
          "حدث خطأ. لم يتغير شيء؛ يمكنك إعادة المحاولة.",
        ),
      });
    }
    setBusy(false);
    await refresh();
  }

  const review = () =>
    run(async () => {
      const result = await api.review(quote.id);
      setConfirmReview(false);
      return reviewFeedback(text, result);
    });
  const saveNote = () =>
    run(async () => {
      await api.saveNote(quote.id, note);
      return { ok: true, message: text("Note saved.", "تم حفظ الملاحظة.") };
    });
  const close = () =>
    run(async () => {
      if (!outcome)
        return {
          ok: false,
          message: text("Choose an outcome.", "اختر النتيجة."),
        };
      await api.close(quote.id, outcome, closeNote);
      setClosing(false);
      return {
        ok: true,
        message: text("Request closed.", "تم إغلاق الطلب."),
      };
    });

  const emailRetry =
    quote.status === "in_review" &&
    (quote.email_status === "pending" || quote.email_status === "failed");

  return (
    <div className="space-y-6">
      <button
        className="inline-flex items-center gap-2 text-sm underline"
        onClick={onBack}
      >
        <ArrowLeft size={16} />
        {text("Back to quote requests", "العودة إلى طلبات عروض الأسعار")}
      </button>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl font-bold">{quote.reference}</h2>
        <QuoteStatusBadge status={quote.status} outcome={quote.outcome} />
      </div>
      {feedback && (
        <p
          role={feedback.ok ? "status" : "alert"}
          className={
            feedback.ok
              ? "border-s-4 border-primary bg-accent p-3 text-sm"
              : "border border-destructive p-3 text-sm text-destructive"
          }
        >
          {feedback.message}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className={`${panel} space-y-4`}>
          <h3 className="font-display text-xl font-bold">
            {text("Request", "الطلب")}
          </h3>
          <p className="whitespace-pre-wrap break-words leading-7">
            {quote.requirements}
          </p>
          {quote.items.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-semibold">
                {text("Items from the customer's cart", "منتجات من سلة العميل")}
              </h4>
              <ul className="divide-y border text-sm">
                {quote.items.map((item, i) => (
                  <li
                    key={`${item.sku}-${i}`}
                    className="flex justify-between gap-4 p-2"
                  >
                    <span>
                      {item.name}{" "}
                      <span className="text-muted-foreground" dir="ltr">
                        ({item.sku})
                      </span>
                    </span>
                    <span className="font-semibold">× {item.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">
                {text("Preferred timeline", "الموعد المفضل")}
              </dt>
              <dd>{quote.timeline ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {text("Received", "تاريخ الاستلام")}
              </dt>
              <dd>{formatDate(quote.submitted_at, lang)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {text("Customer's language", "لغة العميل")}
              </dt>
              <dd>{quote.locale === "ar" ? "العربية" : "English"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                {text("Account", "الحساب")}
              </dt>
              <dd>
                {quote.has_account
                  ? text("Signed-in customer", "عميل مسجّل")
                  : text("Guest", "زائر")}
              </dd>
            </div>
          </dl>
        </section>

        <aside className="space-y-6">
          <section className={`${panel} space-y-3 text-sm`}>
            <h3 className="font-display text-xl font-bold">
              {text("Contact", "التواصل")}
            </h3>
            <p className="font-semibold">
              {quote.contact_name}
              {quote.company ? (
                <span className="block font-normal text-muted-foreground">
                  {quote.company}
                </span>
              ) : null}
            </p>
            <p>
              <a
                className="inline-flex items-center gap-2 underline"
                href={`mailto:${quote.email}?subject=${encodeURIComponent(quote.reference)}`}
              >
                <Mail size={16} />
                <span dir="ltr">{quote.email}</span>
              </a>
            </p>
            {quote.phone && (
              <p>
                <a
                  className="inline-flex items-center gap-2 underline"
                  href={`tel:${quote.phone.replace(/[^+0-9]/g, "")}`}
                >
                  <Phone size={16} />
                  <span dir="ltr">{quote.phone}</span>
                </a>
              </p>
            )}
            <p>
              {text("City", "المدينة")}: {quote.city}
            </p>
            <p className="border-t pt-3 text-muted-foreground">
              {emailText(text, quote)}
            </p>
          </section>
        </aside>
      </div>

      {quote.status === "new" && (
        <section className={`${panel} space-y-3`}>
          <h3 className="flex items-center gap-2 font-display text-xl font-bold">
            <ClipboardCheck size={20} />
            {text("Review", "المعالجة")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {text(
              `Marks the request "in review" and emails ${quote.email} (in ${quote.locale === "ar" ? "Arabic" : "English"}) that it is being handled and that the team will contact them soon. Then follow up by phone or email and close the request.`,
              `يضع الطلب "قيد المعالجة" ويرسل إلى ${quote.email} (بال${quote.locale === "ar" ? "عربية" : "إنجليزية"}) أن طلبه قيد المعالجة وأن الفريق سيتواصل معه قريباً. ثم تابع بالهاتف أو البريد وأغلق الطلب.`,
            )}
          </p>
          {confirmReview ? (
            <div className="flex flex-wrap gap-3">
              <button
                className={button}
                disabled={busy}
                onClick={() => void review()}
              >
                {text(
                  "Confirm: mark in review & email customer",
                  "تأكيد: وضع قيد المعالجة وإرسال البريد",
                )}
              </button>
              <button
                className="underline"
                onClick={() => setConfirmReview(false)}
              >
                {text("Cancel", "إلغاء")}
              </button>
            </div>
          ) : (
            <button
              className={button}
              disabled={busy}
              onClick={() => setConfirmReview(true)}
            >
              {text(
                "Mark in review & notify customer",
                "وضع قيد المعالجة وإشعار العميل",
              )}
            </button>
          )}
        </section>
      )}

      {emailRetry && (
        <section className={`${panel} space-y-3`}>
          <p className="text-sm">{emailText(text, quote)}</p>
          {quote.email_error && (
            <p className="text-xs text-muted-foreground" dir="ltr">
              {quote.email_error}
            </p>
          )}
          <button
            className={secondary}
            disabled={busy}
            onClick={() => void review()}
          >
            {text("Retry the email", "إعادة محاولة إرسال البريد")}
          </button>
        </section>
      )}

      <section className={`${panel} space-y-3`}>
        <h3 className="font-display text-xl font-bold">
          {text("Follow-up notes", "ملاحظات المتابعة")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {text(
            "Visible to admins only. Record calls, prices sent and next steps.",
            "مرئية للمدراء فقط. سجّل المكالمات والأسعار المرسلة والخطوات التالية.",
          )}
        </p>
        <textarea
          name="staff_note"
          className={input}
          rows={4}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          className={secondary}
          disabled={busy || note === (quote.staff_note ?? "")}
          onClick={() => void saveNote()}
        >
          {text("Save note", "حفظ الملاحظة")}
        </button>
      </section>

      {quote.status !== "closed" && (
        <section className={`${panel} space-y-3`}>
          <h3 className="font-display text-xl font-bold">
            {text("Close the request", "إغلاق الطلب")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {quote.status === "new"
              ? text(
                  "Close without emailing the customer, for example spam or a duplicate.",
                  "أغلق دون إرسال بريد إلى العميل، مثلاً لطلب غير صالح أو مكرر.",
                )
              : text(
                  "After the follow-up, record how it ended. The customer is not emailed.",
                  "بعد المتابعة، سجّل النتيجة. لا يُرسل بريد إلى العميل.",
                )}
          </p>
          {closing ? (
            <div className="space-y-3">
              <label className="block space-y-1 text-sm">
                <span className="font-semibold">
                  {text("Outcome", "النتيجة")}
                </span>
                <select
                  name="outcome"
                  className={input}
                  value={outcome}
                  onChange={(e) =>
                    setOutcome(e.target.value as QuoteOutcome | "")
                  }
                >
                  <option value="">{text("Choose…", "اختر…")}</option>
                  {(quote.status === "new"
                    ? (["spam"] as const)
                    : (["won", "lost", "no_response", "spam"] as const)
                  ).map((o) => (
                    <option key={o} value={o}>
                      {outcomeText(text, o)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-semibold">
                  {text("Closing note (optional)", "ملاحظة الإغلاق (اختياري)")}
                </span>
                <textarea
                  name="close_note"
                  className={input}
                  rows={2}
                  maxLength={2000}
                  value={closeNote}
                  onChange={(e) => setCloseNote(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button
                  className={button}
                  disabled={busy || !outcome}
                  onClick={() => void close()}
                >
                  {text("Confirm close", "تأكيد الإغلاق")}
                </button>
                <button className="underline" onClick={() => setClosing(false)}>
                  {text("Cancel", "إلغاء")}
                </button>
              </div>
            </div>
          ) : (
            <button
              className={secondary}
              disabled={busy}
              onClick={() => setClosing(true)}
            >
              {text("Close request…", "إغلاق الطلب…")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

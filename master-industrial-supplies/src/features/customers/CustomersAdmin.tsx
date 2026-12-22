import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download } from "lucide-react";
import { Money, button, input, panel, useText } from "@/features/store/ui";
import {
  contactsToCsv,
  parseTags,
  type Contact,
  type ContactFilter,
  type CustomersAdminApi,
  type WinbackEmail,
} from "./service";

// Admin tab "Customers": every contact (accounts, buyers, quote requesters) with live order
// figures, search, filters, notes/tags and CSV export; plus the win-back email switch and log.
// All data comes from admin-only database functions that re-check the role.

const PAGE = 50;

const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString() : "—";

export function CustomersAdmin({ api }: { api: CustomersAdminApi }) {
  const text = useText();
  const [view, setView] = useState<"contacts" | "winback">("contacts");
  return (
    <div className="space-y-5">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={text("Customer sections", "أقسام العملاء")}
      >
        {(
          [
            ["contacts", text("Contacts", "جهات الاتصال")],
            ["winback", text("Win-back email", "رسالة استعادة العملاء")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            className={`border px-3 py-1.5 text-sm ${view === id ? "border-primary bg-primary text-primary-foreground" : ""}`}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "contacts" ? <Contacts api={api} /> : <Winback api={api} />}
    </div>
  );
}

function Contacts({ api }: { api: CustomersAdminApi }) {
  const text = useText();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ContactFilter>("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Contact | null>(null);
  const [exporting, setExporting] = useState<"idle" | "busy" | "error">("idle");
  const contacts = useQuery({
    queryKey: ["admin", "contacts", search, filter, page],
    queryFn: () =>
      api.list({ search, filter, limit: PAGE, offset: page * PAGE }),
    placeholderData: (previous) => previous,
  });
  const filters: Array<[ContactFilter, string]> = [
    ["all", text("All", "الكل")],
    ["customers", text("Customers (ordered)", "عملاء (لديهم طلبات)")],
    ["quote_only", text("Quote requests only", "طلبات عروض أسعار فقط")],
    ["accounts_only", text("Accounts, no order yet", "حسابات بدون طلبات")],
    [
      "winback_ready",
      text("Inactive (win-back ready)", "غير نشطين (جاهزون للاستعادة)"),
    ],
    ["unsubscribed", text("Unsubscribed", "ألغوا الاشتراك")],
  ];

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setSearch(draft.trim());
    setPage(0);
  }

  async function exportCsv() {
    setExporting("busy");
    try {
      const all = await api.list({ search, filter, limit: 5000, offset: 0 });
      const blob = new Blob([contactsToCsv(all.rows)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mis-contacts-${filter}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExporting("idle");
    } catch {
      setExporting("error");
    }
  }

  if (selected)
    return (
      <ContactDetail
        api={api}
        contact={selected}
        onBack={() => setSelected(null)}
      />
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {text(
          "Everyone who created an account, ordered, asked for a quote or signed up before launch, in one list. Order figures are always up to date. Export to CSV for a spreadsheet; keep the file private.",
          "كل من أنشأ حساباً أو طلب أو أرسل طلب عرض سعر أو سجّل قبل الافتتاح، في قائمة واحدة. أرقام الطلبات محدثة دائماً. يمكن التصدير إلى CSV لجدول بيانات؛ احتفظ بالملف بشكل خاص.",
        )}
      </p>
      <form
        onSubmit={applySearch}
        className="flex flex-wrap gap-2"
        role="search"
      >
        <input
          className={`${input} max-w-sm`}
          value={draft}
          maxLength={100}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={text(
            "Search name, email, phone, company, city, tag",
            "ابحث بالاسم أو البريد أو الهاتف أو الشركة أو المدينة أو الوسم",
          )}
          aria-label={text("Search contacts", "البحث في جهات الاتصال")}
        />
        <button type="submit" className={button}>
          {text("Search", "بحث")}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-2 border px-4 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={exporting === "busy"}
          onClick={() => void exportCsv()}
        >
          <Download size={16} />
          {exporting === "busy"
            ? text("Exporting…", "جارٍ التصدير…")
            : text("Export CSV", "تصدير CSV")}
        </button>
      </form>
      {exporting === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {text(
            "The export failed. Please try again.",
            "فشل التصدير. يرجى المحاولة مجدداً.",
          )}
        </p>
      )}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={text("Filter", "تصفية")}
      >
        {filters.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            className={`border px-3 py-1.5 text-sm ${filter === id ? "border-primary bg-primary text-primary-foreground" : ""}`}
            onClick={() => {
              setFilter(id);
              setPage(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {contacts.isPending ? (
        <p role="status">
          {text("Loading contacts…", "جارٍ تحميل جهات الاتصال…")}
        </p>
      ) : contacts.isError ? (
        <div role="alert" className="space-y-3">
          <p>{text("Couldn't load contacts.", "تعذر تحميل جهات الاتصال.")}</p>
          <button className={button} onClick={() => void contacts.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : contacts.data.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {text("No contacts here.", "لا توجد جهات اتصال هنا.")}
        </p>
      ) : (
        <>
          <p className="text-sm font-semibold">
            {text(
              `${contacts.data.total} contacts`,
              `${contacts.data.total} جهة اتصال`,
            )}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-start text-xs uppercase text-muted-foreground">
                  <th className="p-2 text-start">
                    {text("Contact", "جهة الاتصال")}
                  </th>
                  <th className="p-2 text-start">
                    {text("Company / city", "الشركة / المدينة")}
                  </th>
                  <th className="p-2 text-start">
                    {text("Orders", "الطلبات")}
                  </th>
                  <th className="p-2 text-start">{text("Spent", "المدفوع")}</th>
                  <th className="p-2 text-start">
                    {text("Last order", "آخر طلب")}
                  </th>
                  <th className="p-2 text-start">
                    {text("News emails", "رسائل الأخبار")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {contacts.data.rows.map((c) => (
                  <tr key={c.id} className="border-b align-top">
                    <td className="p-2">
                      <button
                        type="button"
                        className="text-start font-semibold text-primary underline"
                        onClick={() => setSelected(c)}
                      >
                        {c.name || c.email}
                      </button>
                      <span className="block text-xs text-muted-foreground">
                        {c.email}
                      </span>
                      {c.tags.length > 0 && (
                        <span className="block text-xs">
                          {c.tags.map((t) => `#${t}`).join(" ")}
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      {[c.company, c.city].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="p-2">
                      {c.orders_count}
                      {c.open_orders > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {text(
                            `${c.open_orders} open`,
                            `${c.open_orders} مفتوحة`,
                          )}
                        </span>
                      )}
                      {c.quotes_count > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {text(
                            `${c.quotes_count} quotes`,
                            `${c.quotes_count} عروض`,
                          )}
                        </span>
                      )}
                    </td>
                    <td className="p-2">
                      <Money value={c.total_spent_lyd} />
                    </td>
                    <td className="p-2">{date(c.last_order_at)}</td>
                    <td className="p-2">
                      {c.subscribed
                        ? text("Yes", "نعم")
                        : text("Unsubscribed", "ألغى الاشتراك")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {contacts.data.total > PAGE && (
            <div className="flex items-center gap-3 text-sm">
              <button
                type="button"
                className="border px-3 py-1.5 disabled:opacity-40"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                {text("Previous", "السابق")}
              </button>
              <span>
                {page + 1} / {Math.ceil(contacts.data.total / PAGE)}
              </span>
              <button
                type="button"
                className="border px-3 py-1.5 disabled:opacity-40"
                disabled={(page + 1) * PAGE >= contacts.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                {text("Next", "التالي")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ContactDetail({
  api,
  contact,
  onBack,
}: {
  api: CustomersAdminApi;
  contact: Contact;
  onBack: () => void;
}) {
  const text = useText();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [tags, setTags] = useState(contact.tags.join(", "));
  const [subscribed, setSubscribed] = useState(contact.subscribed);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "contacts"] });
  const save = useMutation({
    mutationFn: () => api.update(contact.id, notes, parseTags(tags)),
    onSuccess: refresh,
  });
  const unsubscribe = useMutation({
    mutationFn: () => api.unsubscribe(contact.id),
    onSuccess: () => {
      setSubscribed(false);
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ["admin", "winback"] });
    },
  });
  const sourceLabel = {
    account: text("Created an account", "أنشأ حساباً"),
    order: text("Placed an order", "قدّم طلباً"),
    quote: text("Sent a quote request", "أرسل طلب عرض سعر"),
    prelaunch: text("Pre-launch sign-up", "تسجيل ما قبل الافتتاح"),
  }[contact.source];
  const rows: Array<[string, React.ReactNode]> = [
    [text("Email", "البريد"), contact.email],
    [text("Phone", "الهاتف"), contact.phone ?? "—"],
    [text("Company", "الشركة"), contact.company ?? "—"],
    [text("City", "المدينة"), contact.city ?? "—"],
    [
      text("Language", "اللغة"),
      contact.locale === "ar" ? "العربية" : "English",
    ],
    [
      text("Account", "الحساب"),
      contact.has_account
        ? text("Yes", "نعم")
        : text("No (guest)", "لا (زائر)"),
    ],
    [
      text("First contact", "أول تواصل"),
      `${date(contact.first_seen_at)} · ${sourceLabel}`,
    ],
    [text("Last activity", "آخر نشاط"), date(contact.last_activity_at)],
    [
      text("Orders", "الطلبات"),
      text(
        `${contact.orders_count} (${contact.delivered_count} delivered, ${contact.open_orders} open)`,
        `${contact.orders_count} (${contact.delivered_count} مُسلّمة، ${contact.open_orders} مفتوحة)`,
      ),
    ],
    [
      text("Total paid", "إجمالي المدفوع"),
      <Money key="m" value={contact.total_spent_lyd} />,
    ],
    [
      text("First / last order", "أول / آخر طلب"),
      `${date(contact.first_order_at)} / ${date(contact.last_order_at)}`,
    ],
    [
      text("Quote requests", "طلبات عروض الأسعار"),
      `${contact.quotes_count} (${date(contact.last_quote_at)})`,
    ],
    [
      text("Review", "التقييم"),
      contact.review_rating ? `${contact.review_rating}/5` : "—",
    ],
    [
      text("Survey average", "متوسط الاستبيان"),
      contact.survey_rating ? `${contact.survey_rating}/5` : "—",
    ],
    [
      text("Last win-back email", "آخر رسالة استعادة"),
      date(contact.last_winback_at),
    ],
    [
      text("News emails", "رسائل الأخبار"),
      subscribed
        ? text("Subscribed", "مشترك")
        : text(
            `Unsubscribed ${date(contact.unsubscribed_at)}`,
            `ألغى الاشتراك ${date(contact.unsubscribed_at)}`,
          ),
    ],
  ];
  return (
    <div className="space-y-5">
      <button
        type="button"
        className="inline-flex items-center gap-2 text-sm font-semibold"
        onClick={onBack}
      >
        <ArrowLeft size={16} className="rtl:rotate-180" />
        {text("All contacts", "كل جهات الاتصال")}
      </button>
      <div className={panel}>
        <h2 className="font-display text-2xl font-bold">
          {contact.name || contact.email}
        </h2>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <form
        className={`${panel} space-y-4`}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <label className="block space-y-2 text-sm">
          <span>
            {text(
              "Staff notes (only admins see them)",
              "ملاحظات الموظفين (للمسؤولين فقط)",
            )}
          </span>
          <textarea
            className={input}
            rows={4}
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <label className="block space-y-2 text-sm">
          <span>
            {text(
              "Tags, separated by commas (e.g. vip, contractor)",
              "وسوم مفصولة بفواصل (مثل vip، مقاول)",
            )}
          </span>
          <input
            className={input}
            value={tags}
            maxLength={800}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
        <button type="submit" className={button} disabled={save.isPending}>
          {text("Save notes and tags", "حفظ الملاحظات والوسوم")}
        </button>
        {save.isSuccess && (
          <p role="status" className="text-sm">
            {text("Saved.", "تم الحفظ.")}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="text-sm text-destructive">
            {text(
              "Not saved. Use at most 20 tags of 40 characters.",
              "لم يتم الحفظ. استخدم 20 وسماً كحد أقصى بطول 40 حرفاً.",
            )}
          </p>
        )}
      </form>
      {subscribed && (
        <div className={`${panel} space-y-3 text-sm`}>
          <p>
            {text(
              "If this person asked (by phone or email) to stop receiving news emails, record it here. Only they can subscribe again.",
              "إذا طلب هذا الشخص (هاتفياً أو بالبريد) إيقاف رسائل الأخبار، سجّل ذلك هنا. يمكنه وحده إعادة الاشتراك.",
            )}
          </p>
          <button
            type="button"
            className="border px-4 py-2 font-semibold disabled:opacity-50"
            disabled={unsubscribe.isPending}
            onClick={() => {
              if (
                window.confirm(
                  text(
                    "Unsubscribe this contact from news emails?",
                    "إلغاء اشتراك جهة الاتصال هذه في رسائل الأخبار؟",
                  ),
                )
              )
                unsubscribe.mutate();
            }}
          >
            {text("Record unsubscribe request", "تسجيل طلب إلغاء الاشتراك")}
          </button>
          {unsubscribe.isError && (
            <p role="alert" className="text-destructive">
              {text("Please try again.", "يرجى المحاولة مجدداً.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Winback({ api }: { api: CustomersAdminApi }) {
  const text = useText();
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["admin", "winback"],
    queryFn: () => api.overview(),
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => api.setEnabled(enabled),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["admin", "winback"] }),
  });
  const statusLabel: Record<WinbackEmail["status"], string> = {
    pending: text("Waiting", "بالانتظار"),
    sending: text("Sending", "قيد الإرسال"),
    sent: text("Sent", "أُرسلت"),
    failed: text("Failed (will retry)", "فشلت (ستُعاد المحاولة)"),
    skipped: text("Not sent", "لم تُرسل"),
  };
  const skipLabel: Record<string, string> = {
    campaign_off: text("campaign switched off", "تم إيقاف الحملة"),
    unsubscribed: text("unsubscribed", "ألغى الاشتراك"),
    open_order: text("has an open order", "لديه طلب مفتوح"),
    ordered_recently: text("ordered recently", "طلب مؤخراً"),
    not_eligible: text("no longer eligible", "لم يعد مؤهلاً"),
  };

  if (overview.isPending)
    return <p role="status">{text("Loading…", "جارٍ التحميل…")}</p>;
  if (overview.isError)
    return (
      <div role="alert" className="space-y-3">
        <p>{text("Couldn't load the campaign.", "تعذر تحميل الحملة.")}</p>
        <button className={button} onClick={() => void overview.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  const o = overview.data;
  return (
    <div className="space-y-5">
      <div className={`${panel} space-y-4`}>
        <h2 className="font-display text-xl font-bold">
          {text(
            '"We haven\'t seen you in a while" email',
            'رسالة "لم نرك منذ فترة"',
          )}
        </h2>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>
            {text(
              `Sent to customers whose last order was more than ${o.after_days} days ago, with at least one delivered order.`,
              `تُرسل للعملاء الذين مضى على آخر طلب لهم أكثر من ${o.after_days} يوماً، ولديهم طلب مُسلّم واحد على الأقل.`,
            )}
          </li>
          <li>
            {text(
              `Never more than once every ${o.repeat_months} months per customer; never to someone with an open order, to staff, or to anyone who unsubscribed.`,
              `لا تُرسل أكثر من مرة كل ${o.repeat_months} أشهر للعميل؛ ولا تُرسل لمن لديه طلب مفتوح أو للموظفين أو لمن ألغى الاشتراك.`,
            )}
          </li>
          <li>
            {text(
              `In the customer's language (English or Arabic), every day except Friday, 09:00–18:00 Libya time, at most ${o.daily_cap} per day.`,
              `بلغة العميل (عربية أو إنجليزية)، كل الأيام عدا الجمعة، من 09:00 إلى 18:00 بتوقيت ليبيا، بحد أقصى ${o.daily_cap} يومياً.`,
            )}
          </li>
          <li>
            {text(
              "Every email has a one-click unsubscribe link. Order and delivery emails are not affected.",
              "كل رسالة تحتوي على رابط لإلغاء الاشتراك بنقرة واحدة. لا يؤثر ذلك على رسائل الطلبات والتوصيل.",
            )}
          </li>
        </ul>
        <p className="text-sm font-semibold" role="status">
          {o.enabled
            ? text(
                "Status: ON — emails are sent automatically.",
                "الحالة: مفعّلة — تُرسل الرسائل تلقائياً.",
              )
            : text(
                "Status: OFF — nothing is sent.",
                "الحالة: متوقفة — لا يُرسل شيء.",
              )}
        </p>
        <button
          type="button"
          className={
            o.enabled ? "border px-5 py-3 text-sm font-semibold" : button
          }
          disabled={toggle.isPending}
          onClick={() => {
            const next = !o.enabled;
            const question = next
              ? text(
                  `Switch the campaign on? ${o.ready_now} customer(s) are ready to receive the email now.`,
                  `تفعيل الحملة؟ ${o.ready_now} عميل جاهز لتلقي الرسالة الآن.`,
                )
              : text(
                  "Switch the campaign off? Unsent emails will be cancelled.",
                  "إيقاف الحملة؟ سيتم إلغاء الرسائل غير المرسلة.",
                );
            if (window.confirm(question)) toggle.mutate(next);
          }}
        >
          {o.enabled ? text("Switch off", "إيقاف") : text("Switch on", "تفعيل")}
        </button>
        {toggle.isError && (
          <p role="alert" className="text-sm text-destructive">
            {text(
              "Not saved. Please try again.",
              "لم يتم الحفظ. يرجى المحاولة مجدداً.",
            )}
          </p>
        )}
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-5">
        {(
          [
            [text("Ready now", "جاهزون الآن"), o.ready_now],
            [text("Waiting to send", "بانتظار الإرسال"), o.waiting],
            [text("Sent (30 days)", "أُرسلت (30 يوماً)"), o.sent_30_days],
            [text("Sent (total)", "أُرسلت (الإجمالي)"), o.sent_total],
            [text("Unsubscribed", "ألغوا الاشتراك"), o.unsubscribed],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="border bg-card p-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-display text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="font-semibold">{text("Latest emails", "أحدث الرسائل")}</h3>
      {o.recent.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {text("No win-back email yet.", "لا توجد رسائل استعادة بعد.")}
        </p>
      ) : (
        <ul className="divide-y border text-sm">
          {o.recent.map((m) => (
            <li key={m.id} className="flex flex-wrap justify-between gap-2 p-3">
              <span>
                <span className="font-semibold">{m.name || m.email}</span>
                <span className="block text-xs text-muted-foreground">
                  {m.email}
                </span>
              </span>
              <span className="text-end">
                {statusLabel[m.status]}
                {m.skip_reason &&
                  ` — ${skipLabel[m.skip_reason] ?? m.skip_reason}`}
                <span className="block text-xs text-muted-foreground">
                  {new Date(m.sent_at ?? m.created_at).toLocaleString()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

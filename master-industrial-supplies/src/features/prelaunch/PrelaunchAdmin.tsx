import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download } from "lucide-react";
import { useStore } from "@/features/store/state";
import { button, input, panel, useText } from "@/features/store/ui";
import {
  categoryOptions,
  channelOptions,
  contactMethodOptions,
  customerTypeOptions,
  frequencyOptions,
  labelOf,
  orderSizeOptions,
  sectorOptions,
  statusOptions,
  type Option,
} from "./options";
import {
  signupsToCsv,
  summarize,
  type Count,
  type PrelaunchAdminApi,
  type SignupRow,
  type SignupStatus,
} from "./service";
import { usePrelaunchSignups } from "./useSignups";

// Admin tab "Pre-launch": who signed up, what they need (counts per category, sector, city and
// buying habits), filters, details with status and note, delete, and CSV export.

export function PrelaunchAdmin({ api }: { api: PrelaunchAdminApi }) {
  const text = useText();
  const { lang } = useStore();
  const signups = usePrelaunchSignups(api);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [buyingFor, setBuyingFor] = useState("");
  const [sector, setSector] = useState("");
  const [status, setStatus] = useState("not_spam");

  const rows = useMemo(() => signups.data ?? [], [signups.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (status === "all" ||
          (status === "not_spam"
            ? r.status !== "spam"
            : r.status === status)) &&
        (!category || r.categories.includes(category)) &&
        (!buyingFor || r.customer_type === buyingFor) &&
        (!sector || r.sector === sector) &&
        (!q ||
          [r.contact_name, r.company, r.email, r.phone, r.city, r.needs, r.wish]
            .filter(Boolean)
            .some((v) => v!.toLowerCase().includes(q))),
    );
  }, [rows, search, category, buyingFor, sector, status]);
  const summary = useMemo(() => summarize(rows), [rows]);

  if (signups.isPending)
    return (
      <p role="status">{text("Loading sign-ups…", "جارٍ تحميل التسجيلات…")}</p>
    );
  if (signups.isError)
    return (
      <p role="alert" className="text-destructive">
        {text("Sign-ups could not be loaded.", "تعذر تحميل التسجيلات.")}
      </p>
    );

  const current = selected ? rows.find((r) => r.id === selected) : undefined;
  if (current)
    return (
      <SignupDetail api={api} row={current} onBack={() => setSelected(null)} />
    );

  function exportCsv() {
    const blob = new Blob([signupsToCsv(filtered)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mis-prelaunch-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold">
          {text("Pre-launch sign-ups", "تسجيلات ما قبل الافتتاح")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {text(
            "People who asked to be contacted at launch, from the public page /join. Spam is left out of the counts. Keep exported files private.",
            "الأشخاص الذين طلبوا التواصل معهم عند الافتتاح، من الصفحة العامة ‎/join. لا تُحتسب الرسائل المزعجة. احتفظ بالملفات المصدّرة بشكل خاص.",
          )}
        </p>
      </div>
      <PrelaunchSummaryView summary={summary} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 flex-1 space-y-1 text-sm">
          <span>{text("Search", "بحث")}</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={input}
            placeholder={text(
              "Name, company, city, email, phone, needs…",
              "الاسم، الشركة، المدينة، البريد، الهاتف، الاحتياجات…",
            )}
          />
        </label>
        <FilterSelect
          label={text("Category", "الفئة")}
          value={category}
          onChange={setCategory}
          options={categoryOptions}
        />
        <FilterSelect
          label={text("Buying for", "يشتري لـ")}
          value={buyingFor}
          onChange={setBuyingFor}
          options={customerTypeOptions}
        />
        <FilterSelect
          label={text("Sector", "القطاع")}
          value={sector}
          onChange={setSector}
          options={sectorOptions}
        />
        <label className="space-y-1 text-sm">
          <span>{text("Status", "الحالة")}</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={input}
          >
            <option value="not_spam">
              {text("All but spam", "الكل عدا المزعج")}
            </option>
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {text(o.en, o.ar)}
              </option>
            ))}
            <option value="all">{text("All", "الكل")}</option>
          </select>
        </label>
        <button
          className={button}
          onClick={exportCsv}
          disabled={!filtered.length}
        >
          <Download size={16} />
          {text("Export CSV", "تصدير CSV")}
        </button>
      </div>
      <p className="text-sm text-muted-foreground">
        {text(`${filtered.length} sign-ups`, `${filtered.length} تسجيل`)}
      </p>
      {filtered.length === 0 ? (
        <p className={panel}>
          {rows.length
            ? text(
                "No sign-up matches these filters.",
                "لا توجد تسجيلات مطابقة.",
              )
            : text("No sign-ups yet.", "لا توجد تسجيلات بعد.")}
        </p>
      ) : (
        <ul className="divide-y border">
          {filtered.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => setSelected(r.id)}
                className="grid w-full gap-1 px-4 py-3 text-start text-sm hover:bg-muted sm:grid-cols-[110px_1fr_1fr_auto] sm:items-center sm:gap-4"
              >
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {r.submitted_at.slice(0, 10)}
                </span>
                <span className="font-semibold">
                  {r.contact_name}
                  {r.company ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {r.company}
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground">
                  {r.city} ·{" "}
                  {r.categories
                    .map((c) => labelOf(categoryOptions, c, lang))
                    .join(", ")}
                </span>
                <StatusBadge status={r.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: SignupStatus }) {
  const { lang } = useStore();
  const style =
    status === "new"
      ? "bg-primary text-primary-foreground"
      : status === "spam"
        ? "bg-muted text-muted-foreground"
        : "border";
  return (
    <span
      className={`justify-self-start px-2 py-1 text-xs font-semibold ${style}`}
    >
      {labelOf(statusOptions, status, lang)}
    </span>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
}) {
  const text = useText();
  return (
    <label className="space-y-1 text-sm">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={input}
      >
        <option value="">{text("All", "الكل")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {text(o.en, o.ar)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Counts per answer; also shown in the Reports tab. */
export function PrelaunchSummaryView({
  summary,
  compact = false,
}: {
  summary: ReturnType<typeof summarize>;
  compact?: boolean;
}) {
  const text = useText();
  const { lang } = useStore();
  const lists: Array<[string, Count[], Option[] | null]> = [
    [
      text("Product categories", "فئات المنتجات"),
      summary.byCategory,
      categoryOptions,
    ],
    [
      text("Buying for", "يشتري لـ"),
      summary.byCustomerType,
      customerTypeOptions,
    ],
    [text("Sectors", "القطاعات"), summary.bySector, sectorOptions],
    [text("Cities", "المدن"), summary.byCity.slice(0, 10), null],
    ...(compact
      ? []
      : ([
          [
            text("How often they buy", "عدد مرات الشراء"),
            summary.byFrequency,
            frequencyOptions,
          ],
          [
            text("Typical order", "قيمة الطلب المعتادة"),
            summary.byOrderSize,
            orderSizeOptions,
          ],
          [
            text("Buy today from", "يشترون حالياً من"),
            summary.byChannel,
            channelOptions,
          ],
          [
            text("Contact by", "وسيلة التواصل"),
            summary.byContactMethod,
            contactMethodOptions,
          ],
        ] as Array<[string, Count[], Option[] | null]>)),
  ];
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            [text("Sign-ups", "التسجيلات"), summary.total],
            [text("Last 7 days", "آخر 7 أيام"), summary.last7days],
            [text("With email", "مع بريد"), summary.withEmail],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.total > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lists.map(([title, counts, options]) => (
            <section key={title} className="border bg-card p-4">
              <h3 className="mb-3 text-sm font-semibold">{title}</h3>
              {counts.length === 0 ? (
                <p className="text-sm text-muted-foreground">—</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {counts.map((c) => (
                    <li key={c.key}>
                      <div className="flex justify-between gap-2">
                        <span>
                          {options ? labelOf(options, c.key, lang) : c.key}
                        </span>
                        <span className="font-semibold">{c.count}</span>
                      </div>
                      <div className="mt-1 h-1.5 bg-muted">
                        <div
                          className="h-1.5 bg-primary"
                          style={{
                            width: `${Math.round((c.count / summary.total) * 100)}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function SignupDetail({
  api,
  row,
  onBack,
}: {
  api: PrelaunchAdminApi;
  row: SignupRow;
  onBack: () => void;
}) {
  const text = useText();
  const { lang } = useStore();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SignupStatus>(row.status);
  const [note, setNote] = useState(row.staff_note ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "prelaunch"] });
  const save = useMutation({
    mutationFn: () => api.update(row.id, status, note),
    onSuccess: () => void refresh(),
  });
  const remove = useMutation({
    mutationFn: () => api.remove(row.id),
    onSuccess: async () => {
      await refresh();
      onBack();
    },
  });
  const emailLabel: Record<string, [string, string]> = {
    pending: ["Waiting to be sent", "بانتظار الإرسال"],
    sending: ["Sending", "قيد الإرسال"],
    sent: ["Sent", "أُرسلت"],
    failed: ["Not sent (error)", "لم تُرسل (خطأ)"],
    skipped: ["Not sent (unsubscribed)", "لم تُرسل (ألغى الاشتراك)"],
  };
  const details: Array<[string, string]> = [
    [
      text("Signed up", "تاريخ التسجيل"),
      new Date(row.submitted_at).toLocaleString(
        lang === "ar" ? "ar-LY" : "en-GB",
      ),
    ],
    [text("Email", "البريد"), row.email ?? "—"],
    [text("Phone", "الهاتف"), row.phone ?? "—"],
    [
      text("Buying for", "يشتري لـ"),
      labelOf(customerTypeOptions, row.customer_type, lang),
    ],
    [text("Company", "الشركة"), row.company ?? "—"],
    [text("City", "المدينة"), row.city],
    [text("Sector", "القطاع"), labelOf(sectorOptions, row.sector, lang)],
    [
      text("Categories", "الفئات"),
      row.categories.map((c) => labelOf(categoryOptions, c, lang)).join(", "),
    ],
    [
      text("How often", "كم مرة"),
      labelOf(frequencyOptions, row.purchase_frequency, lang),
    ],
    [
      text("Typical order", "قيمة الطلب"),
      labelOf(orderSizeOptions, row.order_size, lang),
    ],
    [
      text("Buys today from", "يشتري حالياً من"),
      labelOf(channelOptions, row.current_channel, lang),
    ],
    [
      text("Contact by", "التواصل عبر"),
      labelOf(contactMethodOptions, row.contact_method, lang),
    ],
    [text("Language", "اللغة"), row.locale === "ar" ? "العربية" : "English"],
    [
      text("Thank-you email", "رسالة الشكر"),
      row.email_status
        ? text(
            ...(emailLabel[row.email_status] ?? [
              row.email_status,
              row.email_status,
            ]),
          )
        : text("No email address", "لا يوجد بريد"),
    ],
  ];
  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm font-semibold hover:text-primary"
      >
        <ArrowLeft size={16} className="rtl:rotate-180" />
        {text("All sign-ups", "كل التسجيلات")}
      </button>
      <div className={panel}>
        <h2 className="font-display text-2xl font-bold">{row.contact_name}</h2>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[180px_1fr]">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-6 font-semibold">
          {text("What they need most", "ما يحتاجونه أكثر")}
        </h3>
        <p className="mt-1 whitespace-pre-line text-sm">{row.needs}</p>
        {row.wish && (
          <>
            <h3 className="mt-4 font-semibold">
              {text(
                "What they wish a supplier offered",
                "ما يتمنون أن يقدمه المورّد",
              )}
            </h3>
            <p className="mt-1 whitespace-pre-line text-sm">{row.wish}</p>
          </>
        )}
      </div>
      <div className={`${panel} space-y-4`}>
        <label className="block space-y-1 text-sm">
          <span>{text("Status", "الحالة")}</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as SignupStatus)}
            className={input}
          >
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {text(o.en, o.ar)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span>{text("Staff note", "ملاحظة الفريق")}</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            rows={3}
            className={input}
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <button
            className={button}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {text("Save", "حفظ")}
          </button>
          {confirmDelete ? (
            <>
              <button
                className="border border-destructive px-5 py-3 text-sm font-semibold text-destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {text("Yes, delete this sign-up", "نعم، احذف هذا التسجيل")}
              </button>
              <button
                className="border px-5 py-3 text-sm"
                onClick={() => setConfirmDelete(false)}
              >
                {text("Cancel", "إلغاء")}
              </button>
            </>
          ) : (
            <button
              className="border px-5 py-3 text-sm hover:border-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              {text("Delete…", "حذف…")}
            </button>
          )}
        </div>
        {save.isSuccess && (
          <p role="status" className="text-sm text-primary">
            {text("Saved.", "تم الحفظ.")}
          </p>
        )}
        {(save.isError || remove.isError) && (
          <p role="alert" className="text-sm text-destructive">
            {text(
              "That did not work. Please try again.",
              "لم تنجح العملية. يرجى المحاولة مجدداً.",
            )}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {text(
            "Deleting removes the answers only. If the person asked not to be contacted, also record the unsubscribe in Customers.",
            "الحذف يزيل الإجابات فقط. إذا طلب الشخص عدم التواصل معه، سجّل أيضاً إلغاء الاشتراك في تبويب العملاء.",
          )}
        </p>
      </div>
    </div>
  );
}

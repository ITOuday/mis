import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Money, button, useText } from "@/features/store/ui";
import { useStore } from "@/features/store/state";
import { ReportEmailPanel } from "./ReportEmailPanel";
import { PrelaunchSummaryView } from "@/features/prelaunch/PrelaunchAdmin";
import { usePrelaunchSignups } from "@/features/prelaunch/useSignups";
import {
  summarize,
  type PrelaunchAdminApi,
} from "@/features/prelaunch/service";
import {
  change,
  presetRange,
  winRate,
  type PeriodPreset,
  type Report,
  type ReportEmailApi,
  type ReportsApi,
  type SeriesPoint,
} from "./service";

// Admin tab "Reports": sales, products & stock, customers & quotes and storefront searches for a
// period, compared with the previous period of the same length. Data comes from
// public.admin_reports (admins only).

export function ReportsAdmin({
  api,
  emailApi,
  prelaunchApi,
  today,
}: {
  api: ReportsApi;
  /** Pre-launch sign-ups summary (omitted in tests that don't need it). */
  prelaunchApi?: PrelaunchAdminApi | undefined;
  /** Monthly report email settings (omitted in tests that don't need it). */
  emailApi?: ReportEmailApi | undefined;
  /** Injectable for tests. */
  today?: Date;
}) {
  const text = useText();
  const [preset, setPreset] = useState<PeriodPreset>("30d");
  const range = presetRange(preset, today);
  const report = useQuery({
    queryKey: ["admin", "reports", range.from, range.to],
    queryFn: () => api.get(range.from, range.to),
    placeholderData: (previous) => previous,
  });
  const presets: Array<[PeriodPreset, string]> = [
    ["7d", text("Last 7 days", "آخر 7 أيام")],
    ["30d", text("Last 30 days", "آخر 30 يوماً")],
    ["90d", text("Last 90 days", "آخر 90 يوماً")],
    ["year", text("This year", "هذا العام")],
    ["last_year", text("Last year", "العام الماضي")],
  ];
  return (
    <div className="space-y-6">
      {emailApi && <ReportEmailPanel api={emailApi} />}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={text("Period", "الفترة")}
      >
        {presets.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={preset === id}
            className={`border px-3 py-1.5 text-sm ${preset === id ? "border-primary bg-primary text-primary-foreground" : ""}`}
            onClick={() => setPreset(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {report.isPending ? (
        <p role="status">{text("Loading reports…", "جارٍ تحميل التقارير…")}</p>
      ) : report.isError ? (
        <div role="alert" className="space-y-3">
          <p>{text("Couldn't load the reports.", "تعذر تحميل التقارير.")}</p>
          <button className={button} onClick={() => void report.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </div>
      ) : (
        <div
          className={`space-y-8 transition-opacity ${report.isPlaceholderData ? "opacity-60" : ""}`}
        >
          <p className="text-sm text-muted-foreground">
            {text(
              `${report.data.period.from} to ${report.data.period.to}, compared with ${report.data.period.previous_from} to ${report.data.period.previous_to}. Cancelled orders are not counted in sales. Days are Libya time.`,
              `من ${report.data.period.from} إلى ${report.data.period.to}، مقارنة بالفترة من ${report.data.period.previous_from} إلى ${report.data.period.previous_to}. الطلبات الملغاة لا تُحسب في المبيعات. الأيام بتوقيت ليبيا.`,
            )}
          </p>
          <Sales report={report.data} />
          <Products report={report.data} />
          <Customers report={report.data} />
          <Searches report={report.data} />
        </div>
      )}
      {prelaunchApi && <PrelaunchSection api={prelaunchApi} />}
    </div>
  );
}

/** All pre-launch sign-ups so far (not limited to the period above). */
function PrelaunchSection({ api }: { api: PrelaunchAdminApi }) {
  const text = useText();
  const signups = usePrelaunchSignups(api);
  return (
    <Section
      title={text(
        "Pre-launch sign-ups (all time)",
        "تسجيلات ما قبل الافتتاح (منذ البداية)",
      )}
    >
      {signups.isPending ? (
        <p role="status">{text("Loading…", "جارٍ التحميل…")}</p>
      ) : signups.isError ? (
        <p role="alert">
          {text("Sign-ups could not be loaded.", "تعذر تحميل التسجيلات.")}
        </p>
      ) : (
        <PrelaunchSummaryView summary={summarize(signups.data)} compact />
      )}
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Kpi({
  label,
  value,
  current,
  previous,
}: {
  label: string;
  value: ReactNode;
  current?: number;
  previous?: number | null;
}) {
  const text = useText();
  const delta =
    current === undefined || previous === undefined
      ? undefined
      : change(current, previous);
  return (
    <div className="border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-bold">{value}</dd>
      {delta !== undefined && (
        <dd className="mt-1 text-xs text-muted-foreground">
          {delta === null
            ? text(
                "No earlier data to compare",
                "لا توجد بيانات سابقة للمقارنة",
              )
            : text(
                `${delta > 0 ? "▲ +" : delta < 0 ? "▼ " : ""}${delta}% vs previous period`,
                `${delta > 0 ? "▲ +" : delta < 0 ? "▼ " : ""}${delta}% مقارنة بالفترة السابقة`,
              )}
        </dd>
      )}
    </div>
  );
}

function Table({
  caption,
  head,
  rows,
  empty,
}: {
  caption: string;
  head: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <h3 className="font-semibold">{caption}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-muted-foreground">
                {head.map((h) => (
                  <th key={h} className="p-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, i) => (
                <tr key={i} className="border-b align-top">
                  {cells.map((cell, j) => (
                    <td key={j} className="p-2">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Sales({ report }: { report: Report }) {
  const text = useText();
  const s = report.sales;
  const reasons: Record<string, string> = {
    customer_request: text("customer request", "طلب العميل"),
    delivery_failed: text("delivery failed", "فشل التوصيل"),
    out_of_stock: text("out of stock", "نفاد المخزون"),
    other: text("other", "أخرى"),
  };
  const reasonText = Object.entries(s.cancel_reasons)
    .map(([r, n]) => `${reasons[r] ?? r}: ${n}`)
    .join(", ");
  return (
    <Section title={text("Sales", "المبيعات")}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={text("Orders", "الطلبات")}
          value={s.orders}
          current={s.orders}
          previous={s.orders_prev}
        />
        <Kpi
          label={text("Order value", "قيمة الطلبات")}
          value={<Money value={s.value} />}
          current={s.value}
          previous={s.value_prev}
        />
        <Kpi
          label={text("Cash collected", "النقد المحصّل")}
          value={<Money value={s.collected} />}
          current={s.collected}
          previous={s.collected_prev}
        />
        <Kpi
          label={text("Average order", "متوسط الطلب")}
          value={s.average === null ? "—" : <Money value={s.average} />}
          current={s.average ?? 0}
          previous={s.average_prev}
        />
      </dl>
      <SalesChart series={s.series} bucket={s.bucket} />
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        <li>{text(`Items sold: ${s.items}`, `القطع المباعة: ${s.items}`)}</li>
        <li>
          {text(
            `Delivered in this period: ${s.delivered}`,
            `تم تسليمها في هذه الفترة: ${s.delivered}`,
          )}
        </li>
        <li>
          {text(`Cancelled: ${s.cancelled}`, `ملغاة: ${s.cancelled}`)}
          {reasonText && ` (${reasonText})`}
        </li>
        <li>
          {text(
            `Orders with a failed delivery attempt: ${s.failed_deliveries}`,
            `طلبات بها محاولة توصيل فاشلة: ${s.failed_deliveries}`,
          )}
        </li>
        <li className="font-semibold">
          {text(
            `To do now: ${s.open_now.placed} to ship, ${s.open_now.shipped} out for delivery`,
            `للمتابعة الآن: ${s.open_now.placed} للشحن، ${s.open_now.shipped} قيد التوصيل`,
          )}
        </li>
      </ul>
      <Table
        caption={text("Sales by city", "المبيعات حسب المدينة")}
        head={[
          text("City", "المدينة"),
          text("Orders", "الطلبات"),
          text("Value", "القيمة"),
        ]}
        rows={s.cities.map((c) => [
          c.city,
          c.orders,
          <Money key="v" value={c.value} />,
        ])}
        empty={text(
          "No orders in this period.",
          "لا توجد طلبات في هذه الفترة.",
        )}
      />
    </Section>
  );
}

/** Order value per day (or month): one series, so no legend; hover or focus shows the numbers. */
export function SalesChart({
  series,
  bucket,
}: {
  series: SeriesPoint[];
  bucket: "day" | "month";
}) {
  const text = useText();
  const { lang } = useStore();
  const [active, setActive] = useState<number | null>(null);
  const width = 640;
  const height = 180;
  const max = Math.max(...series.map((p) => p.value), 0);
  const slot = series.length ? width / series.length : width;
  const gap = Math.min(2, slot / 4);
  // Thin bars even when there are only a few points.
  const barWidth = Math.max(Math.min(slot - gap, 40), 1);
  const label = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(
      lang === "ar" ? "ar-LY" : "en-GB",
      bucket === "month"
        ? { month: "short", year: "numeric" }
        : { day: "numeric", month: "short" },
    );
  const point = active === null ? null : series[active];
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-semibold">
        {bucket === "month"
          ? text("Order value per month (LYD)", "قيمة الطلبات شهرياً (د.ل)")
          : text("Order value per day (LYD)", "قيمة الطلبات يومياً (د.ل)")}
      </figcaption>
      <p className="min-h-5 text-sm" aria-live="polite">
        {point
          ? `${label(point.day)}: ${point.value.toFixed(3)} LYD · ${text(`${point.orders} orders`, `${point.orders} طلبات`)}`
          : max === 0
            ? text("No sales in this period.", "لا توجد مبيعات في هذه الفترة.")
            : text(
                "Point at a bar to see its numbers.",
                "مرر فوق عمود لرؤية أرقامه.",
              )}
      </p>
      <svg
        viewBox={`0 0 ${width} ${height + 2}`}
        className="h-48 w-full"
        role="img"
        aria-label={text("Order value chart", "مخطط قيمة الطلبات")}
        onMouseLeave={() => setActive(null)}
      >
        <line
          x1={0}
          x2={width}
          y1={height}
          y2={height}
          className="stroke-border"
          strokeWidth={1}
        />
        {series.map((p, i) => {
          const h = max ? (p.value / max) * (height - 8) : 0;
          return (
            <g key={p.day}>
              {/* Full-height hit target, larger than the bar. */}
              <rect
                x={i * slot}
                y={0}
                width={slot}
                height={height}
                fill="transparent"
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                tabIndex={-1}
              />
              {h > 0 && (
                <path
                  className={active === i ? "fill-foreground" : "fill-primary"}
                  d={bar(i * slot + (slot - barWidth) / 2, height, barWidth, h)}
                  pointerEvents="none"
                />
              )}
            </g>
          );
        })}
      </svg>
      <details className="text-sm">
        <summary className="cursor-pointer">
          {text("Show as table", "عرض كجدول")}
        </summary>
        <table className="mt-2 w-full">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="p-1 text-start">{text("Date", "التاريخ")}</th>
              <th className="p-1 text-start">{text("Orders", "الطلبات")}</th>
              <th className="p-1 text-start">{text("Value", "القيمة")}</th>
              <th className="p-1 text-start">{text("Collected", "المحصّل")}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.day} className="border-b">
                <td className="p-1">{label(p.day)}</td>
                <td className="p-1">{p.orders}</td>
                <td className="p-1">{p.value.toFixed(3)}</td>
                <td className="p-1">{p.collected.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** A bar anchored to the baseline with 4px rounded top corners. */
function bar(x: number, base: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  const top = base - h;
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

function Products({ report }: { report: Report }) {
  const text = useText();
  const { lang } = useStore();
  const p = report.products;
  const name = (x: { name_en: string; name_ar: string }) =>
    lang === "ar" ? x.name_ar || x.name_en : x.name_en;
  const productRows = (list: typeof p.top_quantity) =>
    list.map((x) => [
      <span key="n">
        {name(x)}
        <span className="block text-xs text-muted-foreground">{x.skus}</span>
      </span>,
      x.quantity,
      <Money key="v" value={x.value} />,
    ]);
  const head = [
    text("Product", "المنتج"),
    text("Quantity", "الكمية"),
    text("Value", "القيمة"),
  ];
  return (
    <Section title={text("Products & stock", "المنتجات والمخزون")}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={text("Products sold", "منتجات مباعة")}
          value={`${p.products_sold} / ${p.active_products}`}
        />
        <Kpi
          label={text("Never sold in this period", "لم تُبع في هذه الفترة")}
          value={p.not_sold_count}
        />
        <Kpi label={text("Low stock", "مخزون منخفض")} value={p.low_stock} />
        <Kpi
          label={text("Out of stock", "نفد المخزون")}
          value={p.out_of_stock}
        />
      </dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <Table
          caption={text("Best sellers by quantity", "الأكثر مبيعاً بالكمية")}
          head={head}
          rows={productRows(p.top_quantity)}
          empty={text("Nothing sold yet.", "لم يُبع شيء بعد.")}
        />
        <Table
          caption={text("Best sellers by value", "الأكثر مبيعاً بالقيمة")}
          head={head}
          rows={productRows(p.top_value)}
          empty={text("Nothing sold yet.", "لم يُبع شيء بعد.")}
        />
      </div>
      <Table
        caption={text(
          "Stock alerts (now) — restock these",
          "تنبيهات المخزون (الآن) — يجب إعادة التزويد",
        )}
        head={[
          text("Reference", "المرجع"),
          text("Product", "المنتج"),
          text("Available", "المتاح"),
          text("Alert level", "حد التنبيه"),
          text("Status", "الحالة"),
        ]}
        rows={p.stock_alerts.map((x) => [
          x.sku,
          name(x),
          x.available,
          x.threshold ?? "—",
          x.status === "out_of_stock"
            ? text("⛔ Out of stock", "⛔ نفد")
            : text("⚠ Low", "⚠ منخفض"),
        ])}
        empty={text("No stock alerts.", "لا توجد تنبيهات مخزون.")}
      />
      {p.not_sold.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">
            {text(
              `Products with no sale in this period (${p.not_sold_count})`,
              `منتجات بدون مبيعات في هذه الفترة (${p.not_sold_count})`,
            )}
          </summary>
          <ul className="mt-2 list-disc ps-5">
            {p.not_sold.map((x) => (
              <li key={x.slug}>
                <a className="underline" href={`/product/${x.slug}`}>
                  {name(x)}
                </a>
              </li>
            ))}
          </ul>
          {p.not_sold_count > p.not_sold.length && (
            <p className="mt-1 text-muted-foreground">
              {text(
                `…and ${p.not_sold_count - p.not_sold.length} more.`,
                `…و${p.not_sold_count - p.not_sold.length} أخرى.`,
              )}
            </p>
          )}
        </details>
      )}
    </Section>
  );
}

function Customers({ report }: { report: Report }) {
  const text = useText();
  const c = report.customers;
  const q = c.quotes;
  const rate = winRate(q);
  const newContacts =
    (c.new_contacts["account"] ?? 0) +
    (c.new_contacts["order"] ?? 0) +
    (c.new_contacts["quote"] ?? 0) +
    (c.new_contacts["prelaunch"] ?? 0);
  const avg = (v: number | null) => (v === null ? "—" : `${v}/5`);
  return (
    <Section title={text("Customers & quotes", "العملاء وعروض الأسعار")}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={text("Buyers", "المشترون")} value={c.buyers} />
        <Kpi
          label={text("New / returning buyers", "مشترون جدد / عائدون")}
          value={`${c.new_buyers} / ${c.returning_buyers}`}
        />
        <Kpi
          label={text("New contacts", "جهات اتصال جديدة")}
          value={newContacts}
        />
        <Kpi
          label={text("Quote requests", "طلبات عروض الأسعار")}
          value={q.received}
        />
      </dl>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        <li>
          {text(
            `Quotes won ${q.won}, lost ${q.lost}, no response ${q.no_response}, spam ${q.spam}, still open ${q.open}`,
            `عروض رابحة ${q.won}، خاسرة ${q.lost}، بلا رد ${q.no_response}، مزعجة ${q.spam}، ما زالت مفتوحة ${q.open}`,
          )}
        </li>
        <li>
          {text(
            `Win rate: ${rate === null ? "—" : `${rate}%`}`,
            `نسبة الفوز: ${rate === null ? "—" : `${rate}%`}`,
          )}
        </li>
        <li>
          {text(
            `Average time to review a quote: ${q.avg_hours_to_review === null ? "—" : `${q.avg_hours_to_review} h`}`,
            `متوسط وقت مراجعة الطلب: ${q.avg_hours_to_review === null ? "—" : `${q.avg_hours_to_review} ساعة`}`,
          )}
        </li>
        <li className="font-semibold">
          {text(
            `Waiting now: ${q.waiting_now} new quote requests, ${c.reviews.waiting_now} reviews to approve`,
            `بانتظارك الآن: ${q.waiting_now} طلبات عروض جديدة، ${c.reviews.waiting_now} تقييمات للموافقة`,
          )}
        </li>
        <li>
          {text(
            `Satisfaction survey: ${avg(c.survey.average)} (${c.survey.answers} answers)`,
            `استبيان الرضا: ${avg(c.survey.average)} (${c.survey.answers} إجابات)`,
          )}
        </li>
        <li>
          {text(
            `Reviews: ${avg(c.reviews.average)} (${c.reviews.received} received)`,
            `التقييمات: ${avg(c.reviews.average)} (${c.reviews.received} مستلمة)`,
          )}
        </li>
      </ul>
      <Table
        caption={text("Top customers", "أفضل العملاء")}
        head={[
          text("Customer", "العميل"),
          text("Orders", "الطلبات"),
          text("Value", "القيمة"),
        ]}
        rows={c.top_customers.map((x) => [
          <span key="c">
            {x.name || x.email}
            <span className="block text-xs text-muted-foreground">
              {[x.company, x.email].filter(Boolean).join(" · ")}
            </span>
          </span>,
          x.orders,
          <Money key="v" value={x.value} />,
        ])}
        empty={text(
          "No orders in this period.",
          "لا توجد طلبات في هذه الفترة.",
        )}
      />
    </Section>
  );
}

function Searches({ report }: { report: Report }) {
  const text = useText();
  const s = report.searches;
  return (
    <Section title={text("Website searches", "عمليات البحث في الموقع")}>
      <dl className="grid grid-cols-3 gap-3">
        <Kpi label={text("Searches", "عمليات البحث")} value={s.total} />
        <Kpi
          label={text("Different terms", "عبارات مختلفة")}
          value={s.unique_terms}
        />
        <Kpi
          label={text("Found nothing", "لم تجد نتائج")}
          value={s.no_results}
        />
      </dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <Table
          caption={text(
            "Searches that found nothing — products customers want",
            "عمليات بحث بلا نتائج — منتجات يطلبها العملاء",
          )}
          head={[text("Search", "البحث"), text("Times", "المرات")]}
          rows={s.top_no_results.map((x) => [x.query, x.searches])}
          empty={text("None — good!", "لا يوجد — ممتاز!")}
        />
        <Table
          caption={text("Most searched", "الأكثر بحثاً")}
          head={[
            text("Search", "البحث"),
            text("Times", "المرات"),
            text("Results", "النتائج"),
          ]}
          rows={s.top.map((x) => [x.query, x.searches, x.last_results])}
          empty={text("No searches yet.", "لا توجد عمليات بحث بعد.")}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {text(
          "Searches are recorded anonymously (search text and number of results only) and kept about 13 months.",
          "تُسجَّل عمليات البحث دون هوية (نص البحث وعدد النتائج فقط) وتُحفظ نحو 13 شهراً.",
        )}
      </p>
    </Section>
  );
}

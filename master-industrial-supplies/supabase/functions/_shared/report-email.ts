// Monthly report email for the owner (dispatch-report-emails). Runtime-neutral (Vitest runs it).
// Renders the same document as /admin -> Reports (app_private.build_report) for the month just
// ended. All values are escaped; customer emails are not included (names/companies only).

import {
  brand,
  emailButton,
  emailLayout,
  note,
  sectionHeading,
} from "./email-layout.ts";
import {
  defaultSiteUrl,
  esc,
  type EmailSender,
  type SendResult,
} from "./order-email.ts";

export type ReportEmailPayload = {
  email_id: string;
  period_start: string;
  period_end: string;
  manual: boolean;
  recipients: string[];
  attempt: number;
  report: Record<string, unknown>;
};

export type ReportClaimResult =
  | { state: "claimed"; email: ReportEmailPayload }
  | { state: "already_sent" | "in_progress" | "gave_up" | "not_found" };

export type ReportEmailStatus =
  | "sent"
  | "failed"
  | "not_configured"
  | "already_sent"
  | "in_progress"
  | "gave_up"
  | "not_found";

export type ReportEmailDeps = {
  claim: (id: string) => Promise<ReportClaimResult>;
  complete: (id: string, result: SendResult) => Promise<void>;
  sender: EmailSender | null;
  from: string | undefined;
  replyTo?: string | undefined;
  siteUrl?: string | undefined;
};

const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const arr = (v: unknown) =>
  Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const lyd = (v: unknown) => `${num(v).toFixed(3)} LYD`;

/** "▲ +20% vs previous month", "▼ -5% …", or "" when there is nothing to compare. */
export function trend(current: unknown, previous: unknown) {
  const c = num(current);
  const p = previous === null || previous === undefined ? 0 : num(previous);
  if (!p) return "";
  const pct = Math.round(((c - p) / p) * 1000) / 10;
  return `${pct > 0 ? "▲ +" : pct < 0 ? "▼ " : ""}${pct}% vs previous month`;
}

export function monthName(periodStart: string) {
  const d = new Date(`${periodStart}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? periodStart
    : d.toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}

const reasonLabels: Record<string, string> = {
  customer_request: "customer request",
  delivery_failed: "delivery failed",
  out_of_stock: "out of stock",
  other: "other",
};

export function renderReportEmail(
  email: ReportEmailPayload,
  options: { siteUrl?: string } = {},
) {
  const base = (options.siteUrl || defaultSiteUrl).replace(/\/+$/, "");
  const r = email.report;
  const s = obj(r["sales"]);
  const p = obj(r["products"]);
  const c = obj(r["customers"]);
  const q = obj(c["quotes"]);
  const se = obj(r["searches"]);
  const month = monthName(email.period_start);
  const reasons = Object.entries(obj(s["cancel_reasons"]))
    .map(([k, n]) => `${reasonLabels[k] ?? k}: ${num(n)}`)
    .join(", ");
  const decided = num(q["won"]) + num(q["lost"]);
  const winRate = decided
    ? `${Math.round((num(q["won"]) / decided) * 100)}%`
    : "—";
  const open = obj(s["open_now"]);

  // Each section: a title and [label, value, note] rows, or a list of lines.
  type Row = [string, string, string?];
  const sections: Array<{ title: string; rows?: Row[]; lines?: string[] }> = [
    {
      title: "Sales",
      rows: [
        [
          "Orders",
          String(num(s["orders"])),
          trend(s["orders"], s["orders_prev"]),
        ],
        ["Order value", lyd(s["value"]), trend(s["value"], s["value_prev"])],
        [
          "Cash collected",
          lyd(s["collected"]),
          trend(s["collected"], s["collected_prev"]),
        ],
        [
          "Average order",
          s["average"] === null || s["average"] === undefined
            ? "—"
            : lyd(s["average"]),
          trend(s["average"], s["average_prev"]),
        ],
        ["Items sold", String(num(s["items"]))],
        ["Delivered", String(num(s["delivered"]))],
        ["Cancelled", String(num(s["cancelled"])), reasons],
        ["Orders with a failed delivery", String(num(s["failed_deliveries"]))],
        [
          "To do now",
          `${num(open["placed"])} to ship, ${num(open["shipped"])} out for delivery`,
        ],
      ],
    },
    {
      title: "Best sellers (by value)",
      lines: arr(p["top_value"])
        .slice(0, 5)
        .map(
          (x) =>
            `${String(x["name_en"] ?? "")} — ${num(x["quantity"])} sold, ${lyd(x["value"])}`,
        ),
    },
    {
      title: "Stock",
      lines: [
        `${num(p["low_stock"])} low, ${num(p["out_of_stock"])} out of stock (now)`,
        ...arr(p["stock_alerts"])
          .slice(0, 10)
          .map(
            (x) =>
              `${String(x["sku"] ?? "")} ${String(x["name_en"] ?? "")}: ${num(x["available"])} available${x["status"] === "out_of_stock" ? " (OUT)" : ""}`,
          ),
      ],
    },
    {
      title: "Customers & quotes",
      rows: [
        [
          "Buyers",
          `${num(c["buyers"])} (${num(c["new_buyers"])} new, ${num(c["returning_buyers"])} returning)`,
        ],
        [
          "Quote requests",
          String(num(q["received"])),
          `won ${num(q["won"])}, lost ${num(q["lost"])}, win rate ${winRate}`,
        ],
        [
          "Waiting now",
          `${num(q["waiting_now"])} new quote requests, ${num(obj(c["reviews"])["waiting_now"])} reviews to approve`,
        ],
        [
          "Satisfaction survey",
          obj(c["survey"])["average"] == null
            ? "—"
            : `${num(obj(c["survey"])["average"])}/5`,
          `${num(obj(c["survey"])["answers"])} answers`,
        ],
      ],
      lines: arr(c["top_customers"])
        .slice(0, 5)
        .map(
          (x) =>
            `Top: ${[x["name"], x["company"]].filter((v) => typeof v === "string" && v).join(", ") || "Customer"} — ${num(x["orders"])} orders, ${lyd(x["value"])}`,
        ),
    },
    {
      title: "Website searches",
      lines: [
        `${num(se["total"])} searches, ${num(se["no_results"])} found nothing`,
        ...arr(se["top_no_results"])
          .slice(0, 5)
          .map(
            (x) =>
              `Not found: "${String(x["query"] ?? "")}" (${num(x["searches"])}×)`,
          ),
      ],
    },
  ];

  const subject = `MIS monthly report — ${month}${email.manual ? " (sent on request)" : ""}`;
  const admin = `${base}/admin`;
  const text = [
    `Master Industrial Supplies — report for ${month} (${email.period_start} to ${email.period_end}, Libya time)`,
    "Cancelled orders are not counted in sales.",
    "",
    ...sections.flatMap((sec) => [
      sec.title.toUpperCase(),
      ...(sec.rows ?? []).map(
        ([l, v, n]) => `- ${l}: ${v}${n ? ` (${n})` : ""}`,
      ),
      ...(sec.lines?.length
        ? sec.lines.map((l) => `- ${l}`)
        : sec.rows
          ? []
          : ["- none"]),
      "",
    ]),
    `Full reports: ${admin} (Reports tab)`,
    "",
    "You receive this because your address is set in /admin → Reports. You can change or stop it there.",
  ].join("\n");

  const td = `padding:10px 8px;border-bottom:1px solid ${brand.line};vertical-align:top`;
  const salesRows = sections[0]!.rows ?? [];
  const tile = ([label, value, change]: Row) =>
    `<td width="50%" style="padding:6px;vertical-align:top"><div style="background:${brand.panel};padding:14px 16px;border-top:3px solid ${brand.red}"><div style="font-size:12px;color:${brand.muted}">${esc(label)}</div><div style="font-size:22px;font-weight:bold;color:${brand.ink};margin-top:4px">${esc(value)}</div><div style="font-size:12px;color:${brand.muted};margin-top:4px">${esc(change || " ")}</div></div></td>`;
  const tiles = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr>${tile(salesRows[0]!)}${tile(salesRows[1]!)}</tr><tr>${tile(salesRows[2]!)}${tile(salesRows[3]!)}</tr></table>`;
  const rowsTable = (rows: Row[]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:0 0 8px">${rows
      .map(
        ([l, v, n]) =>
          `<tr><td style="${td};color:${brand.muted}">${esc(l)}</td><td style="${td};font-weight:bold;color:${brand.ink}">${esc(v)}${n ? `<br><span style="font-weight:normal;font-size:12px;color:${brand.muted}">${esc(n)}</span>` : ""}</td></tr>`,
      )
      .join("")}</table>`;
  const list = (lines: string[]) =>
    `<ul style="margin:0 0 8px;padding-left:20px;font-size:14px">${lines.map((l) => `<li style="margin:0 0 6px">${esc(l)}</li>`).join("")}</ul>`;
  const bodyHtml = [
    note(
      `${email.period_start} to ${email.period_end} (Libya time). Cancelled orders are not counted in sales.`,
    ),
    tiles,
    rowsTable(salesRows.slice(4)),
    ...sections
      .slice(1)
      .map(
        (sec) =>
          sectionHeading(sec.title) +
          (sec.rows ? rowsTable(sec.rows) : "") +
          (sec.lines?.length ? list(sec.lines) : sec.rows ? "" : note("None.")),
      ),
    `<div style="height:8px"></div>`,
    emailButton(admin, "Open the full reports"),
  ].join("\n");
  const html = emailLayout({
    locale: "en",
    preheader: `${month}: ${salesRows[0]![1]} orders, ${salesRows[1]![1]} order value.`,
    eyebrow: "Monthly report",
    title: month,
    siteUrl: base,
    bodyHtml,
    footerExtraHtml: esc(
      "You receive this because your address is set in /admin → Reports. You can change or stop it there.",
    ),
  });
  return { subject, html, text };
}

/** Claims, renders, sends and records one report email. Safe to call again. */
export async function sendReportEmail(
  id: string,
  deps: ReportEmailDeps,
): Promise<{ status: ReportEmailStatus }> {
  if (!deps.sender || !deps.from) return { status: "not_configured" };
  const claim = await deps.claim(id);
  if (claim.state !== "claimed") return { status: claim.state };
  const content = renderReportEmail(
    claim.email,
    deps.siteUrl ? { siteUrl: deps.siteUrl } : {},
  );
  let result: SendResult;
  try {
    result = await deps.sender({
      from: deps.from,
      to: claim.email.recipients,
      ...(deps.replyTo ? { replyTo: deps.replyTo } : {}),
      subject: content.subject,
      html: content.html,
      text: content.text,
      idempotencyKey: `report-monthly/${claim.email.email_id}`,
    });
  } catch (error) {
    result = {
      ok: false,
      error: `sender error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  try {
    await deps.complete(id, result);
  } catch {
    // Reclaimable after 5 minutes; the Idempotency-Key prevents a duplicate.
  }
  return { status: result.ok ? "sent" : "failed" };
}

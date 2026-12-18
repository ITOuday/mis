import type { SupabaseClient } from "@supabase/supabase-js";

// Admin reports (public.admin_reports, admins only) and the anonymous storefront search log
// (public.log_search: search text, result count and language only).

export type SeriesPoint = {
  day: string;
  orders: number;
  value: number;
  collected: number;
};

export type Report = {
  period: {
    from: string;
    to: string;
    days: number;
    previous_from: string;
    previous_to: string;
  };
  sales: {
    orders: number;
    orders_prev: number;
    value: number;
    value_prev: number;
    collected: number;
    collected_prev: number;
    average: number | null;
    average_prev: number | null;
    items: number;
    delivered: number;
    cancelled: number;
    cancel_reasons: Record<string, number>;
    failed_deliveries: number;
    open_now: { placed: number; shipped: number };
    bucket: "day" | "month";
    series: SeriesPoint[];
    cities: Array<{ city: string; orders: number; value: number }>;
  };
  products: {
    top_quantity: ProductLine[];
    top_value: ProductLine[];
    products_sold: number;
    active_products: number;
    not_sold_count: number;
    not_sold: Array<{ name_en: string; name_ar: string; slug: string }>;
    out_of_stock: number;
    low_stock: number;
    stock_alerts: Array<{
      sku: string;
      name_en: string;
      name_ar: string;
      available: number;
      threshold: number | null;
      status: "low_stock" | "out_of_stock";
    }>;
  };
  customers: {
    buyers: number;
    new_buyers: number;
    returning_buyers: number;
    new_contacts: Record<string, number>;
    top_customers: Array<{
      name: string;
      company: string;
      email: string;
      orders: number;
      value: number;
    }>;
    quotes: {
      received: number;
      open: number;
      won: number;
      lost: number;
      no_response: number;
      spam: number;
      avg_hours_to_review: number | null;
      waiting_now: number;
    };
    survey: { answers: number; average: number | null };
    reviews: { received: number; average: number | null; waiting_now: number };
  };
  searches: {
    total: number;
    unique_terms: number;
    no_results: number;
    top: Array<{ query: string; searches: number; last_results: number }>;
    top_no_results: Array<{
      query: string;
      searches: number;
      last_searched: string;
    }>;
  };
};

export type ProductLine = {
  product_id: string;
  name_en: string;
  name_ar: string;
  skus: string;
  quantity: number;
  value: number;
};

export type ReportsApi = { get: (from: string, to: string) => Promise<Report> };

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const optNum = (v: unknown) => (v === null || v === undefined ? null : num(v));
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const arr = (v: unknown) =>
  Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
const counts = (v: unknown) =>
  Object.fromEntries(Object.entries(obj(v)).map(([k, n]) => [k, num(n)]));

/** Turns the database JSON into typed numbers (numeric values may arrive as strings). */
export function parseReport(data: unknown): Report {
  const root = obj(data);
  const period = obj(root["period"]);
  const s = obj(root["sales"]);
  const p = obj(root["products"]);
  const c = obj(root["customers"]);
  const q = obj(c["quotes"]);
  const sv = obj(c["survey"]);
  const rv = obj(c["reviews"]);
  const se = obj(root["searches"]);
  const line = (x: Record<string, unknown>): ProductLine => ({
    product_id: str(x["product_id"]),
    name_en: str(x["name_en"]),
    name_ar: str(x["name_ar"]),
    skus: str(x["skus"]),
    quantity: num(x["quantity"]),
    value: num(x["value"]),
  });
  return {
    period: {
      from: str(period["from"]),
      to: str(period["to"]),
      days: num(period["days"]),
      previous_from: str(period["previous_from"]),
      previous_to: str(period["previous_to"]),
    },
    sales: {
      orders: num(s["orders"]),
      orders_prev: num(s["orders_prev"]),
      value: num(s["value"]),
      value_prev: num(s["value_prev"]),
      collected: num(s["collected"]),
      collected_prev: num(s["collected_prev"]),
      average: optNum(s["average"]),
      average_prev: optNum(s["average_prev"]),
      items: num(s["items"]),
      delivered: num(s["delivered"]),
      cancelled: num(s["cancelled"]),
      cancel_reasons: counts(s["cancel_reasons"]),
      failed_deliveries: num(s["failed_deliveries"]),
      open_now: {
        placed: num(obj(s["open_now"])["placed"]),
        shipped: num(obj(s["open_now"])["shipped"]),
      },
      bucket: s["bucket"] === "month" ? "month" : "day",
      series: arr(s["series"]).map((x) => ({
        day: str(x["day"]),
        orders: num(x["orders"]),
        value: num(x["value"]),
        collected: num(x["collected"]),
      })),
      cities: arr(s["cities"]).map((x) => ({
        city: str(x["city"]),
        orders: num(x["orders"]),
        value: num(x["value"]),
      })),
    },
    products: {
      top_quantity: arr(p["top_quantity"]).map(line),
      top_value: arr(p["top_value"]).map(line),
      products_sold: num(p["products_sold"]),
      active_products: num(p["active_products"]),
      not_sold_count: num(p["not_sold_count"]),
      not_sold: arr(p["not_sold"]).map((x) => ({
        name_en: str(x["name_en"]),
        name_ar: str(x["name_ar"]),
        slug: str(x["slug"]),
      })),
      out_of_stock: num(p["out_of_stock"]),
      low_stock: num(p["low_stock"]),
      stock_alerts: arr(p["stock_alerts"]).map((x) => ({
        sku: str(x["sku"]),
        name_en: str(x["name_en"]),
        name_ar: str(x["name_ar"]),
        available: num(x["available"]),
        threshold: optNum(x["threshold"]),
        status: x["status"] === "low_stock" ? "low_stock" : "out_of_stock",
      })),
    },
    customers: {
      buyers: num(c["buyers"]),
      new_buyers: num(c["new_buyers"]),
      returning_buyers: num(c["returning_buyers"]),
      new_contacts: counts(c["new_contacts"]),
      top_customers: arr(c["top_customers"]).map((x) => ({
        name: str(x["name"]),
        company: str(x["company"]),
        email: str(x["email"]),
        orders: num(x["orders"]),
        value: num(x["value"]),
      })),
      quotes: {
        received: num(q["received"]),
        open: num(q["open"]),
        won: num(q["won"]),
        lost: num(q["lost"]),
        no_response: num(q["no_response"]),
        spam: num(q["spam"]),
        avg_hours_to_review: optNum(q["avg_hours_to_review"]),
        waiting_now: num(q["waiting_now"]),
      },
      survey: { answers: num(sv["answers"]), average: optNum(sv["average"]) },
      reviews: {
        received: num(rv["received"]),
        average: optNum(rv["average"]),
        waiting_now: num(rv["waiting_now"]),
      },
    },
    searches: {
      total: num(se["total"]),
      unique_terms: num(se["unique_terms"]),
      no_results: num(se["no_results"]),
      top: arr(se["top"]).map((x) => ({
        query: str(x["query"]),
        searches: num(x["searches"]),
        last_results: num(x["last_results"]),
      })),
      top_no_results: arr(se["top_no_results"]).map((x) => ({
        query: str(x["query"]),
        searches: num(x["searches"]),
        last_searched: str(x["last_searched"]),
      })),
    },
  };
}

/** Percentage change, or null when there is nothing to compare with. */
export function change(current: number, previous: number | null) {
  if (previous === null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Win rate of decided quotes (won / (won + lost)), or null before any decision. */
export function winRate(quotes: { won: number; lost: number }) {
  const decided = quotes.won + quotes.lost;
  return decided ? Math.round((quotes.won / decided) * 100) : null;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type PeriodPreset = "7d" | "30d" | "90d" | "year" | "last_year";

/** The dates (inclusive, YYYY-MM-DD) of a preset, counted from `today`. */
export function presetRange(preset: PeriodPreset, today = new Date()) {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const back = (n: number) => {
    const d = new Date(day);
    d.setDate(d.getDate() - (n - 1));
    return iso(d);
  };
  switch (preset) {
    case "7d":
      return { from: back(7), to: iso(day) };
    case "30d":
      return { from: back(30), to: iso(day) };
    case "90d":
      return { from: back(90), to: iso(day) };
    case "year":
      return { from: `${day.getFullYear()}-01-01`, to: iso(day) };
    case "last_year":
      return {
        from: `${day.getFullYear() - 1}-01-01`,
        to: `${day.getFullYear() - 1}-12-31`,
      };
  }
}

export function supabaseReportsApi(client: SupabaseClient): ReportsApi {
  return {
    async get(from, to) {
      const { data, error } = await client.rpc("admin_reports", {
        p_from: from,
        p_to: to,
      });
      if (error) throw new Error(error.message);
      return parseReport(data);
    },
  };
}

/** Records a storefront search. Never throws: statistics must not disturb shopping. */
export async function logSearch(
  client: SupabaseClient,
  query: string,
  results: number,
  locale: "en" | "ar",
) {
  try {
    await client.rpc("log_search", {
      p_query: query,
      p_results: results,
      p_locale: locale,
    });
  } catch {
    // Ignored on purpose.
  }
}

// ---------------------------------------------------------------- monthly report email

export type ReportEmailRow = {
  id: string;
  period_start: string;
  manual: boolean;
  status: "pending" | "sending" | "sent" | "failed";
  recipients: string[];
  created_at: string;
  sent_at: string | null;
  attempts: number;
  last_error: string | null;
};

export type ReportEmailSettings = {
  enabled: boolean;
  recipients: string[];
  recent: ReportEmailRow[];
};

export type ReportEmailApi = {
  settings: () => Promise<ReportEmailSettings>;
  save: (enabled: boolean, recipients: string[]) => Promise<void>;
  sendNow: () => Promise<void>;
};

const strList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export function parseReportEmailSettings(data: unknown): ReportEmailSettings {
  const root = obj(data);
  return {
    enabled: root["enabled"] === true,
    recipients: strList(root["recipients"]),
    recent: arr(root["recent"]).map((x) => ({
      id: str(x["id"]),
      period_start: str(x["period_start"]),
      manual: x["manual"] === true,
      status: (["pending", "sending", "sent", "failed"].includes(
        str(x["status"]),
      )
        ? x["status"]
        : "pending") as ReportEmailRow["status"],
      recipients: strList(x["recipients"]),
      created_at: str(x["created_at"]),
      sent_at: typeof x["sent_at"] === "string" ? x["sent_at"] : null,
      attempts: num(x["attempts"]),
      last_error: typeof x["last_error"] === "string" ? x["last_error"] : null,
    })),
  };
}

/** "a@x.ly, b@y.ly" or one per line -> trimmed, lower-cased, unique addresses. */
export function parseRecipients(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export function supabaseReportEmailApi(client: SupabaseClient): ReportEmailApi {
  return {
    async settings() {
      const { data, error } = await client.rpc("admin_report_email_settings");
      if (error) throw new Error(error.message);
      return parseReportEmailSettings(data);
    },
    async save(enabled, recipients) {
      const { error } = await client.rpc("admin_set_report_email", {
        p_enabled: enabled,
        p_recipients: recipients,
      });
      if (error) throw new Error(error.message);
    },
    async sendNow() {
      const { error } = await client.rpc("admin_send_report_now");
      if (error) throw new Error(error.message);
    },
  };
}

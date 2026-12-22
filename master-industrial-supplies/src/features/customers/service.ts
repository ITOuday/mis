import type { SupabaseClient } from "@supabase/supabase-js";

// Customer contacts (admin) and marketing preferences. Everything goes through database
// functions that check the caller: admin_* re-check the admin role; my_/set_my_marketing_preference
// act on the signed-in customer; unsubscribe_marketing/resubscribe_marketing take the private token
// from the email link (no sign-in).

export type ContactFilter =
  | "all"
  | "customers"
  | "quote_only"
  | "accounts_only"
  | "winback_ready"
  | "unsubscribed";

export type Contact = {
  id: string;
  email: string;
  has_account: boolean;
  name: string | null;
  phone: string | null;
  company: string | null;
  city: string | null;
  locale: "en" | "ar";
  source: "account" | "order" | "quote" | "prelaunch";
  tags: string[];
  notes: string | null;
  subscribed: boolean;
  unsubscribed_at: string | null;
  unsubscribed_via: string | null;
  first_seen_at: string;
  last_activity_at: string;
  orders_count: number;
  delivered_count: number;
  open_orders: number;
  total_spent_lyd: number;
  first_order_at: string | null;
  last_order_at: string | null;
  quotes_count: number;
  last_quote_at: string | null;
  review_rating: number | null;
  survey_rating: number | null;
  last_winback_at: string | null;
  winback_ready: boolean;
};

export type ContactPage = { total: number; rows: Contact[] };

export type WinbackEmail = {
  id: string;
  contact_id: string;
  email: string;
  name: string | null;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  skip_reason: string | null;
  created_at: string;
  sent_at: string | null;
  attempts: number;
  last_error: string | null;
};

export type WinbackOverview = {
  enabled: boolean;
  after_days: number;
  repeat_months: number;
  daily_cap: number;
  ready_now: number;
  sent_30_days: number;
  sent_total: number;
  waiting: number;
  unsubscribed: number;
  recent: WinbackEmail[];
};

export type CustomersAdminApi = {
  list: (input: {
    search: string;
    filter: ContactFilter;
    limit: number;
    offset: number;
  }) => Promise<ContactPage>;
  update: (id: string, notes: string, tags: string[]) => Promise<void>;
  unsubscribe: (id: string) => Promise<void>;
  overview: () => Promise<WinbackOverview>;
  setEnabled: (enabled: boolean) => Promise<void>;
};

const str = (value: unknown) => (typeof value === "string" ? value : null);
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const optNum = (value: unknown) =>
  value === null || value === undefined || value === "" ? null : num(value);

export function parseContact(raw: Record<string, unknown>): Contact {
  const source = raw["source"];
  return {
    id: str(raw["id"]) ?? "",
    email: str(raw["email"]) ?? "",
    has_account: raw["has_account"] === true,
    name: str(raw["name"]),
    phone: str(raw["phone"]),
    company: str(raw["company"]),
    city: str(raw["city"]),
    locale: raw["locale"] === "ar" ? "ar" : "en",
    source:
      source === "order" || source === "quote" || source === "prelaunch"
        ? source
        : "account",
    tags: Array.isArray(raw["tags"])
      ? (raw["tags"] as unknown[]).filter(
          (t): t is string => typeof t === "string",
        )
      : [],
    notes: str(raw["notes"]),
    subscribed: raw["subscribed"] !== false,
    unsubscribed_at: str(raw["unsubscribed_at"]),
    unsubscribed_via: str(raw["unsubscribed_via"]),
    first_seen_at: str(raw["first_seen_at"]) ?? "",
    last_activity_at: str(raw["last_activity_at"]) ?? "",
    orders_count: num(raw["orders_count"]),
    delivered_count: num(raw["delivered_count"]),
    open_orders: num(raw["open_orders"]),
    total_spent_lyd: num(raw["total_spent_lyd"]),
    first_order_at: str(raw["first_order_at"]),
    last_order_at: str(raw["last_order_at"]),
    quotes_count: num(raw["quotes_count"]),
    last_quote_at: str(raw["last_quote_at"]),
    review_rating: optNum(raw["review_rating"]),
    survey_rating: optNum(raw["survey_rating"]),
    last_winback_at: str(raw["last_winback_at"]),
    winback_ready: raw["winback_ready"] === true,
  };
}

export function parseContactPage(data: unknown): ContactPage {
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    total: num(row["total"]),
    rows: Array.isArray(row["rows"])
      ? (row["rows"] as Array<Record<string, unknown>>).map(parseContact)
      : [],
  };
}

const emailStatuses = new Set([
  "pending",
  "sending",
  "sent",
  "failed",
  "skipped",
]);

export function parseOverview(data: unknown): WinbackOverview {
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    enabled: row["enabled"] === true,
    after_days: num(row["after_days"]),
    repeat_months: num(row["repeat_months"]),
    daily_cap: num(row["daily_cap"]),
    ready_now: num(row["ready_now"]),
    sent_30_days: num(row["sent_30_days"]),
    sent_total: num(row["sent_total"]),
    waiting: num(row["waiting"]),
    unsubscribed: num(row["unsubscribed"]),
    recent: Array.isArray(row["recent"])
      ? (row["recent"] as Array<Record<string, unknown>>).map((r) => ({
          id: str(r["id"]) ?? "",
          contact_id: str(r["contact_id"]) ?? "",
          email: str(r["email"]) ?? "",
          name: str(r["name"]),
          status: (emailStatuses.has(String(r["status"]))
            ? r["status"]
            : "pending") as WinbackEmail["status"],
          skip_reason: str(r["skip_reason"]),
          created_at: str(r["created_at"]) ?? "",
          sent_at: str(r["sent_at"]),
          attempts: num(r["attempts"]),
          last_error: str(r["last_error"]),
        }))
      : [],
  };
}

/** Splits "a, b,  c" into trimmed, lower-case, unique tags (the database normalizes the same way). */
export function parseTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/**
 * One CSV cell. Quotes when needed, and prefixes cells that a spreadsheet would run as a formula
 * (=, +, -, @, tab, carriage return) with an apostrophe.
 */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvColumns: Array<[keyof Contact, string]> = [
  ["email", "email"],
  ["name", "name"],
  ["phone", "phone"],
  ["company", "company"],
  ["city", "city"],
  ["locale", "language"],
  ["source", "source"],
  ["has_account", "has_account"],
  ["subscribed", "news_emails"],
  ["orders_count", "orders"],
  ["delivered_count", "delivered_orders"],
  ["open_orders", "open_orders"],
  ["total_spent_lyd", "total_spent_lyd"],
  ["first_order_at", "first_order"],
  ["last_order_at", "last_order"],
  ["quotes_count", "quote_requests"],
  ["last_quote_at", "last_quote"],
  ["review_rating", "review_rating"],
  ["survey_rating", "survey_rating"],
  ["first_seen_at", "first_seen"],
  ["last_activity_at", "last_activity"],
  ["last_winback_at", "last_winback_email"],
  ["tags", "tags"],
  ["notes", "notes"],
];

export function contactsToCsv(rows: Contact[]): string {
  const lines = [csvColumns.map(([, label]) => label).join(",")];
  for (const row of rows) {
    lines.push(
      csvColumns
        .map(([key]) => {
          const value = row[key];
          if (Array.isArray(value)) return csvCell(value.join("; "));
          if (key === "total_spent_lyd")
            return csvCell(Number(value).toFixed(3));
          return csvCell(value);
        })
        .join(","),
    );
  }
  // BOM so Excel opens Arabic text as UTF-8.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function supabaseCustomersAdminApi(
  client: SupabaseClient,
): CustomersAdminApi {
  return {
    async list({ search, filter, limit, offset }) {
      const { data, error } = await client.rpc("admin_list_contacts", {
        p_search: search.trim() || null,
        p_filter: filter,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(error.message);
      return parseContactPage(data);
    },
    async update(id, notes, tags) {
      const { error } = await client.rpc("admin_update_contact", {
        p_contact_id: id,
        p_notes: notes,
        p_tags: tags,
      });
      if (error) throw new Error(error.message);
    },
    async unsubscribe(id) {
      const { error } = await client.rpc("admin_unsubscribe_contact", {
        p_contact_id: id,
      });
      if (error) throw new Error(error.message);
    },
    async overview() {
      const { data, error } = await client.rpc("admin_winback_overview");
      if (error) throw new Error(error.message);
      return parseOverview(data);
    },
    async setEnabled(enabled) {
      const { error } = await client.rpc("admin_set_winback_enabled", {
        p_enabled: enabled,
      });
      if (error) throw new Error(error.message);
    },
  };
}

// ---------------------------------------------------------------- customer side

export type MarketingApi = {
  get: () => Promise<boolean>;
  set: (subscribed: boolean, source: "account" | "checkout") => Promise<void>;
};

export function supabaseMarketingApi(client: SupabaseClient): MarketingApi {
  return {
    async get() {
      const { data, error } = await client.rpc("my_marketing_preference");
      if (error) throw new Error(error.message);
      return (data as Record<string, unknown> | null)?.["subscribed"] !== false;
    },
    async set(subscribed, source) {
      const { error } = await client.rpc("set_my_marketing_preference", {
        p_subscribed: subscribed,
        p_source: source,
      });
      if (error) throw new Error(error.message);
    },
  };
}

export type UnsubscribeState =
  | {
      state: "unsubscribed" | "already_unsubscribed";
      email: string;
      locale: "en" | "ar";
    }
  | { state: "not_found" };

export type UnsubscribeApi = {
  unsubscribe: (token: string) => Promise<UnsubscribeState>;
  resubscribe: (token: string) => Promise<boolean>;
};

export function supabaseUnsubscribeApi(client: SupabaseClient): UnsubscribeApi {
  return {
    async unsubscribe(token) {
      const { data, error } = await client.rpc("unsubscribe_marketing", {
        p_token: token,
      });
      if (error) throw new Error(error.message);
      const row = (data ?? {}) as Record<string, unknown>;
      const state = row["state"];
      if (state === "unsubscribed" || state === "already_unsubscribed")
        return {
          state,
          email: str(row["email"]) ?? "",
          locale: row["locale"] === "ar" ? "ar" : "en",
        };
      return { state: "not_found" };
    },
    async resubscribe(token) {
      const { data, error } = await client.rpc("resubscribe_marketing", {
        p_token: token,
      });
      if (error) throw new Error(error.message);
      return (
        (data as Record<string, unknown> | null)?.["state"] === "subscribed"
      );
    },
  };
}

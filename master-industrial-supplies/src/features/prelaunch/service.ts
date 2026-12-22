import type { SupabaseClient } from "@supabase/supabase-js";
import { csvCell } from "@/features/customers/service";

// Pre-launch sign-ups. Submitting goes through public.submit_prelaunch_signup() (anyone,
// validated and rate limited in the database); the thank-you email through the public
// prelaunch-email Edge Function, which sends at most one email per sign-up. Reading is admin-only
// (RLS); status, note and delete go through admin functions that re-check the role.

export type SignupStatus = "new" | "contacted" | "spam";

export type SignupInput = {
  customer_type: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  sector: string;
  categories: string[];
  needs: string;
  purchase_frequency: string;
  order_size: string;
  current_channel: string;
  contact_method: string;
  wish: string;
  locale: "en" | "ar";
  consent: boolean;
};

export type SignupSubmitResult =
  | { ok: true; id: string | null; created: boolean; emailQueued: boolean }
  | {
      ok: false;
      error: "invalid_request" | "rate_limited" | "network" | "error";
      field?: string;
    };

export type SignupRow = {
  id: string;
  customer_type: string | null;
  contact_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  city: string;
  sector: string | null;
  categories: string[];
  needs: string;
  purchase_frequency: string | null;
  order_size: string | null;
  current_channel: string | null;
  contact_method: string | null;
  wish: string | null;
  locale: "en" | "ar";
  status: SignupStatus;
  staff_note: string | null;
  email_status: string | null;
  submitted_at: string;
};

export type PrelaunchAdminApi = {
  list: () => Promise<SignupRow[]>;
  update: (id: string, status: SignupStatus, note: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export class PrelaunchError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "PrelaunchError";
  }
}

const fieldPattern =
  /^(customer_type|name|email|phone|company|city|sector|categories|needs|purchase_frequency|order_size|current_channel|contact_method|wish|consent)$/;

export async function submitSignup(
  client: SupabaseClient,
  input: SignupInput,
  idempotencyKey: string,
): Promise<SignupSubmitResult> {
  const optional = (value: string) => value.trim() || null;
  try {
    const { data, error } = await client.rpc("submit_prelaunch_signup", {
      p_signup: {
        customer_type: optional(input.customer_type),
        name: input.name,
        email: optional(input.email),
        phone: optional(input.phone),
        company: optional(input.company),
        city: input.city,
        sector: optional(input.sector),
        categories: input.categories,
        needs: input.needs,
        purchase_frequency: optional(input.purchase_frequency),
        order_size: optional(input.order_size),
        current_channel: optional(input.current_channel),
        contact_method: optional(input.contact_method),
        wish: optional(input.wish),
        locale: input.locale,
        consent: input.consent,
      },
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      if (error.message === "rate_limited")
        return { ok: false, error: "rate_limited" };
      if (error.message === "invalid_request") {
        const detail = (error as { details?: string | null }).details ?? "";
        return {
          ok: false,
          error: "invalid_request",
          ...(fieldPattern.test(detail) ? { field: detail } : {}),
        };
      }
      return {
        ok: false,
        error: /fetch|network/i.test(error.message) ? "network" : "error",
      };
    }
    const result = (data ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      id: typeof result["id"] === "string" ? result["id"] : null,
      created: result["created"] === true,
      emailQueued: result["email_queued"] === true,
    };
  } catch {
    return { ok: false, error: "network" };
  }
}

/** Asks the prelaunch-email function to send the thank-you email. Failures are ignored. */
export async function requestThanksEmail(
  client: SupabaseClient,
  signupId: string,
): Promise<void> {
  try {
    await client.functions.invoke("prelaunch-email", {
      body: { signup_id: signupId },
    });
  } catch {
    // The sign-up is saved either way; the admin list shows the email status.
  }
}

export function supabasePrelaunchAdminApi(
  client: SupabaseClient,
): PrelaunchAdminApi {
  return {
    async list() {
      const { data, error } = await client
        .from("prelaunch_signups")
        .select(
          "id, customer_type, contact_name, email, phone, company, city, sector, categories, needs, purchase_frequency, order_size, current_channel, contact_method, wish, locale, status, staff_note, email_status, submitted_at",
        )
        .order("submitted_at", { ascending: false })
        .limit(5000);
      if (error) throw new PrelaunchError(error.message);
      return (data ?? []) as SignupRow[];
    },
    async update(id, status, note) {
      const { error } = await client.rpc("admin_update_prelaunch_signup", {
        p_signup_id: id,
        p_status: status,
        p_note: note,
      });
      if (error) throw new PrelaunchError(error.message);
    },
    async remove(id) {
      const { error } = await client.rpc("admin_delete_prelaunch_signup", {
        p_signup_id: id,
      });
      if (error) throw new PrelaunchError(error.message);
    },
  };
}

// ---------------------------------------------------------------- summary (admin + reports)

export type Count = { key: string; count: number };

export type SignupSummary = {
  total: number;
  last7days: number;
  withEmail: number;
  byCategory: Count[];
  byCustomerType: Count[];
  bySector: Count[];
  byCity: Count[];
  byFrequency: Count[];
  byOrderSize: Count[];
  byChannel: Count[];
  byContactMethod: Count[];
};

function tally(values: Array<string | null | undefined>): Count[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** Counts per answer. Spam is left out. Cities are grouped case-insensitively. */
export function summarize(
  rows: SignupRow[],
  now: Date = new Date(),
): SignupSummary {
  const real = rows.filter((r) => r.status !== "spam");
  const weekAgo = now.getTime() - 7 * 24 * 3600 * 1000;
  const cityNames = new Map<string, string>();
  for (const r of real) {
    const key = r.city.trim().toLowerCase();
    if (!cityNames.has(key)) cityNames.set(key, r.city.trim());
  }
  return {
    total: real.length,
    last7days: real.filter((r) => Date.parse(r.submitted_at) >= weekAgo).length,
    withEmail: real.filter((r) => r.email).length,
    byCategory: tally(real.flatMap((r) => r.categories)),
    byCustomerType: tally(real.map((r) => r.customer_type)),
    bySector: tally(real.map((r) => r.sector)),
    byCity: tally(real.map((r) => r.city.trim().toLowerCase())).map((c) => ({
      key: cityNames.get(c.key) ?? c.key,
      count: c.count,
    })),
    byFrequency: tally(real.map((r) => r.purchase_frequency)),
    byOrderSize: tally(real.map((r) => r.order_size)),
    byChannel: tally(real.map((r) => r.current_channel)),
    byContactMethod: tally(real.map((r) => r.contact_method)),
  };
}

export const signupCsvColumns: Array<[keyof SignupRow, string]> = [
  ["submitted_at", "signed_up"],
  ["customer_type", "buying_for"],
  ["contact_name", "name"],
  ["email", "email"],
  ["phone", "phone"],
  ["company", "company"],
  ["city", "city"],
  ["sector", "sector"],
  ["categories", "categories"],
  ["needs", "needs"],
  ["purchase_frequency", "purchase_frequency"],
  ["order_size", "order_size"],
  ["current_channel", "buys_today_from"],
  ["contact_method", "contact_by"],
  ["locale", "language"],
  ["wish", "wish"],
  ["status", "status"],
  ["staff_note", "staff_note"],
];

/** CSV with a UTF-8 BOM (Excel opens Arabic correctly); formula cells are neutralized. */
export function signupsToCsv(rows: SignupRow[]): string {
  const lines = [signupCsvColumns.map(([, label]) => label).join(",")];
  for (const row of rows)
    lines.push(
      signupCsvColumns
        .map(([key]) => {
          const value = row[key];
          return csvCell(Array.isArray(value) ? value.join("; ") : value);
        })
        .join(","),
    );
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

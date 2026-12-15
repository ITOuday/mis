import type { SupabaseClient } from "@supabase/supabase-js";

// Quote requests. Submitting goes through public.submit_quote_request() (anyone, validated and
// rate limited in the database). Reading, reviewing and closing are admin-only, enforced by RLS
// and by review_quote_request() / close_quote_request(); this module only calls them.

export type QuoteStatus = "new" | "in_review" | "closed";
export type QuoteOutcome = "won" | "lost" | "no_response" | "spam";
export type QuoteEmailStatus = "pending" | "sending" | "sent" | "failed" | null;

export type QuoteItem = { sku: string; name: string; quantity: number };

export type QuoteInput = {
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  requirements: string;
  timeline: string;
  locale: "en" | "ar";
  items: QuoteItem[];
};

export type QuoteSubmitResult =
  | { ok: true; reference: string }
  | {
      ok: false;
      error: "invalid_request" | "rate_limited" | "network" | "error";
      field?: string;
    };

export type QuoteRow = {
  id: string;
  reference: string;
  contact_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  city: string;
  requirements: string;
  timeline: string | null;
  items: QuoteItem[];
  locale: "en" | "ar";
  status: QuoteStatus;
  outcome: QuoteOutcome | null;
  staff_note: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  closed_at: string | null;
  has_account: boolean;
  email_status: QuoteEmailStatus;
  email_error: string | null;
};

/** Result of the admin "review & notify" action (the review-quote Edge Function). */
export type ReviewResult = {
  status: string;
  changed?: boolean;
  email?: string;
};

export type QuotesApi = {
  list: () => Promise<QuoteRow[]>;
  review: (id: string) => Promise<ReviewResult>;
  close: (id: string, outcome: QuoteOutcome, note: string) => Promise<void>;
  saveNote: (id: string, note: string) => Promise<void>;
};

export class QuoteError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "QuoteError";
  }
}

const fieldPattern =
  /^(name|email|phone|company|city|requirements|timeline|items)$/;

export async function submitQuote(
  client: SupabaseClient,
  input: QuoteInput,
  idempotencyKey: string,
): Promise<QuoteSubmitResult> {
  const optional = (value: string) => value.trim() || null;
  try {
    const { data, error } = await client.rpc("submit_quote_request", {
      p_request: {
        name: input.name,
        email: input.email,
        phone: optional(input.phone),
        company: optional(input.company),
        city: input.city,
        requirements: input.requirements,
        timeline: optional(input.timeline),
        locale: input.locale,
        items: input.items,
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
    const reference = (data as { reference?: unknown } | null)?.reference;
    return typeof reference === "string"
      ? { ok: true, reference }
      : { ok: false, error: "error" };
  } catch {
    return { ok: false, error: "network" };
  }
}

const quoteColumns =
  "id, reference, contact_name, email, phone, company, city, requirements, timeline, items, locale, status, outcome, staff_note, submitted_at, reviewed_at, closed_at, customer_id, email_job:quote_emails(status, last_error)";

function toRow(raw: Record<string, unknown>): QuoteRow {
  const job = (
    Array.isArray(raw["email_job"]) ? raw["email_job"][0] : raw["email_job"]
  ) as { status?: QuoteEmailStatus; last_error?: string | null } | null;
  const str = (key: string) =>
    typeof raw[key] === "string" ? (raw[key] as string) : null;
  return {
    id: str("id") ?? "",
    reference: str("reference") ?? "",
    contact_name: str("contact_name") ?? "",
    email: str("email") ?? "",
    phone: str("phone"),
    company: str("company"),
    city: str("city") ?? "",
    requirements: str("requirements") ?? "",
    timeline: str("timeline"),
    items: Array.isArray(raw["items"]) ? (raw["items"] as QuoteItem[]) : [],
    locale: raw["locale"] === "ar" ? "ar" : "en",
    status: (str("status") ?? "new") as QuoteStatus,
    outcome: str("outcome") as QuoteOutcome | null,
    staff_note: str("staff_note"),
    submitted_at: str("submitted_at") ?? "",
    reviewed_at: str("reviewed_at"),
    closed_at: str("closed_at"),
    has_account: typeof raw["customer_id"] === "string",
    email_status: job?.status ?? null,
    email_error: job?.last_error ?? null,
  };
}

async function invokeReview(
  client: SupabaseClient,
  id: string,
): Promise<ReviewResult> {
  try {
    const { data, error } = await client.functions.invoke("review-quote", {
      body: { quote_id: id },
    });
    if (!error) return (data ?? { status: "error" }) as ReviewResult;
    // Non-2xx responses (e.g. 207: reviewed, email not sent) still carry our JSON status.
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        return (await context.json()) as ReviewResult;
      } catch {
        return { status: "error" };
      }
    }
    return { status: "error" };
  } catch {
    return { status: "error" };
  }
}

export function supabaseQuotesApi(client: SupabaseClient): QuotesApi {
  return {
    async list() {
      const { data, error } = await client
        .from("quote_requests")
        .select(quoteColumns)
        .order("submitted_at", { ascending: false })
        .limit(500);
      if (error) throw new QuoteError(error.message);
      return ((data ?? []) as Array<Record<string, unknown>>).map(toRow);
    },
    review: (id) => invokeReview(client, id),
    async close(id, outcome, note) {
      const { error } = await client.rpc("close_quote_request", {
        p_quote_id: id,
        p_outcome: outcome,
        p_note: note.trim() || null,
      });
      if (error) throw new QuoteError(error.message);
    },
    async saveNote(id, note) {
      const { data, error } = await client
        .from("quote_requests")
        .update({ staff_note: note.trim() || null })
        .eq("id", id)
        .select("id");
      if (error) throw new QuoteError(error.message);
      if (!data?.length) throw new QuoteError("not_authorized");
    },
  };
}

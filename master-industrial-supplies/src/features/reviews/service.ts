import type { SupabaseClient } from "@supabase/supabase-js";

// Store reviews. The public list, the customer's own review and submitting go through the
// database functions list_store_reviews(), my_store_review() and submit_store_review(); only
// delivered customers may submit, and every review waits for an admin (moderate_store_review()).
// Admins read the table directly (RLS: admins only).

export type ReviewStatus = "pending" | "approved" | "hidden";

export type PublicReview = {
  id: string;
  rating: number;
  comment: string;
  display_name: string | null;
  company: string | null;
  city: string | null;
  submitted_at: string;
};

export type ReviewList = {
  count: number;
  average: number | null;
  reviews: PublicReview[];
};

export type ReviewInput = {
  rating: number;
  comment: string;
  display_name: string;
  company: string;
  city: string;
  locale: "en" | "ar";
};

export type MyReview = {
  eligible: boolean;
  review: (Omit<ReviewInput, "locale"> & { status: ReviewStatus }) | null;
  suggested: { name: string; company: string; city: string } | null;
};

export type SubmitResult =
  | { ok: true }
  | {
      ok: false;
      error: "invalid_review" | "not_eligible" | "network" | "error";
      field?: string;
    };

export type AdminReview = PublicReview & {
  status: ReviewStatus;
  locale: "en" | "ar";
  moderated_at: string | null;
};

export type ReviewsApi = {
  list: (limit?: number) => Promise<ReviewList>;
  mine: () => Promise<MyReview>;
  submit: (input: ReviewInput) => Promise<SubmitResult>;
};

export type ReviewsAdminApi = {
  listAll: () => Promise<AdminReview[]>;
  moderate: (id: string, status: ReviewStatus) => Promise<void>;
};

/** The comment limits enforced by submit_store_review(). */
export const COMMENT_MIN = 10;
export const COMMENT_MAX = 1000;

const str = (value: unknown) => (typeof value === "string" ? value : null);
const status = (value: unknown): ReviewStatus =>
  value === "approved" || value === "hidden" ? value : "pending";

function toPublic(raw: Record<string, unknown>): PublicReview {
  return {
    id: str(raw["id"]) ?? "",
    rating: Number(raw["rating"]) || 0,
    comment: str(raw["comment"]) ?? "",
    display_name: str(raw["display_name"]),
    company: str(raw["company"]),
    city: str(raw["city"]),
    submitted_at: str(raw["submitted_at"]) ?? "",
  };
}

export function parseReviewList(data: unknown): ReviewList {
  const row = (data ?? {}) as Record<string, unknown>;
  const average = Number(row["average"]);
  return {
    count: Number(row["count"]) || 0,
    average: row["average"] == null || Number.isNaN(average) ? null : average,
    reviews: Array.isArray(row["reviews"])
      ? (row["reviews"] as Array<Record<string, unknown>>).map(toPublic)
      : [],
  };
}

export function parseMyReview(data: unknown): MyReview {
  const row = (data ?? {}) as Record<string, unknown>;
  const review = row["review"] as Record<string, unknown> | null | undefined;
  const suggested = row["suggested"] as
    Record<string, unknown> | null | undefined;
  return {
    eligible: row["eligible"] === true,
    review: review
      ? {
          rating: Number(review["rating"]) || 0,
          comment: str(review["comment"]) ?? "",
          display_name: str(review["display_name"]) ?? "",
          company: str(review["company"]) ?? "",
          city: str(review["city"]) ?? "",
          status: status(review["status"]),
        }
      : null,
    suggested: suggested
      ? {
          name: str(suggested["name"]) ?? "",
          company: str(suggested["company"]) ?? "",
          city: str(suggested["city"]) ?? "",
        }
      : null,
  };
}

/**
 * The line under a review: the name, company and city the customer chose to show, or
 * "Verified customer" when they chose none.
 */
export function reviewAuthor(
  review: Pick<PublicReview, "display_name" | "company" | "city">,
  fallback: string,
) {
  const parts = [review.display_name, review.company, review.city]
    .map((part) => part?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : fallback;
}

const fieldPattern = /^(rating|comment|display_name|company|city)$/;

export function supabaseReviewsApi(client: SupabaseClient): ReviewsApi {
  return {
    async list(limit = 6) {
      const { data, error } = await client.rpc("list_store_reviews", {
        p_limit: limit,
      });
      if (error) throw new Error(error.message);
      return parseReviewList(data);
    },
    async mine() {
      const { data, error } = await client.rpc("my_store_review");
      if (error) throw new Error(error.message);
      return parseMyReview(data);
    },
    async submit(input) {
      const optional = (value: string) => value.trim() || null;
      try {
        const { error } = await client.rpc("submit_store_review", {
          p_review: {
            rating: input.rating,
            comment: input.comment,
            display_name: optional(input.display_name),
            company: optional(input.company),
            city: optional(input.city),
            locale: input.locale,
          },
        });
        if (!error) return { ok: true };
        if (error.message === "not_eligible")
          return { ok: false, error: "not_eligible" };
        if (error.message === "invalid_review") {
          const detail = (error as { details?: string | null }).details ?? "";
          return {
            ok: false,
            error: "invalid_review",
            ...(fieldPattern.test(detail) ? { field: detail } : {}),
          };
        }
        return {
          ok: false,
          error: /fetch|network/i.test(error.message) ? "network" : "error",
        };
      } catch {
        return { ok: false, error: "network" };
      }
    },
  };
}

export function supabaseReviewsAdminApi(
  client: SupabaseClient,
): ReviewsAdminApi {
  return {
    async listAll() {
      const { data, error } = await client
        .from("store_reviews")
        .select(
          "id, rating, comment, display_name, company, city, locale, status, submitted_at, moderated_at",
        )
        .order("submitted_at", { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<Record<string, unknown>>).map((raw) => ({
        ...toPublic(raw),
        status: status(raw["status"]),
        locale: raw["locale"] === "ar" ? "ar" : "en",
        moderated_at: str(raw["moderated_at"]),
      }));
    },
    async moderate(id, next) {
      const { error } = await client.rpc("moderate_store_review", {
        p_review_id: id,
        p_status: next,
      });
      if (error) throw new Error(error.message);
    },
  };
}

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { button, useText } from "@/features/store/ui";
import { StarRating } from "./ReviewForm";
import type { ReviewStatus, ReviewsAdminApi } from "./service";

/** Admin tab: every review, newest first; approve to publish, hide to take it down. */
export function ReviewsAdmin({ api }: { api: ReviewsAdminApi }) {
  const text = useText();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ReviewStatus | "all">("pending");
  const reviews = useQuery({
    queryKey: ["admin", "reviews"],
    queryFn: () => api.listAll(),
  });
  const moderate = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReviewStatus }) =>
      api.moderate(id, status),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["admin", "reviews"] }),
  });
  const statusLabel: Record<ReviewStatus, string> = {
    pending: text("Waiting for approval", "بانتظار الموافقة"),
    approved: text("Published", "منشور"),
    hidden: text("Hidden", "مخفي"),
  };
  const filters: Array<[ReviewStatus | "all", string]> = [
    ["pending", text("Waiting", "بانتظار الموافقة")],
    ["approved", text("Published", "منشورة")],
    ["hidden", text("Hidden", "مخفية")],
    ["all", text("All", "الكل")],
  ];

  if (reviews.isPending)
    return (
      <p role="status">{text("Loading reviews…", "جارٍ تحميل التقييمات…")}</p>
    );
  if (reviews.isError)
    return (
      <div role="alert" className="space-y-3">
        <p>{text("Couldn't load reviews.", "تعذر تحميل التقييمات.")}</p>
        <button className={button} onClick={() => void reviews.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  const shown = reviews.data.filter(
    (r) => filter === "all" || r.status === filter,
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {text(
          "Only customers with a delivered order can leave a review. A review is shown on the home page only after you publish it. If the customer edits it, it comes back here for approval.",
          "يمكن فقط للعملاء الذين استلموا طلباً ترك تقييم. لا يظهر التقييم في الصفحة الرئيسية إلا بعد نشره. إذا عدّله العميل يعود هنا للموافقة.",
        )}
      </p>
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
            onClick={() => setFilter(id)}
          >
            {label} (
            {id === "all"
              ? reviews.data.length
              : reviews.data.filter((r) => r.status === id).length}
            )
          </button>
        ))}
      </div>
      {moderate.isError && (
        <p role="alert" className="text-sm text-destructive">
          {text(
            "The change was not saved. Please try again.",
            "لم يتم حفظ التغيير. يرجى المحاولة مجدداً.",
          )}
        </p>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {text("No reviews here.", "لا توجد تقييمات هنا.")}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((review) => (
            <li key={review.id} className="space-y-3 border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <StarRating value={review.rating} />
                  <span className="text-sm">{review.rating}/5</span>
                </span>
                <span className="text-xs font-semibold">
                  {statusLabel[review.status]} ·{" "}
                  {new Date(review.submitted_at).toLocaleDateString()}
                </span>
              </div>
              <p
                className="whitespace-pre-line text-sm"
                dir={review.locale === "ar" ? "rtl" : "ltr"}
              >
                {review.comment}
              </p>
              <p className="text-xs text-muted-foreground">
                {text("Shown as:", "يظهر باسم:")}{" "}
                {[review.display_name, review.company, review.city]
                  .filter(Boolean)
                  .join(" · ") || text("Verified customer", "عميل موثّق")}
              </p>
              <div className="flex flex-wrap gap-2">
                {review.status !== "approved" && (
                  <button
                    type="button"
                    className={button}
                    disabled={moderate.isPending}
                    onClick={() =>
                      moderate.mutate({ id: review.id, status: "approved" })
                    }
                  >
                    {text("Publish", "نشر")}
                  </button>
                )}
                {review.status !== "hidden" && (
                  <button
                    type="button"
                    className="border px-5 py-3 text-sm font-semibold disabled:opacity-40"
                    disabled={moderate.isPending}
                    onClick={() =>
                      moderate.mutate({ id: review.id, status: "hidden" })
                    }
                  >
                    {text("Hide", "إخفاء")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

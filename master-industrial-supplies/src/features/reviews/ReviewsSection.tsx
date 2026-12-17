import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquareQuote } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStore } from "@/features/store/state";
import { button, useText } from "@/features/store/ui";
import { ReviewForm, StarRating } from "./ReviewForm";
import { useReviewsApi } from "./useReviewsApi";
import { reviewAuthor, type ReviewsApi } from "./service";

/** Home page block: approved reviews, the average rating and a "Leave a review" button. */
export function ReviewsSection({ api }: { api?: ReviewsApi }) {
  const reviewsApi = useReviewsApi(api);
  const text = useText();
  const { lang } = useStore();
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ["reviews", "public"],
    queryFn: () => reviewsApi!.list(6),
    enabled: !!reviewsApi,
  });
  const data = list.data;
  const formatter = new Intl.NumberFormat(lang === "ar" ? "ar-LY" : "en", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-title"
      className="scroll-mt-40"
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="reviews-title"
            className="flex items-center gap-3 font-display text-2xl font-bold uppercase rtl:normal-case"
          >
            <span className="h-6 w-1.5 -skew-x-12 bg-primary" />
            {text("What our customers say", "آراء عملائنا")}
          </h2>
          {data && data.count > 0 && data.average !== null && (
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <StarRating value={data.average} />
              <span>
                {text(
                  `${formatter.format(data.average)} out of 5 · ${data.count} ${data.count === 1 ? "review" : "reviews"}`,
                  `${formatter.format(data.average)} من 5 · ${data.count} ${data.count === 1 ? "تقييم" : "تقييمات"}`,
                )}
              </span>
            </p>
          )}
        </div>
        <button type="button" className={button} onClick={() => setOpen(true)}>
          <MessageSquareQuote size={16} />
          {text("Leave a review", "اترك تقييماً")}
        </button>
      </div>

      {!reviewsApi ? null : list.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {text("Loading reviews…", "جارٍ تحميل التقييمات…")}
        </p>
      ) : list.isError ? (
        <p role="alert" className="text-sm">
          {text("Couldn't load reviews.", "تعذر تحميل التقييمات.")}{" "}
          <button className="underline" onClick={() => void list.refetch()}>
            {text("Try again", "حاول مجدداً")}
          </button>
        </p>
      ) : list.data.reviews.length === 0 ? (
        <p className="border bg-card p-5 text-sm text-muted-foreground">
          {text(
            "No reviews yet. Received an order from us? Be the first to share your experience.",
            "لا توجد تقييمات بعد. هل استلمت طلباً منا؟ كن أول من يشارك تجربته.",
          )}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.reviews.map((review) => (
            <li key={review.id} className="flex flex-col border bg-card p-5">
              <StarRating value={review.rating} />
              <span className="sr-only">
                {text(`${review.rating} out of 5`, `${review.rating} من 5`)}
              </span>
              <blockquote className="mt-3 flex-1 whitespace-pre-line text-sm">
                {review.comment}
              </blockquote>
              <p className="mt-4 text-xs font-semibold text-muted-foreground">
                {reviewAuthor(review, text("Verified customer", "عميل موثّق"))}
              </p>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="max-h-[90vh] overflow-y-auto font-sans"
        >
          <DialogTitle className="font-display text-xl">
            {text("Leave a review", "اترك تقييماً")}
          </DialogTitle>
          <DialogDescription>
            {text(
              "Tell other businesses about your experience with Master Industrial Supplies.",
              "شارك الشركات الأخرى تجربتك مع الإمداد الصناعي المتقن.",
            )}
          </DialogDescription>
          <ReviewForm api={reviewsApi} />
        </DialogContent>
      </Dialog>
    </section>
  );
}

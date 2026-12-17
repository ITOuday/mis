import { useContext, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Star } from "lucide-react";
import { AuthContext } from "@/features/auth/context";
import { useStore } from "@/features/store/state";
import { button, input, useText } from "@/features/store/ui";
import {
  COMMENT_MAX,
  COMMENT_MIN,
  type MyReview,
  type ReviewsApi,
  type SubmitResult,
} from "./service";

export function StarRating({
  value,
  size = 16,
}: {
  value: number;
  size?: number;
}) {
  return (
    <span className="inline-flex gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          aria-hidden
          className={
            n <= Math.round(value)
              ? "fill-primary text-primary"
              : "text-muted-foreground/40"
          }
        />
      ))}
    </span>
  );
}

/**
 * Leave or edit the shop review. Shows a sign-in link to visitors, a short note to customers
 * without a delivered order, and the form (pre-filled) to delivered customers.
 */
export function ReviewForm({
  api,
  onSubmitted,
}: {
  api: ReviewsApi | null;
  onSubmitted?: (() => void) | undefined;
}) {
  const auth = useContext(AuthContext);
  const text = useText();
  const user = auth?.user ?? null;
  const mine = useQuery({
    queryKey: ["reviews", "mine", user?.id],
    queryFn: () => api!.mine(),
    enabled: !!api && !!user,
  });

  if (auth?.loading) {
    return <p role="status">{text("Loading…", "جارٍ التحميل…")}</p>;
  }
  if (!user) {
    return (
      <div className="space-y-4">
        <p>
          {text(
            "Please sign in to leave a review. Reviews are open to customers who have received an order from us.",
            "يرجى تسجيل الدخول لترك تقييم. التقييمات متاحة للعملاء الذين استلموا طلباً منا.",
          )}
        </p>
        <a className={button} href="/account?mode=signin">
          {text("Sign in", "تسجيل الدخول")}
        </a>
      </div>
    );
  }
  if (!api) {
    return (
      <p role="alert">
        {text(
          "Reviews are temporarily unavailable.",
          "التقييمات غير متاحة مؤقتاً.",
        )}
      </p>
    );
  }
  if (mine.isPending) {
    return <p role="status">{text("Loading…", "جارٍ التحميل…")}</p>;
  }
  if (mine.isError) {
    return (
      <div role="alert" className="space-y-3">
        <p>{text("Couldn't load your review.", "تعذر تحميل تقييمك.")}</p>
        <button className={button} onClick={() => void mine.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  }
  if (!mine.data.eligible) {
    return (
      <p>
        {text(
          "Reviews are open to customers who have received an order from us. You can leave one after your first delivery.",
          "التقييمات متاحة للعملاء الذين استلموا طلباً منا. يمكنك ترك تقييم بعد أول عملية تسليم.",
        )}
      </p>
    );
  }
  return <ReviewFields api={api} mine={mine.data} onSubmitted={onSubmitted} />;
}

function ReviewFields({
  api,
  mine,
  onSubmitted,
}: {
  api: ReviewsApi;
  mine: MyReview;
  onSubmitted?: (() => void) | undefined;
}) {
  const text = useText();
  const { lang } = useStore();
  const queryClient = useQueryClient();
  const start = mine.review ?? {
    rating: 0,
    comment: "",
    display_name: mine.suggested?.name ?? "",
    company: mine.suggested?.company ?? "",
    city: mine.suggested?.city ?? "",
  };
  const [rating, setRating] = useState(start.rating);
  const [comment, setComment] = useState(start.comment);
  const [name, setName] = useState(start.display_name);
  const [company, setCompany] = useState(start.company);
  const [city, setCity] = useState(start.city);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);

  const labels = [
    text("Very poor", "سيئ جداً"),
    text("Poor", "سيئ"),
    text("Average", "مقبول"),
    text("Good", "جيد"),
    text("Excellent", "ممتاز"),
  ];
  const commentLength = comment.trim().length;
  const canSend =
    rating >= 1 &&
    commentLength >= COMMENT_MIN &&
    commentLength <= COMMENT_MAX &&
    !sending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    setSending(true);
    const outcome = await api.submit({
      rating,
      comment,
      display_name: name,
      company,
      city,
      locale: lang,
    });
    setSending(false);
    setResult(outcome);
    if (outcome.ok) {
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      onSubmitted?.();
    }
  }

  if (result?.ok) {
    return (
      <div role="status" className="space-y-3 text-center">
        <CheckCircle2 size={40} className="mx-auto text-primary" />
        <p className="font-display text-xl font-bold">
          {text("Thank you for your review!", "شكراً لتقييمك!")}
        </p>
        <p className="text-sm text-muted-foreground">
          {text(
            "It will appear on the website once our team has checked it.",
            "سيظهر على الموقع بعد أن يراجعه فريقنا.",
          )}
        </p>
      </div>
    );
  }

  const fieldError =
    result && !result.ok && result.error === "invalid_review"
      ? result.field
      : undefined;
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5">
      {mine.review && (
        <p className="border-s-4 border-primary bg-muted/50 px-3 py-2 text-sm">
          {mine.review.status === "approved"
            ? text(
                "Your review is published. If you change it, it will be checked again before it reappears.",
                "تقييمك منشور. إذا عدّلته، ستتم مراجعته مجدداً قبل أن يظهر.",
              )
            : mine.review.status === "hidden"
              ? text(
                  "Your review is not shown on the website. You can update it below.",
                  "تقييمك غير معروض على الموقع. يمكنك تحديثه أدناه.",
                )
              : text(
                  "Your review is waiting for approval. You can still change it.",
                  "تقييمك بانتظار الموافقة. لا يزال بإمكانك تعديله.",
                )}
        </p>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">
          {text("Your rating", "تقييمك")} *
        </legend>
        <div className="flex gap-1" dir="ltr">
          {[1, 2, 3, 4, 5].map((value) => (
            <label
              key={value}
              className="cursor-pointer"
              title={labels[value - 1]}
            >
              <input
                type="radio"
                name="review-rating"
                value={value}
                className="peer sr-only"
                checked={rating === value}
                onChange={() => setRating(value)}
                aria-label={`${value} / 5 · ${labels[value - 1]}`}
              />
              <Star
                size={32}
                aria-hidden
                className={`peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary ${
                  value <= rating
                    ? "fill-primary text-primary"
                    : "text-muted-foreground"
                }`}
              />
            </label>
          ))}
        </div>
        <p className="mt-1 h-5 text-sm text-muted-foreground">
          {rating ? labels[rating - 1] : ""}
        </p>
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          {text("Your review", "تقييمك المكتوب")} *
        </span>
        <textarea
          className={input}
          rows={4}
          maxLength={COMMENT_MAX}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-invalid={fieldError === "comment" || undefined}
          placeholder={text(
            "What did you like? How was the delivery?",
            "ما الذي أعجبك؟ كيف كان التوصيل؟",
          )}
        />
        <span className="block text-xs text-muted-foreground">
          {text(
            `At least ${COMMENT_MIN} characters · ${commentLength}/${COMMENT_MAX}`,
            `${COMMENT_MIN} أحرف على الأقل · ${commentLength}/${COMMENT_MAX}`,
          )}
        </span>
      </label>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">
          {text("Shown with your review", "يظهر مع تقييمك")}
        </legend>
        <p className="text-xs text-muted-foreground">
          {text(
            "All optional. Clear a field to hide it; with none, your review shows as “Verified customer”.",
            "كلها اختيارية. امسح أي حقل لإخفائه؛ وإن تركتها كلها فارغة سيظهر تقييمك باسم «عميل موثّق».",
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{text("Name", "الاسم")}</span>
            <input
              className={input}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={fieldError === "display_name" || undefined}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{text("Company", "الشركة")}</span>
            <input
              className={input}
              maxLength={120}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              aria-invalid={fieldError === "company" || undefined}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{text("City", "المدينة")}</span>
            <input
              className={input}
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              aria-invalid={fieldError === "city" || undefined}
            />
          </label>
        </div>
      </fieldset>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {result.error === "invalid_review"
            ? text(
                "Please check your review: a name, company or city needs at least 2 characters.",
                "يرجى مراجعة تقييمك: الاسم أو الشركة أو المدينة تحتاج إلى حرفين على الأقل.",
              )
            : result.error === "not_eligible"
              ? text(
                  "Reviews are open to customers who have received an order.",
                  "التقييمات متاحة للعملاء الذين استلموا طلباً.",
                )
              : text(
                  "We couldn't send your review. Please try again.",
                  "تعذر إرسال تقييمك. يرجى المحاولة مجدداً.",
                )}
        </p>
      )}
      <button className={button} disabled={!canSend}>
        {sending
          ? text("Sending…", "جارٍ الإرسال…")
          : mine.review
            ? text("Update my review", "تحديث تقييمي")
            : text("Send my review", "إرسال تقييمي")}
      </button>
    </form>
  );
}

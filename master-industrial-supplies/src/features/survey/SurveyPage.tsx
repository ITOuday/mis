import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Star } from "lucide-react";
import { AuthContext } from "@/features/auth/context";
import { createSurveyApi, type SurveyApi } from "@/features/orders/service";
import { useStore } from "@/features/store/state";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";

// Satisfaction survey linked from the email sent after delivery. The link carries an unguessable
// per-order token; the database functions get_order_survey/submit_order_survey accept it without
// a sign-in, reveal only the order number and language, and accept one answer per order.

const tokenPattern = /^[0-9a-f]{64}$/;

export function SurveyPage({
  token,
  api,
}: {
  token: string | undefined;
  api?: SurveyApi;
}) {
  const auth = useContext(AuthContext);
  const { setLang } = useStore();
  const text = useText();
  const surveyApi = api ?? (auth?.client ? createSurveyApi(auth.client) : null);
  const valid = !!token && tokenPattern.test(token);
  const survey = useQuery({
    queryKey: ["survey", token],
    queryFn: () => surveyApi!.get(token!),
    enabled: !!surveyApi && valid,
    retry: 1,
  });
  // Show the survey in the language of the order, once.
  const languageSet = useRef(false);
  useEffect(() => {
    if (languageSet.current || survey.data?.state !== "open") return;
    languageSet.current = true;
    setLang(survey.data.locale);
  }, [survey.data, setLang]);

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<
    "submitted" | "already_submitted" | "not_found" | "error" | null
  >(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!surveyApi || !token || rating < 1 || sending) return;
    setSending(true);
    try {
      setOutcome(await surveyApi.submit(token, rating, comment));
    } catch {
      setOutcome("error");
    } finally {
      setSending(false);
    }
  }

  const title = text("How was your order?", "ما رأيك في طلبك؟");
  let body: React.ReactNode;
  if (!valid || outcome === "not_found" || survey.data?.state === "not_found") {
    body = (
      <div role="alert" className={`${panel} mx-auto max-w-xl text-center`}>
        <h2 className="font-display text-2xl font-bold">
          {text("This survey link is not valid", "رابط الاستبيان غير صالح")}
        </h2>
        <p className="mt-3 text-muted-foreground">
          {text(
            "Please use the link from your delivery email, or contact us.",
            "يرجى استخدام الرابط الموجود في بريد التسليم، أو التواصل معنا.",
          )}
        </p>
      </div>
    );
  } else if (!surveyApi) {
    body = (
      <p role="alert">
        {text(
          "The survey is temporarily unavailable.",
          "الاستبيان غير متاح مؤقتاً.",
        )}
      </p>
    );
  } else if (survey.isPending) {
    body = (
      <p role="status">{text("Loading survey…", "جارٍ تحميل الاستبيان…")}</p>
    );
  } else if (survey.isError) {
    body = (
      <div role="alert">
        <p>{text("Couldn't load the survey.", "تعذر تحميل الاستبيان.")}</p>
        <button className={button} onClick={() => void survey.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  } else if (
    outcome === "submitted" ||
    outcome === "already_submitted" ||
    survey.data.state === "submitted"
  ) {
    body = (
      <div role="status" className={`${panel} mx-auto max-w-xl text-center`}>
        <CheckCircle2 size={48} className="mx-auto text-primary" />
        <h2 className="mt-4 font-display text-2xl font-bold">
          {outcome === "submitted"
            ? text("Thank you for your feedback!", "شكراً لملاحظاتك!")
            : text(
                "This survey has already been answered",
                "تمت الإجابة على هذا الاستبيان مسبقاً",
              )}
        </h2>
        <p className="mt-3 text-muted-foreground">
          {text(
            "Your answer helps us serve you better.",
            "إجابتك تساعدنا على خدمتك بشكل أفضل.",
          )}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <a className={button} href="/#reviews">
            {text("Share a public review", "شارك تقييماً علنياً")}
          </a>
          <a
            className="inline-flex items-center px-5 py-3 text-sm font-semibold underline"
            href="/shop"
          >
            {text("Continue shopping", "متابعة التسوق")}
          </a>
        </div>
      </div>
    );
  } else {
    const orderNumber = survey.data.orderNumber;
    const labels = [
      text("Very dissatisfied", "غير راضٍ إطلاقاً"),
      text("Dissatisfied", "غير راضٍ"),
      text("Neutral", "محايد"),
      text("Satisfied", "راضٍ"),
      text("Very satisfied", "راضٍ جداً"),
    ];
    body = (
      <form
        onSubmit={(e) => void submit(e)}
        className={`${panel} mx-auto max-w-xl space-y-6`}
      >
        <p>
          {text(
            `Your order ${orderNumber} was delivered. How satisfied are you overall?`,
            `تم تسليم طلبك ${orderNumber}. ما مدى رضاك بشكل عام؟`,
          )}
        </p>
        <fieldset>
          <legend className="mb-3 font-semibold">
            {text("Your rating", "تقييمك")} *
          </legend>
          <div className="flex gap-2" dir="ltr">
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className="cursor-pointer"
                title={labels[value - 1]}
              >
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  className="sr-only"
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  aria-label={`${value} / 5 · ${labels[value - 1]}`}
                />
                <Star
                  size={36}
                  aria-hidden
                  className={
                    value <= rating
                      ? "fill-primary text-primary"
                      : "text-muted-foreground"
                  }
                />
              </label>
            ))}
          </div>
          <p className="mt-2 h-5 text-sm text-muted-foreground">
            {rating ? labels[rating - 1] : ""}
          </p>
        </fieldset>
        <label className="block space-y-2 text-sm">
          <span>
            {text(
              "Anything we could do better? (optional)",
              "هل هناك ما يمكننا تحسينه؟ (اختياري)",
            )}
          </span>
          <textarea
            className={input}
            rows={4}
            maxLength={2000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        {outcome === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {text(
              "We couldn't save your answer. Please try again.",
              "تعذر حفظ إجابتك. يرجى المحاولة مجدداً.",
            )}
          </p>
        )}
        <button className={button} disabled={rating < 1 || sending}>
          {sending
            ? text("Sending…", "جارٍ الإرسال…")
            : text("Send my answer", "إرسال إجابتي")}
        </button>
      </form>
    );
  }
  return (
    <StoreShell title={title} trail={text("Survey", "استبيان")}>
      {body}
    </StoreShell>
  );
}

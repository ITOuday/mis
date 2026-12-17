import { useContext, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { AuthContext } from "@/features/auth/context";
import { useStore } from "@/features/store/state";
import { useText } from "@/features/store/ui";
import { ReviewForm } from "./ReviewForm";
import { useReviewsApi } from "./useReviewsApi";
import {
  PROMPT_DELAY_MS,
  isEditingField,
  readPromptRecord,
  recordPromptShown,
  shouldShowPrompt,
  stopPrompt,
} from "./prompt";
import type { ReviewsApi } from "./service";

/** Mounted once in the root layout; reads the current page from the router. */
export function ReviewPromptMount() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return <ReviewPrompt pathname={pathname} />;
}

/**
 * The gentle "leave a review" pop-up. See prompt.ts for when it may appear. The customer's
 * review status is fetched only when the local rules (page, 30-day gap, 2 shows) allow it.
 */
export function ReviewPrompt({
  pathname,
  api,
  delayMs = PROMPT_DELAY_MS,
  now = Date.now,
}: {
  pathname: string;
  api?: ReviewsApi;
  delayMs?: number;
  now?: () => number;
}) {
  const auth = useContext(AuthContext);
  const reviewsApi = useReviewsApi(api);
  const text = useText();
  const { lang } = useStore();
  const userId = auth?.user?.id ?? null;
  const [open, setOpen] = useState(false);
  const opened = useRef(false);

  const locallyAllowed =
    !!userId &&
    !!reviewsApi &&
    shouldShowPrompt({
      record: readPromptRecord(userId),
      now: now(),
      pathname,
      eligible: true,
      hasReview: false,
    });
  const mine = useQuery({
    queryKey: ["reviews", "mine", userId],
    queryFn: () => reviewsApi!.mine(),
    enabled: locallyAllowed && !opened.current,
    staleTime: 5 * 60 * 1000,
  });
  const ready =
    locallyAllowed &&
    !!mine.data &&
    mine.data.eligible &&
    !mine.data.review &&
    !opened.current;

  useEffect(() => {
    if (!ready || !userId) return;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      // Never interrupt typing or a hidden tab; try again a little later.
      if (document.hidden || isEditingField(document.activeElement)) {
        timer = setTimeout(attempt, 10_000);
        return;
      }
      if (
        opened.current ||
        !shouldShowPrompt({
          record: readPromptRecord(userId),
          now: now(),
          pathname,
          eligible: true,
          hasReview: false,
        })
      )
        return;
      opened.current = true;
      recordPromptShown(userId, now());
      setOpen(true);
    };
    timer = setTimeout(attempt, delayMs);
    return () => clearTimeout(timer);
  }, [ready, userId, pathname, delayMs, now]);

  if (!userId) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        dir={lang === "ar" ? "rtl" : "ltr"}
        className="max-h-[90vh] overflow-y-auto font-sans"
      >
        <DialogTitle className="font-display text-xl">
          {text("How are we doing?", "كيف كانت تجربتك معنا؟")}
        </DialogTitle>
        <DialogDescription>
          {text(
            "Thanks for ordering from Master Industrial Supplies. Would you share a short review? It takes a minute and helps other businesses.",
            "شكراً لطلبك من الإمداد الصناعي المتقن. هل تشاركنا تقييماً قصيراً؟ يستغرق دقيقة ويساعد الشركات الأخرى.",
          )}
        </DialogDescription>
        <ReviewForm api={reviewsApi} onSubmitted={() => stopPrompt(userId)} />
        <div className="flex flex-wrap gap-4 border-t pt-4 text-sm">
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setOpen(false)}
          >
            {text("Not now", "ليس الآن")}
          </button>
          <button
            type="button"
            className="text-muted-foreground underline"
            onClick={() => {
              stopPrompt(userId);
              setOpen(false);
            }}
          >
            {text("Don't ask again", "لا تسألني مجدداً")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

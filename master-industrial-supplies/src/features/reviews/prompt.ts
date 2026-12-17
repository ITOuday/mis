// When the "leave a review" pop-up may appear. Pure rules plus a small per-user record kept in
// the browser (localStorage). The pop-up is shown only to customers with a delivered order who
// have not reviewed yet, on browsing pages (never checkout, cart, account or any form), at most
// once every 30 days and at most twice in total; "Don't ask again" or a submitted review stops it.

export const PROMPT_MAX_SHOWS = 2;
export const PROMPT_MIN_GAP_MS = 30 * 24 * 60 * 60 * 1000;
/** How long a customer browses a page before the pop-up may open. */
export const PROMPT_DELAY_MS = 20_000;

export type PromptRecord = {
  shows: number;
  lastShownAt: number | null;
  stopped: boolean;
};

const empty: PromptRecord = { shows: 0, lastShownAt: null, stopped: false };

/** Browsing pages only: no checkout, cart, account, admin, survey, quote or contact forms. */
export function isPromptPage(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  return (
    path === "/" ||
    path === "/shop" ||
    path === "/search" ||
    path === "/brands" ||
    path === "/about" ||
    path === "/services" ||
    path.startsWith("/product/")
  );
}

export function shouldShowPrompt(input: {
  record: PromptRecord;
  now: number;
  pathname: string;
  eligible: boolean;
  hasReview: boolean;
}) {
  const { record, now, pathname, eligible, hasReview } = input;
  if (!eligible || hasReview || record.stopped) return false;
  if (record.shows >= PROMPT_MAX_SHOWS) return false;
  if (
    record.lastShownAt !== null &&
    now - record.lastShownAt < PROMPT_MIN_GAP_MS
  )
    return false;
  return isPromptPage(pathname);
}

const key = (userId: string) => `mis.reviewPrompt.${userId}`;

export function readPromptRecord(userId: string): PromptRecord {
  try {
    const raw = JSON.parse(
      localStorage.getItem(key(userId)) ?? "null",
    ) as Partial<PromptRecord> | null;
    if (!raw || typeof raw !== "object") return { ...empty };
    return {
      shows:
        typeof raw.shows === "number" && raw.shows >= 0
          ? Math.floor(raw.shows)
          : 0,
      lastShownAt: typeof raw.lastShownAt === "number" ? raw.lastShownAt : null,
      stopped: raw.stopped === true,
    };
  } catch {
    // Storage blocked or corrupted: behave as if the pop-up was already used up, so a broken
    // browser never sees it on every page.
    return { shows: PROMPT_MAX_SHOWS, lastShownAt: null, stopped: false };
  }
}

function write(userId: string, record: PromptRecord) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(record));
  } catch {
    // Ignore: the pop-up then simply may not be capped on this browser beyond this page view.
  }
}

export function recordPromptShown(userId: string, now: number) {
  const record = readPromptRecord(userId);
  write(userId, { ...record, shows: record.shows + 1, lastShownAt: now });
}

/** "Don't ask again", or the customer reviewed: the pop-up never returns on this browser. */
export function stopPrompt(userId: string) {
  write(userId, { ...readPromptRecord(userId), stopped: true });
}

/** True while the visitor is typing in a field, so the pop-up never interrupts a form. */
export function isEditingField(active: Element | null) {
  if (!active) return false;
  const tag = active.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    (active as HTMLElement).isContentEditable === true
  );
}

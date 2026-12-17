import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider } from "@/features/store/state";
import {
  PROMPT_MAX_SHOWS,
  PROMPT_MIN_GAP_MS,
  isEditingField,
  isPromptPage,
  readPromptRecord,
  recordPromptShown,
  shouldShowPrompt,
  stopPrompt,
  type PromptRecord,
} from "@/features/reviews/prompt";
import {
  parseMyReview,
  parseReviewList,
  reviewAuthor,
  type AdminReview,
  type MyReview,
  type ReviewList,
  type ReviewsAdminApi,
  type ReviewsApi,
} from "@/features/reviews/service";
import { ReviewsSection } from "@/features/reviews/ReviewsSection";
import { ReviewForm } from "@/features/reviews/ReviewForm";
import { ReviewPrompt } from "@/features/reviews/ReviewPrompt";
import { ReviewsAdmin } from "@/features/reviews/ReviewsAdmin";

// TEST ONLY reviews; nothing here talks to Supabase.

const USER_ID = "5e000000-0000-4000-8000-00000000000a";
const customer = { id: USER_ID } as User;
const fresh: PromptRecord = { shows: 0, lastShownAt: null, stopped: false };
const NOW = Date.UTC(2026, 11, 17, 10);

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

function authValue(user: User | null): AuthContextValue {
  return {
    client: null,
    session: null,
    user,
    loading: false,
    sessionError: "",
  };
}

function renderWith(node: ReactNode, user: User | null = customer) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <StoreProvider>
        <AuthContext.Provider value={authValue(user)}>
          {node}
        </AuthContext.Provider>
      </StoreProvider>
    </QueryClientProvider>,
  );
}

const eligible: MyReview = {
  eligible: true,
  review: null,
  suggested: {
    name: "TEST ONLY Buyer",
    company: "TEST ONLY Co",
    city: "Benghazi",
  },
};
const list: ReviewList = {
  count: 2,
  average: 4.5,
  reviews: [
    {
      id: "r1",
      rating: 5,
      comment: "TEST ONLY: fast delivery, good gloves.",
      display_name: "TEST ONLY Buyer",
      company: null,
      city: "Benghazi",
      submitted_at: "2026-12-16T10:00:00Z",
    },
    {
      id: "r2",
      rating: 4,
      comment: "TEST ONLY: helpful team.",
      display_name: null,
      company: null,
      city: null,
      submitted_at: "2026-12-15T10:00:00Z",
    },
  ],
};

function reviewsApi(overrides: Partial<ReviewsApi> = {}): ReviewsApi {
  return {
    list: vi.fn(async () => list),
    mine: vi.fn(async () => eligible),
    submit: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  };
}

describe("review pop-up rules", () => {
  const base = {
    record: fresh,
    now: NOW,
    pathname: "/",
    eligible: true,
    hasReview: false,
  };

  it("shows only to delivered customers without a review", () => {
    expect(shouldShowPrompt(base)).toBe(true);
    expect(shouldShowPrompt({ ...base, eligible: false })).toBe(false);
    expect(shouldShowPrompt({ ...base, hasReview: true })).toBe(false);
  });

  it("shows at most twice, at least 30 days apart, and never after 'don't ask again'", () => {
    const shownOnce = { shows: 1, lastShownAt: NOW, stopped: false };
    expect(shouldShowPrompt({ ...base, record: shownOnce })).toBe(false);
    expect(
      shouldShowPrompt({
        ...base,
        record: shownOnce,
        now: NOW + PROMPT_MIN_GAP_MS - 1,
      }),
    ).toBe(false);
    expect(
      shouldShowPrompt({
        ...base,
        record: shownOnce,
        now: NOW + PROMPT_MIN_GAP_MS,
      }),
    ).toBe(true);
    expect(
      shouldShowPrompt({
        ...base,
        record: { shows: PROMPT_MAX_SHOWS, lastShownAt: 0, stopped: false },
      }),
    ).toBe(false);
    expect(
      shouldShowPrompt({ ...base, record: { ...fresh, stopped: true } }),
    ).toBe(false);
  });

  it("never appears in checkout, cart, account or on forms", () => {
    for (const path of [
      "/",
      "/shop",
      "/shop/",
      "/search",
      "/brands",
      "/product/abc",
    ])
      expect(isPromptPage(path)).toBe(true);
    for (const path of [
      "/checkout",
      "/cart",
      "/account",
      "/quote",
      "/contact",
      "/survey",
      "/admin",
      "/returns",
    ])
      expect(isPromptPage(path)).toBe(false);
  });

  it("keeps a per-user record in the browser", () => {
    expect(readPromptRecord(USER_ID)).toEqual(fresh);
    recordPromptShown(USER_ID, NOW);
    expect(readPromptRecord(USER_ID)).toEqual({
      shows: 1,
      lastShownAt: NOW,
      stopped: false,
    });
    expect(readPromptRecord("someone-else")).toEqual(fresh);
    stopPrompt(USER_ID);
    expect(readPromptRecord(USER_ID).stopped).toBe(true);
  });

  it("treats a broken record as used up", () => {
    localStorage.setItem(`mis.reviewPrompt.${USER_ID}`, "{not json");
    expect(readPromptRecord(USER_ID).shows).toBe(PROMPT_MAX_SHOWS);
  });

  it("detects typing in a field", () => {
    expect(isEditingField(document.createElement("input"))).toBe(true);
    expect(isEditingField(document.createElement("textarea"))).toBe(true);
    expect(isEditingField(document.createElement("button"))).toBe(false);
    expect(isEditingField(null)).toBe(false);
  });
});

describe("review data", () => {
  it("parses the public list and the customer's own review", () => {
    expect(
      parseReviewList({
        count: 1,
        average: "4.0",
        reviews: [{ id: "x", rating: 4 }],
      }),
    ).toMatchObject({
      count: 1,
      average: 4,
      reviews: [{ id: "x", rating: 4, display_name: null }],
    });
    expect(parseReviewList(null)).toEqual({
      count: 0,
      average: null,
      reviews: [],
    });
    expect(
      parseMyReview({
        eligible: true,
        review: {
          rating: 3,
          comment: "TEST ONLY ok",
          status: "approved",
          company: null,
        },
        suggested: null,
      }),
    ).toEqual({
      eligible: true,
      review: {
        rating: 3,
        comment: "TEST ONLY ok",
        display_name: "",
        company: "",
        city: "",
        status: "approved",
      },
      suggested: null,
    });
  });

  it("shows only what the customer chose, or 'Verified customer'", () => {
    expect(
      reviewAuthor(
        { display_name: "Ali", company: null, city: "Tripoli" },
        "Verified customer",
      ),
    ).toBe("Ali · Tripoli");
    expect(
      reviewAuthor(
        { display_name: " ", company: null, city: null },
        "Verified customer",
      ),
    ).toBe("Verified customer");
  });
});

describe("reviews section", () => {
  it("lists approved reviews with the average rating", async () => {
    renderWith(<ReviewsSection api={reviewsApi()} />);
    expect(
      await screen.findByText("TEST ONLY: fast delivery, good gloves."),
    ).toBeInTheDocument();
    expect(screen.getByText("TEST ONLY Buyer · Benghazi")).toBeInTheDocument();
    expect(screen.getByText("Verified customer")).toBeInTheDocument();
    expect(screen.getByText(/4\.5 out of 5 · 2 reviews/)).toBeInTheDocument();
  });

  it("invites the first review when there are none", async () => {
    renderWith(
      <ReviewsSection
        api={reviewsApi({
          list: vi.fn(async () => ({ count: 0, average: null, reviews: [] })),
        })}
      />,
    );
    expect(await screen.findByText(/No reviews yet/)).toBeInTheDocument();
  });

  it("asks visitors to sign in before reviewing", async () => {
    renderWith(<ReviewsSection api={reviewsApi()} />, null);
    fireEvent.click(
      await screen.findByRole("button", { name: "Leave a review" }),
    );
    expect(
      await screen.findByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/account?mode=signin");
  });
});

describe("review form", () => {
  it("tells customers without a delivered order when they can review", async () => {
    const api = reviewsApi({
      mine: vi.fn(async () => ({
        eligible: false,
        review: null,
        suggested: null,
      })),
    });
    renderWith(<ReviewForm api={api} />);
    expect(
      await screen.findByText(/after your first delivery/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send my review" })).toBeNull();
  });

  it("pre-fills from the delivered order and sends the review for approval", async () => {
    const api = reviewsApi();
    const onSubmitted = vi.fn();
    renderWith(<ReviewForm api={api} onSubmitted={onSubmitted} />);
    const send = await screen.findByRole("button", { name: "Send my review" });
    expect(screen.getByLabelText("Name")).toHaveValue("TEST ONLY Buyer");
    expect(screen.getByLabelText("City")).toHaveValue("Benghazi");
    expect(send).toBeDisabled();

    fireEvent.click(screen.getByLabelText("4 / 5 · Good"));
    fireEvent.change(screen.getByRole("textbox", { name: /Your review/ }), {
      target: { value: "TEST ONLY: quick delivery." },
    });
    fireEvent.change(screen.getByLabelText("Company"), {
      target: { value: "" },
    });
    expect(send).toBeEnabled();
    fireEvent.click(send);

    expect(
      await screen.findByText("Thank you for your review!"),
    ).toBeInTheDocument();
    expect(api.submit).toHaveBeenCalledWith({
      rating: 4,
      comment: "TEST ONLY: quick delivery.",
      display_name: "TEST ONLY Buyer",
      company: "",
      city: "Benghazi",
      locale: "en",
    });
    expect(onSubmitted).toHaveBeenCalled();
  });

  it("lets customers edit a review and shows its state", async () => {
    const api = reviewsApi({
      mine: vi.fn(async () => ({
        eligible: true,
        review: {
          rating: 5,
          comment: "TEST ONLY: great.",
          display_name: "",
          company: "",
          city: "",
          status: "pending" as const,
        },
        suggested: eligible.suggested,
      })),
    });
    renderWith(<ReviewForm api={api} />);
    expect(await screen.findByText(/waiting for approval/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Update my review" }),
    ).toBeEnabled();
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });
});

describe("review pop-up", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  async function waitPast(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  it("appears once after browsing for a while, and records it", async () => {
    const api = reviewsApi();
    renderWith(
      <ReviewPrompt
        pathname="/shop"
        api={api}
        delayMs={1000}
        now={() => NOW}
      />,
    );
    await waitFor(() => expect(api.mine).toHaveBeenCalled());
    expect(screen.queryByText("How are we doing?")).toBeNull();
    await waitPast(1100);
    expect(await screen.findByText("How are we doing?")).toBeInTheDocument();
    expect(readPromptRecord(USER_ID)).toEqual({
      shows: 1,
      lastShownAt: NOW,
      stopped: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Don't ask again" }));
    expect(readPromptRecord(USER_ID).stopped).toBe(true);
  });

  it("stays away in checkout", async () => {
    const api = reviewsApi();
    renderWith(
      <ReviewPrompt
        pathname="/checkout"
        api={api}
        delayMs={1000}
        now={() => NOW}
      />,
    );
    await waitPast(2000);
    expect(api.mine).not.toHaveBeenCalled();
    expect(screen.queryByText("How are we doing?")).toBeNull();
  });

  it("stays away from customers who already reviewed or have no delivered order", async () => {
    for (const mine of [
      {
        ...eligible,
        review: {
          ...list.reviews[0]!,
          display_name: "",
          company: "",
          city: "",
          status: "approved" as const,
        },
      },
      { eligible: false, review: null, suggested: null },
    ]) {
      const api = reviewsApi({ mine: vi.fn(async () => mine) });
      const view = renderWith(
        <ReviewPrompt pathname="/" api={api} delayMs={1000} now={() => NOW} />,
      );
      await waitFor(() => expect(api.mine).toHaveBeenCalled());
      await waitPast(2000);
      expect(screen.queryByText("How are we doing?")).toBeNull();
      view.unmount();
    }
    expect(readPromptRecord(USER_ID)).toEqual(fresh);
  });

  it("respects the 30-day gap and doesn't load anything meanwhile", async () => {
    recordPromptShown(USER_ID, NOW - 1000);
    const api = reviewsApi();
    renderWith(
      <ReviewPrompt pathname="/" api={api} delayMs={1000} now={() => NOW} />,
    );
    await waitPast(2000);
    expect(api.mine).not.toHaveBeenCalled();
    expect(screen.queryByText("How are we doing?")).toBeNull();
  });

  it("is not shown to visitors who are not signed in", async () => {
    const api = reviewsApi();
    renderWith(
      <ReviewPrompt pathname="/" api={api} delayMs={1000} now={() => NOW} />,
      null,
    );
    await waitPast(2000);
    expect(api.mine).not.toHaveBeenCalled();
  });
});

describe("reviews admin", () => {
  const pending: AdminReview = {
    ...list.reviews[0]!,
    id: "p1",
    status: "pending",
    locale: "en",
    moderated_at: null,
  };
  const published: AdminReview = {
    ...pending,
    id: "p2",
    status: "approved",
    comment: "TEST ONLY: published one.",
  };

  it("lists reviews waiting for approval and publishes one", async () => {
    const api: ReviewsAdminApi = {
      listAll: vi.fn(async () => [pending, published]),
      moderate: vi.fn(async () => {}),
    };
    renderWith(<ReviewsAdmin api={api} />);
    expect(await screen.findByText(pending.comment)).toBeInTheDocument();
    expect(screen.queryByText(published.comment)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() =>
      expect(api.moderate).toHaveBeenCalledWith("p1", "approved"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Published (1)" }));
    expect(await screen.findByText(published.comment)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    await waitFor(() =>
      expect(api.moderate).toHaveBeenCalledWith("p2", "hidden"),
    );
  });
});

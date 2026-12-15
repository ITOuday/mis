// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  renderQuoteEmail,
  sendQuoteEmail,
  type QuoteClaimResult,
  type QuoteEmailPayload,
} from "../../supabase/functions/_shared/quote-email.ts";
import type {
  OutgoingEmail,
  SendResult,
} from "../../supabase/functions/_shared/order-email.ts";
import {
  handleQuoteReview,
  type DbClient,
  type HandlerEnv,
} from "../../supabase/functions/_shared/handler.ts";

// TEST ONLY fixtures; nothing here talks to Supabase or Resend.

const QUOTE = "22222222-2222-4222-8222-222222222222";

const payload = (
  overrides: Partial<QuoteEmailPayload> = {},
): QuoteEmailPayload => ({
  quote_id: QUOTE,
  reference: "Q-000001",
  locale: "en",
  recipient: "delivered@resend.dev",
  attempt: 1,
  contact_name: "Test <Buyer>",
  company: "TEST ONLY Co",
  city: "Tripoli",
  submitted_at: "2026-12-15T10:00:00Z",
  requirements: "TEST ONLY: 10 pairs of gloves <b>size 9</b>",
  items: [{ sku: "TEST-ONLY-0004", name: "TEST ONLY gloves", quantity: 10 }],
  ...overrides,
});

/** In-memory quote_emails outbox with the same claim rules as the SQL. */
function fakeOutbox(base: Partial<QuoteEmailPayload> = {}) {
  const job = { status: "pending", attempts: 0 };
  const claim = vi.fn(async (): Promise<QuoteClaimResult> => {
    if (job.status === "sent") return { state: "already_sent" };
    if (job.status === "sending") return { state: "in_progress" };
    if (job.attempts >= 8) return { state: "gave_up" };
    job.status = "sending";
    job.attempts += 1;
    return {
      state: "claimed",
      email: payload({ attempt: job.attempts, ...base }),
    };
  });
  const complete = vi.fn(async (_id: string, result: SendResult) => {
    job.status = result.ok ? "sent" : "failed";
  });
  return { job, claim, complete };
}

describe("renderQuoteEmail", () => {
  it("renders an escaped English email with the reference, request and cart items", () => {
    const email = renderQuoteEmail(payload());
    expect(email.subject).toBe(
      "Your quote request Q-000001 is being handled — Master Industrial Supplies",
    );
    expect(email.text).toContain("Hello Test <Buyer>,");
    expect(email.text).toContain("We will contact you soon");
    expect(email.text).toContain("- TEST ONLY gloves (TEST-ONLY-0004) × 10");
    expect(email.html).toContain("Test &lt;Buyer&gt;");
    expect(email.html).toContain("&lt;b&gt;size 9&lt;/b&gt;");
    expect(email.html).not.toContain("<b>size 9</b>");
    expect(email.html).toContain('dir="ltr"');
  });

  it("renders Arabic right-to-left and shortens long requirements", () => {
    const email = renderQuoteEmail(
      payload({ locale: "ar", requirements: "x".repeat(700), items: [] }),
    );
    expect(email.subject).toContain("قيد المعالجة");
    expect(email.html).toContain('dir="rtl"');
    expect(email.text).toContain(`${"x".repeat(600)}…`);
    expect(email.text).not.toContain("x".repeat(601));
    expect(email.text).not.toContain("منتجات من سلتك");
  });
});

describe("sendQuoteEmail", () => {
  it("does not claim (or burn attempts) when sending is not configured", async () => {
    const outbox = fakeOutbox();
    expect(
      await sendQuoteEmail(QUOTE, { ...outbox, sender: null, from: "x@y.z" }),
    ).toEqual({ status: "not_configured" });
    expect(outbox.claim).not.toHaveBeenCalled();
  });

  it("sends once with a stable idempotency key, then reports already_sent", async () => {
    const outbox = fakeOutbox();
    const sender = vi.fn(
      async (_email: OutgoingEmail): Promise<SendResult> => ({
        ok: true,
        id: "re_1",
      }),
    );
    const deps = {
      ...outbox,
      sender,
      from: "MIS <orders@example.test>",
      replyTo: "team@example.test",
    };
    expect(await sendQuoteEmail(QUOTE, deps)).toEqual({ status: "sent" });
    expect(sender.mock.calls[0]?.[0]).toMatchObject({
      to: "delivered@resend.dev",
      replyTo: "team@example.test",
      idempotencyKey: `quote-in-review/${QUOTE}`,
    });
    expect(await sendQuoteEmail(QUOTE, deps)).toEqual({
      status: "already_sent",
    });
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it("records a failure so the email can be retried", async () => {
    const outbox = fakeOutbox();
    const sender = vi
      .fn<(email: OutgoingEmail) => Promise<SendResult>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ ok: true, id: "re_2" });
    const deps = { ...outbox, sender, from: "x@example.test" };
    expect(await sendQuoteEmail(QUOTE, deps)).toEqual({ status: "failed" });
    expect(outbox.complete.mock.calls[0]?.[1]).toEqual({
      ok: false,
      error: "sender error: boom",
    });
    expect(await sendQuoteEmail(QUOTE, deps)).toEqual({ status: "sent" });
  });
});

describe("review-quote handler", () => {
  function fakeEnv(options: {
    reviewError?: string;
    outbox?: ReturnType<typeof fakeOutbox>;
    sender?: HandlerEnv["sender"];
    from?: string;
  }) {
    const outbox = options.outbox ?? fakeOutbox();
    const calls: Array<[string | null, string, Record<string, unknown>]> = [];
    const client = (authorization: string | null): DbClient => ({
      rpc: async (fn, args) => {
        calls.push([authorization, fn, args]);
        if (fn === "review_quote_request")
          return options.reviewError
            ? { data: null, error: { message: options.reviewError } }
            : { data: { status: "in_review", changed: true }, error: null };
        if (fn === "claim_quote_email")
          return { data: await outbox.claim(), error: null };
        if (fn === "complete_quote_email") {
          await outbox.complete(
            QUOTE,
            args["p_sent"]
              ? { ok: true, id: String(args["p_provider_message_id"]) }
              : { ok: false, error: String(args["p_error"]) },
          );
          return { data: null, error: null };
        }
        return { data: null, error: { message: "unexpected" } };
      },
      from: () => {
        throw new Error("not used");
      },
    });
    const env: HandlerEnv = {
      get: (name) =>
        name === "ORDER_EMAIL_FROM"
          ? (options.from ?? "MIS <orders@example.test>")
          : undefined,
      client,
      sender:
        options.sender === undefined
          ? vi.fn(async () => ({ ok: true as const, id: "re_q" }))
          : options.sender,
    };
    return { env, calls, outbox };
  }
  const post = (body: unknown, token = "Bearer admin-access-token-123") =>
    new Request("https://example.test/functions/v1/review-quote", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("requires a token and a valid quote id", async () => {
    const { env, calls } = fakeEnv({});
    expect(
      (await handleQuoteReview(post({ quote_id: QUOTE }, ""), env)).status,
    ).toBe(401);
    expect(
      (await handleQuoteReview(post({ quote_id: "nope" }), env)).status,
    ).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("reviews as the caller (the database checks the admin role) and maps refusals", async () => {
    const { env, calls, outbox } = fakeEnv({ reviewError: "not_authorized" });
    const response = await handleQuoteReview(post({ quote_id: QUOTE }), env);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ status: "not_authorized" });
    expect(calls[0]?.[0]).toBe("Bearer admin-access-token-123");
    expect(calls[0]?.[1]).toBe("review_quote_request");
    expect(outbox.claim).not.toHaveBeenCalled();
    const closed = fakeEnv({ reviewError: "quote_closed" });
    expect(
      (await handleQuoteReview(post({ quote_id: QUOTE }), closed.env)).status,
    ).toBe(409);
  });

  it("marks in review and emails the customer with the service role", async () => {
    const { env, calls } = fakeEnv({});
    const response = await handleQuoteReview(post({ quote_id: QUOTE }), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "in_review",
      changed: true,
      email: "sent",
    });
    expect(calls.find((c) => c[1] === "claim_quote_email")?.[0]).toBeNull();
  });

  it("reports an unsent email with 207 so the admin can retry", async () => {
    const { env } = fakeEnv({ sender: null });
    const response = await handleQuoteReview(post({ quote_id: QUOTE }), env);
    expect(response.status).toBe(207);
    expect(await response.json()).toMatchObject({
      status: "in_review",
      email: "not_configured",
    });
  });
});

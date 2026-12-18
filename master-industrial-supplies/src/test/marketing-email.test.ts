// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  renderWinbackEmail,
  sendMarketingEmail,
  unsubscribePageUrl,
  type MarketingClaimResult,
  type MarketingEmailPayload,
} from "../../supabase/functions/_shared/marketing-email.ts";
import {
  createResendSender,
  type EmailSender,
  type OutgoingEmail,
  type SendResult,
} from "../../supabase/functions/_shared/order-email.ts";
import {
  handleMarketingDispatch,
  handleUnsubscribe,
} from "../../supabase/functions/_shared/marketing-handler.ts";
import type {
  DbClient,
  HandlerEnv,
} from "../../supabase/functions/_shared/handler.ts";

// TEST ONLY fixtures; nothing here talks to Supabase or Resend.

const EMAIL_ID = "33333333-3333-4333-8333-333333333333";
const TOKEN = "ab".repeat(32);
const SECRET = "s".repeat(40);

const payload = (
  overrides: Partial<MarketingEmailPayload> = {},
): MarketingEmailPayload => ({
  email_id: EMAIL_ID,
  campaign: "winback",
  recipient: "delivered@resend.dev",
  locale: "en",
  name: "Test <Buyer>",
  unsubscribe_token: TOKEN,
  attempt: 1,
  ...overrides,
});

function fakeOutbox(base: Partial<MarketingEmailPayload> = {}) {
  const job = { status: "pending", attempts: 0 };
  const claim = vi.fn(async (): Promise<MarketingClaimResult> => {
    if (job.status === "sent") return { state: "already_sent" };
    if (job.status === "skipped") return { state: "skipped" };
    if (job.status === "sending") return { state: "in_progress" };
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

describe("renderWinbackEmail", () => {
  it("renders a polite English email with shop, quote and unsubscribe links, escaped", () => {
    const email = renderWinbackEmail(payload(), {
      siteUrl: "https://shop.example/",
    });
    expect(email.subject).toMatch(/It's been a while/);
    expect(email.html).toContain('lang="en" dir="ltr"');
    expect(email.html).toContain("Hello Test &lt;Buyer&gt;,");
    expect(email.html).not.toContain("<Buyer>");
    expect(email.html).toContain('href="https://shop.example/shop"');
    expect(email.html).toContain('href="https://shop.example/quote"');
    expect(email.html).toContain(
      `href="https://shop.example/unsubscribe?token=${TOKEN}"`,
    );
    expect(email.text).toContain(
      `https://shop.example/unsubscribe?token=${TOKEN}`,
    );
    expect(email.text).toContain("Order and delivery emails are not affected.");
    // Professional tone: no discount or pressure wording.
    expect(email.text).not.toMatch(/discount|%|miss you/i);
  });

  it("renders Arabic right-to-left and greets without a name when none is known", () => {
    const email = renderWinbackEmail(payload({ locale: "ar", name: null }));
    expect(email.html).toContain('lang="ar" dir="rtl"');
    expect(email.text.startsWith("مرحباً،")).toBe(true);
    expect(email.html).toContain("https://masteris.ly/unsubscribe?token=");
    expect(email.text).toContain("إلغاء الاشتراك");
  });

  it("builds the unsubscribe page URL with the default site", () => {
    expect(unsubscribePageUrl(TOKEN)).toBe(
      `https://masteris.ly/unsubscribe?token=${TOKEN}`,
    );
  });
});

describe("sendMarketingEmail", () => {
  const deps = (
    outbox: ReturnType<typeof fakeOutbox>,
    sender: EmailSender | null,
  ) => ({
    claim: outbox.claim,
    complete: outbox.complete,
    sender,
    from: "Master Industrial Supplies <orders@masteris.ly>",
    replyTo: "contact@masteris.ly",
    siteUrl: "https://masteris.ly",
    unsubscribeEndpoint:
      "https://project.supabase.co/functions/v1/marketing-unsubscribe",
  });

  it("sends once with one-click unsubscribe headers and an idempotency key", async () => {
    const outbox = fakeOutbox();
    const sent: OutgoingEmail[] = [];
    const sender = vi.fn<EmailSender>(async (email) => {
      sent.push(email);
      return { ok: true, id: "re_1" };
    });
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, sender))).toEqual({
      status: "sent",
    });
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, sender))).toEqual({
      status: "already_sent",
    });
    expect(sender).toHaveBeenCalledTimes(1);
    const email = sent[0]!;
    expect(email.to).toBe("delivered@resend.dev");
    expect(email.replyTo).toBe("contact@masteris.ly");
    expect(email.idempotencyKey).toBe(`marketing-winback/${EMAIL_ID}`);
    expect(email.headers).toEqual({
      "List-Unsubscribe": `<https://project.supabase.co/functions/v1/marketing-unsubscribe?token=${TOKEN}>, <mailto:contact@masteris.ly?subject=unsubscribe>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("does not claim (or use attempts) when Resend is not configured", async () => {
    const outbox = fakeOutbox();
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, null))).toEqual({
      status: "not_configured",
    });
    expect(outbox.claim).not.toHaveBeenCalled();
  });

  it("passes through skipped jobs without sending", async () => {
    const outbox = fakeOutbox();
    outbox.job.status = "skipped";
    const sender = vi.fn<EmailSender>();
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, sender))).toEqual({
      status: "skipped",
    });
    expect(sender).not.toHaveBeenCalled();
  });

  it("never sends without a valid unsubscribe token", async () => {
    const outbox = fakeOutbox({ unsubscribe_token: "bad" });
    const sender = vi.fn<EmailSender>();
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, sender))).toEqual({
      status: "failed",
    });
    expect(sender).not.toHaveBeenCalled();
    expect(outbox.job.status).toBe("failed");
  });

  it("records a failed send", async () => {
    const outbox = fakeOutbox();
    const sender = vi.fn<EmailSender>(async () => ({
      ok: false,
      error: "resend 422: invalid",
    }));
    expect(await sendMarketingEmail(EMAIL_ID, deps(outbox, sender))).toEqual({
      status: "failed",
    });
    expect(outbox.complete).toHaveBeenCalledWith(EMAIL_ID, {
      ok: false,
      error: "resend 422: invalid",
    });
  });
});

describe("createResendSender headers", () => {
  it("passes extra headers to Resend and omits them otherwise", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "re_x" }), { status: 200 });
    });
    const send = createResendSender({
      apiKey: "re_test_key_123",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const base: OutgoingEmail = {
      from: "a@b.test",
      to: "c@d.test",
      subject: "s",
      html: "h",
      text: "t",
      idempotencyKey: "k",
    };
    await send({ ...base, headers: { "List-Unsubscribe": "<https://x>" } });
    await send(base);
    expect(bodies[0]?.["headers"]).toEqual({
      "List-Unsubscribe": "<https://x>",
    });
    expect(bodies[1]).not.toHaveProperty("headers");
  });
});

type Call = [string | null, string, Record<string, unknown>];

function fakeEnv(options: {
  vars?: Record<string, string>;
  sender?: EmailSender | null;
  due?: string[];
  unsubscribeState?: string;
}) {
  const calls: Call[] = [];
  const outbox = fakeOutbox();
  const client = (authorization: string | null): DbClient => ({
    rpc: async (fn, args) => {
      calls.push([authorization, fn, args]);
      if (fn === "queue_winback_emails") return { data: 1, error: null };
      if (fn === "claim_due_marketing_emails")
        return {
          data: (options.due ?? []).map((email_id) => ({ email_id })),
          error: null,
        };
      if (fn === "claim_marketing_email")
        return { data: await outbox.claim(), error: null };
      if (fn === "complete_marketing_email") {
        await outbox.complete(String(args["p_email_id"]), {
          ok: args["p_sent"] === true,
          ...(args["p_sent"]
            ? { id: String(args["p_provider_message_id"]) }
            : { error: String(args["p_error"]) }),
        } as SendResult);
        return { data: null, error: null };
      }
      if (fn === "unsubscribe_marketing")
        return {
          data: { state: options.unsubscribeState ?? "unsubscribed" },
          error: null,
        };
      return { data: null, error: { message: "unexpected" } };
    },
    from: () => {
      throw new Error("not used");
    },
  });
  const env: HandlerEnv = {
    get: (name) =>
      ({
        ORDER_EMAIL_FROM: "MIS <orders@masteris.ly>",
        SUPABASE_URL: "https://project.supabase.co",
        ...options.vars,
      })[name],
    client,
    sender:
      options.sender === undefined
        ? vi.fn<EmailSender>(async () => ({ ok: true, id: "re_9" }))
        : options.sender,
  };
  return { env, calls, outbox };
}

const dispatch = (secret: string | null, body: unknown = {}) =>
  new Request("https://fn.example/dispatch-marketing-emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "x-dispatch-secret": secret } : {}),
    },
    body: JSON.stringify(body),
  });

describe("handleMarketingDispatch", () => {
  it("is closed without the configured secret", async () => {
    const closed = fakeEnv({});
    expect(
      (await handleMarketingDispatch(dispatch(SECRET), closed.env)).status,
    ).toBe(503);
    const open = fakeEnv({ vars: { DISPATCH_SECRET: SECRET } });
    expect(
      (await handleMarketingDispatch(dispatch(null), open.env)).status,
    ).toBe(401);
    expect(
      (await handleMarketingDispatch(dispatch(SECRET + "x"), open.env)).status,
    ).toBe(401);
    expect(open.calls).toHaveLength(0);
  });

  it("queues nothing when Resend is not configured", async () => {
    const { env, calls } = fakeEnv({
      vars: { DISPATCH_SECRET: SECRET },
      sender: null,
    });
    const response = await handleMarketingDispatch(dispatch(SECRET), env);
    expect(await response.json()).toEqual({
      status: "not_configured",
      queued: 0,
      due: 0,
    });
    expect(calls).toHaveLength(0);
  });

  it("queues, then sends each due email with the service client", async () => {
    const { env, calls } = fakeEnv({
      vars: { DISPATCH_SECRET: SECRET },
      due: [EMAIL_ID, EMAIL_ID],
    });
    const response = await handleMarketingDispatch(
      dispatch(SECRET, { limit: 500 }),
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      queued: 1,
      due: 2,
      results: { sent: 1, already_sent: 1 },
    });
    expect(calls[0]).toEqual([null, "queue_winback_emails", { p_limit: 100 }]);
    expect(calls[1]).toEqual([
      null,
      "claim_due_marketing_emails",
      { p_limit: 100 },
    ]);
    expect(calls.every(([auth]) => auth === null)).toBe(true);
  });
});

describe("handleUnsubscribe", () => {
  const post = (url: string, body?: unknown) =>
    new Request(url, {
      method: "POST",
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  it("unsubscribes from the one-click query token", async () => {
    const { env, calls } = fakeEnv({});
    const response = await handleUnsubscribe(
      post(`https://fn.example/marketing-unsubscribe?token=${TOKEN}`),
      env,
    );
    expect(response.status).toBe(200);
    expect(calls).toEqual([
      [null, "unsubscribe_marketing", { p_token: TOKEN }],
    ]);
  });

  it("accepts a JSON body token, refuses bad tokens and GET", async () => {
    const { env } = fakeEnv({});
    expect(
      (
        await handleUnsubscribe(
          post("https://fn.example/u", { token: TOKEN }),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      (await handleUnsubscribe(post("https://fn.example/u?token=xyz"), env))
        .status,
    ).toBe(400);
    expect(
      (
        await handleUnsubscribe(
          new Request(`https://fn.example/u?token=${TOKEN}`),
          env,
        )
      ).status,
    ).toBe(405);
  });

  it("reports unknown tokens", async () => {
    const { env } = fakeEnv({ unsubscribeState: "not_found" });
    expect(
      (
        await handleUnsubscribe(
          post(`https://fn.example/u?token=${TOKEN}`),
          env,
        )
      ).status,
    ).toBe(404);
  });
});

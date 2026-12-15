// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  createResendSender,
  renderOrderEmail,
  sendOrderEmail,
  type ClaimResult,
  type EmailSender,
  type OrderEmailKind,
  type OrderEmailPayload,
  type OutgoingEmail,
  type SendResult,
} from "../../supabase/functions/_shared/order-email.ts";
import {
  handleCancel,
  handleConfirmation,
  handleFailedDelivery,
  handleDeliver,
  handleDispatch,
  handleShip,
  secretsMatch,
  type DbClient,
  type HandlerEnv,
} from "../../supabase/functions/_shared/handler.ts";

const ORDER = "11111111-1111-4111-8111-111111111111";

const payload = (
  overrides: Partial<OrderEmailPayload> = {},
): OrderEmailPayload => ({
  kind: "confirmation",
  order_id: ORDER,
  order_number: "MIS-000001",
  locale: "en",
  placed_at: "2026-12-15T10:00:00Z",
  recipient: "delivered@resend.dev",
  attempt: 1,
  contact_name: "Test <Buyer>",
  company: null,
  contact_phone: "0910000000",
  delivery_city: "Tripoli",
  delivery_address: "Test street 1",
  subtotal_lyd: "12.500",
  total_lyd: "12.500",
  shipped_at: null,
  shipping_carrier: null,
  tracking_number: null,
  tracking_url: null,
  items: [
    {
      sku: "TEST-ONLY-0001",
      name_en: "TEST ONLY — DO NOT PURCHASE",
      name_ar: "اختبار فقط — لا تشترِ",
      quantity: 1,
      unit_price_lyd: "12.500",
      line_total_lyd: "12.500",
    },
  ],
  ...overrides,
});

/** In-memory stand-in for the order_emails outbox with the same claim rules as the SQL. */
function fakeOutbox(
  kind: OrderEmailKind = "confirmation",
  base: Partial<OrderEmailPayload> = {},
) {
  const job = {
    status: "pending" as string,
    attempts: 0,
    providerId: null as string | null,
  };
  const claim = vi.fn(
    async (_id: string, k: OrderEmailKind): Promise<ClaimResult> => {
      if (k !== kind) return { state: "not_found" };
      if (job.status === "sent") return { state: "already_sent" };
      if (job.status === "sending") return { state: "in_progress" };
      if (job.attempts >= 8) return { state: "gave_up" };
      job.status = "sending";
      job.attempts += 1;
      return {
        state: "claimed",
        email: payload({ kind, attempt: job.attempts, ...base }),
      };
    },
  );
  const complete = vi.fn(
    async (_id: string, _k: OrderEmailKind, result: SendResult) => {
      job.status = result.ok ? "sent" : "failed";
      job.providerId = result.ok ? result.id : job.providerId;
    },
  );
  return { job, claim, complete };
}

describe("sendOrderEmail", () => {
  it("sends once and never again on retries", async () => {
    const outbox = fakeOutbox();
    const sent: OutgoingEmail[] = [];
    const sender = vi.fn(async (email: OutgoingEmail): Promise<SendResult> => {
      sent.push(email);
      return { ok: true, id: "re_1" };
    });
    const deps = { ...outbox, sender, from: "MIS <orders@example.test>" };

    expect(await sendOrderEmail(ORDER, "confirmation", deps)).toEqual({
      status: "sent",
    });
    expect(await sendOrderEmail(ORDER, "confirmation", deps)).toEqual({
      status: "already_sent",
    });
    expect(await sendOrderEmail(ORDER, "confirmation", deps)).toEqual({
      status: "already_sent",
    });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sent[0]?.to).toBe("delivered@resend.dev");
    expect(sent[0]?.idempotencyKey).toBe(`order-confirmation/${ORDER}`);
    expect(outbox.job.providerId).toBe("re_1");
  });

  it("records a failure and succeeds on a safe retry", async () => {
    const outbox = fakeOutbox();
    const sender = vi
      .fn<(email: OutgoingEmail) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, error: "resend 500: boom" })
      .mockResolvedValueOnce({ ok: true, id: "re_2" });
    const deps = { ...outbox, sender, from: "orders@example.test" };

    expect(await sendOrderEmail(ORDER, "confirmation", deps)).toEqual({
      status: "failed",
    });
    expect(outbox.job.status).toBe("failed");
    expect(await sendOrderEmail(ORDER, "confirmation", deps)).toEqual({
      status: "sent",
    });
    expect(sender).toHaveBeenCalledTimes(2);
    // Both attempts use the same idempotency key, so Resend cannot deliver twice.
    expect(sender.mock.calls[0]?.[0].idempotencyKey).toBe(
      sender.mock.calls[1]?.[0].idempotencyKey,
    );
  });

  it("treats a thrown sender error as a failure", async () => {
    const outbox = fakeOutbox();
    const sender = vi.fn(async (): Promise<SendResult> => {
      throw new Error("socket hang up");
    });
    expect(
      await sendOrderEmail(ORDER, "confirmation", {
        ...outbox,
        sender,
        from: "a@b.test",
      }),
    ).toEqual({
      status: "failed",
    });
    expect(outbox.complete).toHaveBeenCalledWith(ORDER, "confirmation", {
      ok: false,
      error: "sender error: socket hang up",
    });
  });

  it("reports in_progress while another sender holds the claim", async () => {
    const outbox = fakeOutbox();
    outbox.job.status = "sending";
    const sender = vi.fn();
    expect(
      await sendOrderEmail(ORDER, "confirmation", {
        ...outbox,
        sender,
        from: "a@b.test",
      }),
    ).toEqual({
      status: "in_progress",
    });
    expect(sender).not.toHaveBeenCalled();
  });

  it("does not claim (or burn attempts) when Resend is not configured", async () => {
    const outbox = fakeOutbox();
    expect(
      await sendOrderEmail(ORDER, "confirmation", {
        ...outbox,
        sender: null,
        from: "a@b.test",
      }),
    ).toEqual({
      status: "not_configured",
    });
    expect(
      await sendOrderEmail(ORDER, "confirmation", {
        ...outbox,
        sender: vi.fn(),
        from: undefined,
      }),
    ).toEqual({ status: "not_configured" });
    expect(outbox.claim).not.toHaveBeenCalled();
    expect(outbox.job.attempts).toBe(0);
  });
});

describe("createResendSender", () => {
  it("posts with the idempotency key and returns the message id", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ id: "re_9" }), { status: 200 }),
    );
    const send = createResendSender({
      apiKey: "re_test_key",
      fetch: fetchMock as typeof fetch,
    });
    const result = await send({
      from: "orders@example.test",
      to: "delivered@resend.dev",
      subject: "s",
      html: "<p>h</p>",
      text: "t",
      idempotencyKey: `order-confirmation/${ORDER}`,
    });
    expect(result).toEqual({ ok: true, id: "re_9" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      `order-confirmation/${ORDER}`,
    );
    expect(JSON.parse(String(init.body)).to).toEqual(["delivered@resend.dev"]);
  });

  it("never leaks the API key in errors", async () => {
    const key = "re_secret_value_123";
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: `bad key ${key}` }), {
          status: 401,
        }),
    );
    const result = await createResendSender({
      apiKey: key,
      fetch: fetchMock as typeof fetch,
    })({
      from: "a@b.test",
      to: "c@d.test",
      subject: "s",
      html: "h",
      text: "t",
      idempotencyKey: "k",
    });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(key);
    expect(JSON.stringify(result)).toContain("resend 401");
  });

  it("returns a failure on network errors", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("offline");
    });
    const result = await createResendSender({
      apiKey: "k",
      fetch: fetchMock as typeof fetch,
    })({
      from: "a@b.test",
      to: "c@d.test",
      subject: "s",
      html: "h",
      text: "t",
      idempotencyKey: "k2",
    });
    expect(result).toEqual({ ok: false, error: "network error: offline" });
  });
});

describe("renderOrderEmail", () => {
  it("escapes customer text and formats LYD with three decimals", () => {
    const email = renderOrderEmail(payload());
    expect(email.subject).toBe(
      "Order MIS-000001 received — Master Industrial Supplies",
    );
    expect(email.html).toContain("Test &lt;Buyer&gt;");
    expect(email.html).not.toContain("<Buyer>");
    expect(email.text).toContain("12.500 LYD");
    expect(email.text).toContain("No payment has been taken");
  });

  it("renders the shipped notice in Arabic, right-to-left, with tracking when present", () => {
    const email = renderOrderEmail(
      payload({
        kind: "shipped",
        locale: "ar",
        shipped_at: "2026-12-16T09:30:00Z",
        shipping_carrier: "Test Carrier",
        tracking_number: "TRK-1",
        tracking_url: "https://tracking.example/TRK-1",
      }),
    );
    expect(email.subject).toContain("في الطريق إليك");
    expect(email.html).toContain('dir="rtl"');
    expect(email.html).toContain("TRK-1");
    expect(email.html).toContain('href="https://tracking.example/TRK-1"');
    expect(email.text).toContain("12.500 د.ل");
    expect(email.text).toContain("اختبار فقط");
  });

  it("omits tracking details that do not exist and never links non-https URLs", () => {
    const none = renderOrderEmail(
      payload({ kind: "shipped", shipped_at: "2026-12-16T09:30:00Z" }),
    );
    expect(none.subject).toBe(
      "Order MIS-000001 is on its way — Master Industrial Supplies",
    );
    expect(none.text).not.toContain("Tracking");
    expect(none.text).not.toContain("Carrier");
    const unsafe = renderOrderEmail(
      payload({
        kind: "shipped",
        shipped_at: "2026-12-16T09:30:00Z",
        tracking_url: "javascript:alert(1)",
      }),
    );
    expect(unsafe.html).not.toContain("javascript:");
  });
});

// ------------------------------------------------------------------ Edge Function handlers

type Calls = { rpc: Array<[string | null, string, Record<string, unknown>]> };

function fakeEnv(options: {
  ownedOrder?: boolean;
  shipError?: string;
  deliverError?: string;
  dueJobs?: Array<{ order_id: string; kind: OrderEmailKind }>;
  vars?: Record<string, string>;
  outbox: ReturnType<typeof fakeOutbox>;
  sender: EmailSender | null;
  from?: string;
}): { env: HandlerEnv; calls: Calls } {
  const calls: Calls = { rpc: [] };
  let shipped = false;
  let delivered = false;
  const client = (authorization: string | null): DbClient => ({
    rpc: async (fn, args) => {
      calls.rpc.push([authorization, fn, args]);
      if (fn === "mark_order_shipped") {
        if (options.shipError)
          return { data: null, error: { message: options.shipError } };
        const changed = !shipped;
        shipped = true;
        return {
          data: {
            status: "shipped",
            changed,
            shipped_at: "2026-12-16T09:30:00Z",
          },
          error: null,
        };
      }
      if (fn === "mark_order_delivered") {
        if (options.deliverError)
          return { data: null, error: { message: options.deliverError } };
        const changed = !delivered;
        delivered = true;
        return {
          data: {
            status: "delivered",
            changed,
            delivered_at: "2026-12-18T12:00:00Z",
          },
          error: null,
        };
      }
      if (fn === "cancel_order" || fn === "record_failed_delivery") {
        if (options.deliverError)
          return { data: null, error: { message: options.deliverError } };
        return {
          data:
            fn === "cancel_order"
              ? { status: "cancelled", changed: true, restocked: true }
              : { changed: true, delivery_attempts: 1 },
          error: null,
        };
      }
      if (fn === "claim_due_order_emails") {
        return { data: options.dueJobs ?? [], error: null };
      }
      if (fn === "claim_order_email") {
        return {
          data: await options.outbox.claim(
            String(args["p_order_id"]),
            args["p_kind"] as OrderEmailKind,
          ),
          error: null,
        };
      }
      if (fn === "complete_order_email") {
        const result: SendResult = args["p_sent"]
          ? { ok: true, id: String(args["p_provider_message_id"]) }
          : { ok: false, error: String(args["p_error"]) };
        await options.outbox.complete(
          String(args["p_order_id"]),
          args["p_kind"] as OrderEmailKind,
          result,
        );
        return { data: null, error: null };
      }
      return { data: null, error: { message: "unknown rpc" } };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: options.ownedOrder ? { id: ORDER } : null,
            error: null,
          }),
        }),
      }),
    }),
  });
  const vars: Record<string, string | undefined> = {
    ORDER_EMAIL_FROM: options.from ?? "MIS <orders@example.test>",
    ...options.vars,
  };
  return {
    env: { get: (name) => vars[name], client, sender: options.sender },
    calls,
  };
}

const post = (
  body: unknown,
  token: string | null = "Bearer customer-access-token",
) =>
  new Request("https://fn.example/x", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: token } : {}),
    },
    body: JSON.stringify(body),
  });

describe("send-order-confirmation handler", () => {
  it("rejects missing auth and malformed ids", async () => {
    const { env } = fakeEnv({
      ownedOrder: true,
      outbox: fakeOutbox(),
      sender: vi.fn(),
    });
    expect(
      (await handleConfirmation(post({ order_id: ORDER }, null), env)).status,
    ).toBe(401);
    expect(
      (await handleConfirmation(post({ order_id: "nope" }), env)).status,
    ).toBe(400);
  });

  it("refuses orders the caller cannot read (RLS) without claiming anything", async () => {
    const outbox = fakeOutbox();
    const { env } = fakeEnv({ ownedOrder: false, outbox, sender: vi.fn() });
    const response = await handleConfirmation(post({ order_id: ORDER }), env);
    expect(response.status).toBe(404);
    expect(outbox.claim).not.toHaveBeenCalled();
  });

  it("sends once and reports duplicates on retry", async () => {
    const outbox = fakeOutbox();
    const sender = vi.fn(async (): Promise<SendResult> => ({
      ok: true,
      id: "re_1",
    }));
    const { env, calls } = fakeEnv({ ownedOrder: true, outbox, sender });
    const first = await handleConfirmation(post({ order_id: ORDER }), env);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ status: "sent" });
    const second = await handleConfirmation(post({ order_id: ORDER }), env);
    expect(await second.json()).toEqual({ status: "already_sent" });
    expect(sender).toHaveBeenCalledTimes(1);
    // Outbox calls run as service_role (no caller token), never with the customer's token.
    expect(calls.rpc.every(([auth]) => auth === null)).toBe(true);
  });

  it("returns 503 not_configured when the Resend secret is missing", async () => {
    const outbox = fakeOutbox();
    const { env } = fakeEnv({ ownedOrder: true, outbox, sender: null });
    const response = await handleConfirmation(post({ order_id: ORDER }), env);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "not_configured" });
    expect(outbox.job.status).toBe("pending");
  });
});

describe("ship-order handler", () => {
  it("passes the caller's token to mark_order_shipped and maps authorization errors", async () => {
    const outbox = fakeOutbox("shipped");
    const sender = vi.fn();
    const { env, calls } = fakeEnv({
      shipError: "not_authorized",
      outbox,
      sender,
    });
    const response = await handleShip(
      post({ order_id: ORDER, dispatched: true }),
      env,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ status: "not_authorized" });
    expect(calls.rpc[0]?.[0]).toBe("Bearer customer-access-token");
    expect(calls.rpc[0]?.[1]).toBe("mark_order_shipped");
    expect(outbox.claim).not.toHaveBeenCalled();
    expect(sender).not.toHaveBeenCalled();
  });

  it("sends dispatched=false unless the admin explicitly confirmed", async () => {
    const outbox = fakeOutbox("shipped");
    const { env, calls } = fakeEnv({
      shipError: "dispatch_not_confirmed",
      outbox,
      sender: vi.fn(),
    });
    const response = await handleShip(
      post({ order_id: ORDER, dispatched: "yes" }),
      env,
    );
    expect(response.status).toBe(400);
    expect(calls.rpc[0]?.[2]["p_dispatched"]).toBe(false);
  });

  it("marks shipped, reports an email failure, and retries without repeating the status change", async () => {
    const outbox = fakeOutbox("shipped", {
      shipped_at: "2026-12-16T09:30:00Z",
      tracking_number: "TRK-1",
    });
    const sender = vi
      .fn<(email: OutgoingEmail) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, error: "resend 500: down" })
      .mockResolvedValueOnce({ ok: true, id: "re_ship" });
    const { env } = fakeEnv({ outbox, sender });
    const body = {
      order_id: ORDER,
      dispatched: true,
      carrier: " Test Carrier ",
      tracking_number: "TRK-1",
    };

    const first = await handleShip(
      post(body, "Bearer admin-access-token"),
      env,
    );
    expect(first.status).toBe(207);
    expect(await first.json()).toMatchObject({
      status: "shipped",
      changed: true,
      email: "failed",
    });

    const retry = await handleShip(
      post(body, "Bearer admin-access-token"),
      env,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({
      status: "shipped",
      changed: false,
      email: "sent",
    });

    const again = await handleShip(
      post(body, "Bearer admin-access-token"),
      env,
    );
    expect(await again.json()).toMatchObject({
      changed: false,
      email: "already_sent",
    });
    expect(sender).toHaveBeenCalledTimes(2);
    expect(sender.mock.calls[1]?.[0].subject).toContain("is on its way");
    expect(sender.mock.calls[1]?.[0].idempotencyKey).toBe(
      `order-shipped/${ORDER}`,
    );
  });

  it("still records the shipment when email is not configured", async () => {
    const outbox = fakeOutbox("shipped");
    const { env } = fakeEnv({ outbox, sender: null });
    const response = await handleShip(
      post({ order_id: ORDER, dispatched: true }),
      env,
    );
    expect(response.status).toBe(207);
    expect(await response.json()).toMatchObject({
      status: "shipped",
      changed: true,
      email: "not_configured",
    });
  });
});

// ------------------------------------------------------------------ delivery, payment and survey

const TOKEN = "ab".repeat(32);

describe("pay on delivery, delivered and survey emails", () => {
  it("tells the customer the amount due in cash before delivery", () => {
    const confirmation = renderOrderEmail(payload());
    expect(confirmation.text).toContain("cash on delivery");
    expect(confirmation.text).toContain("12.500 LYD");
    const shipped = renderOrderEmail(
      payload({ kind: "shipped", locale: "ar" }),
    );
    expect(shipped.text).toContain("نقداً عند الاستلام");
  });

  it("acknowledges the cash collected in the delivered receipt", () => {
    const email = renderOrderEmail(
      payload({
        kind: "delivered",
        delivered_at: "2026-12-18T12:00:00Z",
        payment_status: "paid",
        amount_collected_lyd: "12.500",
      }),
    );
    expect(email.subject).toContain("delivered");
    expect(email.text).toContain("Payment received: 12.500 LYD");
    expect(email.text).toContain("2026-12-18 12:00 UTC");
    expect(email.text).not.toContain("to be confirmed");
  });

  it("links the survey with its token, in the customer's language", () => {
    const email = renderOrderEmail(
      payload({ kind: "survey", locale: "ar", survey_token: TOKEN }),
      { siteUrl: "https://shop.example/" },
    );
    expect(email.html).toContain('dir="rtl"');
    expect(email.html).toContain(
      `href="https://shop.example/survey?token=${TOKEN}"`,
    );
    expect(email.text).toContain("قيّم طلبك");
    expect(email.text).not.toContain("TEST-ONLY-0001");
  });

  it("uses the default site and refuses unsafe survey links", () => {
    expect(
      renderOrderEmail(payload({ kind: "survey", survey_token: TOKEN })).text,
    ).toContain(`https://masteris.ly/survey?token=${TOKEN}`);
    expect(() =>
      renderOrderEmail(payload({ kind: "survey", survey_token: "short" })),
    ).toThrow();
    expect(() =>
      renderOrderEmail(payload({ kind: "survey", survey_token: TOKEN }), {
        siteUrl: "javascript:alert(1)",
      }),
    ).toThrow();
  });

  it("does not send a survey before it is due", async () => {
    const sender = vi.fn<EmailSender>();
    const result = await sendOrderEmail(ORDER, "survey", {
      claim: async () => ({ state: "not_due" }),
      complete: vi.fn(),
      sender,
      from: "MIS <orders@example.test>",
    });
    expect(result.status).toBe("not_due");
    expect(sender).not.toHaveBeenCalled();
  });
});

describe("deliver-order handler", () => {
  it("passes the caller's token and both confirmations, then sends the receipt once", async () => {
    const outbox = fakeOutbox("delivered");
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_1" }));
    const { env, calls } = fakeEnv({ outbox, sender });
    const first = await handleDeliver(
      post(
        { order_id: ORDER, delivered: true, payment_collected: true },
        "Bearer admin-access-token",
      ),
      env,
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      status: "delivered",
      changed: true,
      email: "sent",
    });
    expect(calls.rpc[0]).toEqual([
      "Bearer admin-access-token",
      "mark_order_delivered",
      { p_order_id: ORDER, p_delivered: true, p_payment_collected: true },
    ]);
    expect(sender.mock.calls[0]?.[0].idempotencyKey).toBe(
      `order-delivered/${ORDER}`,
    );
    const retry = await handleDeliver(
      post({ order_id: ORDER, delivered: true, payment_collected: true }),
      env,
    );
    expect(await retry.json()).toMatchObject({
      changed: false,
      email: "already_sent",
    });
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it("sends false unless each box was explicitly confirmed", async () => {
    const { env, calls } = fakeEnv({
      outbox: fakeOutbox("delivered"),
      sender: vi.fn(),
      deliverError: "payment_not_confirmed",
    });
    const response = await handleDeliver(
      post({ order_id: ORDER, delivered: true, payment_collected: "yes" }),
      env,
    );
    expect(response.status).toBe(400);
    expect(calls.rpc[0]?.[2]).toMatchObject({ p_payment_collected: false });
  });

  it("maps authorization and state errors", async () => {
    for (const [code, status] of [
      ["not_authorized", 403],
      ["order_not_shipped", 409],
      ["order_not_found", 404],
      ["something else", 400],
    ] as const) {
      const { env } = fakeEnv({
        outbox: fakeOutbox("delivered"),
        sender: vi.fn(),
        deliverError: code,
      });
      const response = await handleDeliver(
        post({ order_id: ORDER, delivered: true, payment_collected: true }),
        env,
      );
      expect(response.status).toBe(status);
    }
  });
});

describe("dispatch-order-emails handler", () => {
  const SECRET = "s".repeat(40);
  const dispatch = (secret: string | null, body: unknown = {}) =>
    new Request("https://fn.example/dispatch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { "x-dispatch-secret": secret } : {}),
      },
      body: JSON.stringify(body),
    });

  it("is closed without a configured secret and rejects a wrong one", async () => {
    const outbox = fakeOutbox("survey", { survey_token: TOKEN });
    const sender = vi.fn<EmailSender>();
    const closed = fakeEnv({ outbox, sender });
    expect((await handleDispatch(dispatch(SECRET), closed.env)).status).toBe(
      503,
    );
    const open = fakeEnv({ outbox, sender, vars: { DISPATCH_SECRET: SECRET } });
    expect((await handleDispatch(dispatch(null), open.env)).status).toBe(401);
    expect(
      (await handleDispatch(dispatch(SECRET + "x"), open.env)).status,
    ).toBe(401);
    expect(open.calls.rpc).toHaveLength(0);
    expect(sender).not.toHaveBeenCalled();
  });

  it("sends every due job with the service client and the survey link", async () => {
    const outbox = fakeOutbox("survey", { survey_token: TOKEN });
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_2" }));
    const { env, calls } = fakeEnv({
      outbox,
      sender,
      vars: {
        DISPATCH_SECRET: SECRET,
        PUBLIC_SITE_URL: "https://shop.example",
      },
      dueJobs: [
        { order_id: ORDER, kind: "survey" },
        { order_id: ORDER, kind: "survey" },
      ],
    });
    const response = await handleDispatch(
      dispatch(SECRET, { limit: 500 }),
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      due: 2,
      results: { sent: 1, already_sent: 1 },
    });
    expect(calls.rpc[0]).toEqual([
      null,
      "claim_due_order_emails",
      { p_limit: 100 },
    ]);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender.mock.calls[0]?.[0].text).toContain(
      `https://shop.example/survey?token=${TOKEN}`,
    );
  });

  it("compares secrets exactly", () => {
    expect(secretsMatch("abc", "abc")).toBe(true);
    expect(secretsMatch("abd", "abc")).toBe(false);
    expect(secretsMatch("ab", "abc")).toBe(false);
    expect(secretsMatch("", "")).toBe(false);
  });
});

describe("cancellation and failed delivery", () => {
  it("renders the cancellation with a customer-friendly reason and no amount due", () => {
    const en = renderOrderEmail(
      payload({ kind: "cancelled", cancel_reason: "delivery_failed" }),
    );
    expect(en.subject).toContain("has been cancelled");
    expect(en.text).toContain("because we were unable to deliver it");
    expect(en.text).toContain("No payment has been taken");
    expect(en.text).not.toContain("cash on delivery");
    expect(en.text).not.toContain("to be confirmed");
    const ar = renderOrderEmail(
      payload({
        kind: "cancelled",
        locale: "ar",
        cancel_reason: "customer_request",
      }),
    );
    expect(ar.html).toContain('dir="rtl"');
    expect(ar.text).toContain("بناءً على طلبك");
  });

  it("tells the customer we will call to arrange a new delivery", () => {
    const email = renderOrderEmail(payload({ kind: "delivery_failed" }));
    expect(email.subject).toContain("couldn't deliver");
    expect(email.text).toContain("contact you on 0910000000");
    expect(email.text).toContain("cash on delivery");
  });

  it("cancel-order passes the caller's token and validates the reason", async () => {
    const outbox = fakeOutbox("cancelled");
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_c" }));
    const { env, calls } = fakeEnv({ outbox, sender });
    expect(
      (
        await handleCancel(
          post({ order_id: ORDER, reason: "bored", confirmed: true }),
          env,
        )
      ).status,
    ).toBe(400);
    expect(calls.rpc).toHaveLength(0);
    const response = await handleCancel(
      post(
        {
          order_id: ORDER,
          reason: "delivery_failed",
          confirmed: true,
          restock: true,
          note: " Nobody home ",
        },
        "Bearer admin-access-token",
      ),
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "cancelled",
      changed: true,
      restocked: true,
      email: "sent",
    });
    expect(calls.rpc[0]).toEqual([
      "Bearer admin-access-token",
      "cancel_order",
      {
        p_order_id: ORDER,
        p_reason: "delivery_failed",
        p_confirmed: true,
        p_restock: true,
        p_note: "Nobody home",
      },
    ]);
    expect(sender.mock.calls[0]?.[0].idempotencyKey).toBe(
      `order-cancelled/${ORDER}`,
    );
  });

  it("cancel-order sends confirmed=false unless explicitly true and maps errors", async () => {
    const { env, calls } = fakeEnv({
      outbox: fakeOutbox("cancelled"),
      sender: vi.fn(),
      deliverError: "order_already_delivered",
    });
    const response = await handleCancel(
      post({ order_id: ORDER, reason: "other", confirmed: "yes" }),
      env,
    );
    expect(response.status).toBe(409);
    expect(calls.rpc[0]?.[2]).toMatchObject({
      p_confirmed: false,
      p_restock: null,
    });
  });

  it("record-failed-delivery requires a whole expected count", async () => {
    const outbox = fakeOutbox("delivery_failed");
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_f" }));
    const { env, calls } = fakeEnv({ outbox, sender });
    expect(
      (
        await handleFailedDelivery(
          post({ order_id: ORDER, expected_attempts: "0" }),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleFailedDelivery(
          post({ order_id: ORDER, expected_attempts: -1 }),
          env,
        )
      ).status,
    ).toBe(400);
    const response = await handleFailedDelivery(
      post({ order_id: ORDER, expected_attempts: 0, note: "Phone off" }),
      env,
    );
    expect(await response.json()).toMatchObject({
      status: "delivery_failed",
      changed: true,
      delivery_attempts: 1,
      email: "sent",
    });
    expect(calls.rpc[0]?.[2]).toEqual({
      p_order_id: ORDER,
      p_expected_attempts: 0,
      p_note: "Phone off",
    });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StoreProvider } from "@/features/store/state";
import {
  monthName,
  renderReportEmail,
  sendReportEmail,
  trend,
  type ReportClaimResult,
  type ReportEmailPayload,
} from "../../supabase/functions/_shared/report-email.ts";
import { handleReportDispatch } from "../../supabase/functions/_shared/report-handler.ts";
import type {
  EmailSender,
  OutgoingEmail,
  SendResult,
} from "../../supabase/functions/_shared/order-email.ts";
import type {
  DbClient,
  HandlerEnv,
} from "../../supabase/functions/_shared/handler.ts";
import { ReportEmailPanel } from "@/features/reports/ReportEmailPanel";
import {
  parseRecipients,
  parseReportEmailSettings,
  type ReportEmailApi,
} from "@/features/reports/service";

// TEST ONLY data; nothing here talks to Supabase or Resend.

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const ID = "44444444-4444-4444-8444-444444444444";
const SECRET = "s".repeat(40);

const payload = (
  overrides: Partial<ReportEmailPayload> = {},
): ReportEmailPayload => ({
  email_id: ID,
  period_start: "2026-11-01",
  period_end: "2026-11-30",
  manual: false,
  recipients: ["owner@example.test", "second@example.test"],
  attempt: 1,
  report: {
    sales: {
      orders: 4,
      orders_prev: 2,
      value: "120.000",
      value_prev: "100.000",
      collected: "60.000",
      collected_prev: 0,
      average: "30.000",
      average_prev: "50.000",
      items: 9,
      delivered: 2,
      cancelled: 1,
      cancel_reasons: { customer_request: 1 },
      failed_deliveries: 0,
      open_now: { placed: 1, shipped: 1 },
    },
    products: {
      top_value: [{ name_en: "TEST <Drill>", quantity: 3, value: "90.000" }],
      low_stock: 1,
      out_of_stock: 1,
      stock_alerts: [
        {
          sku: "TEST-1",
          name_en: "TEST gloves",
          available: 0,
          status: "out_of_stock",
        },
      ],
    },
    customers: {
      buyers: 3,
      new_buyers: 2,
      returning_buyers: 1,
      top_customers: [
        {
          name: "TEST Buyer",
          company: "TEST Co",
          email: "secret-buyer@example.test",
          orders: 2,
          value: "80.000",
        },
      ],
      quotes: { received: 5, won: 3, lost: 1, waiting_now: 2 },
      survey: { answers: 2, average: "4.50" },
      reviews: { waiting_now: 1 },
    },
    searches: {
      total: 40,
      no_results: 6,
      top_no_results: [{ query: "hydraulic <jack>", searches: 4 }],
    },
  },
  ...overrides,
});

describe("renderReportEmail", () => {
  it("summarizes the month with comparisons, escaped, without customer emails", () => {
    const email = renderReportEmail(payload(), {
      siteUrl: "https://shop.example/",
    });
    expect(email.subject).toBe("MIS monthly report — November 2026");
    expect(email.text).toContain("- Orders: 4 (▲ +100% vs previous month)");
    expect(email.text).toContain(
      "- Order value: 120.000 LYD (▲ +20% vs previous month)",
    );
    expect(email.text).toContain("- Cash collected: 60.000 LYD\n");
    expect(email.text).toContain(
      "- Average order: 30.000 LYD (▼ -40% vs previous month)",
    );
    expect(email.text).toContain("- Cancelled: 1 (customer request: 1)");
    expect(email.text).toContain("- To do now: 1 to ship, 1 out for delivery");
    expect(email.text).toContain("won 3, lost 1, win rate 75%");
    expect(email.text).toContain('Not found: "hydraulic <jack>" (4×)');
    expect(email.text).toContain("TEST gloves: 0 available (OUT)");
    expect(email.html).toContain("TEST &lt;Drill&gt;");
    expect(email.html).not.toContain("<Drill>");
    expect(email.html).toContain("hydraulic &lt;jack&gt;");
    expect(email.html).toContain('href="https://shop.example/admin"');
    expect(email.html + email.text).not.toContain("secret-buyer@example.test");
  });

  it("marks a report sent on request and handles an empty month", () => {
    const email = renderReportEmail(payload({ manual: true, report: {} }));
    expect(email.subject).toBe(
      "MIS monthly report — November 2026 (sent on request)",
    );
    expect(email.text).toContain("- Orders: 0\n");
    expect(email.text).toContain("- Average order: —");
    expect(email.html).toContain("https://masteris.ly/admin");
  });

  it("formats trends and month names", () => {
    expect(trend(5, 0)).toBe("");
    expect(trend(5, null)).toBe("");
    expect(trend(5, 5)).toBe("0% vs previous month");
    expect(monthName("2027-01-01")).toBe("January 2027");
  });
});

function outbox() {
  const job = { status: "pending" };
  const claim = vi.fn(async (): Promise<ReportClaimResult> => {
    if (job.status === "sent") return { state: "already_sent" };
    if (job.status === "sending") return { state: "in_progress" };
    job.status = "sending";
    return { state: "claimed", email: payload() };
  });
  const complete = vi.fn(async (_id: string, r: SendResult) => {
    job.status = r.ok ? "sent" : "failed";
  });
  return { job, claim, complete };
}

describe("sendReportEmail", () => {
  it("sends once to every recipient with an idempotency key", async () => {
    const box = outbox();
    const sent: OutgoingEmail[] = [];
    const sender = vi.fn<EmailSender>(async (e) => {
      sent.push(e);
      return { ok: true, id: "re_1" };
    });
    const deps = {
      ...box,
      sender,
      from: "MIS <orders@masteris.ly>",
      replyTo: "contact@masteris.ly",
    };
    expect(await sendReportEmail(ID, deps)).toEqual({ status: "sent" });
    expect(await sendReportEmail(ID, deps)).toEqual({ status: "already_sent" });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sent[0]!.to).toEqual(["owner@example.test", "second@example.test"]);
    expect(sent[0]!.idempotencyKey).toBe(`report-monthly/${ID}`);
  });

  it("does not claim without a sender", async () => {
    const box = outbox();
    expect(
      await sendReportEmail(ID, { ...box, sender: null, from: "x" }),
    ).toEqual({
      status: "not_configured",
    });
    expect(box.claim).not.toHaveBeenCalled();
  });
});

describe("handleReportDispatch", () => {
  function env(vars: Record<string, string>, sender: EmailSender | null) {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const box = outbox();
    const client = (): DbClient => ({
      rpc: async (fn, args) => {
        calls.push([fn, args]);
        if (fn === "queue_monthly_report") return { data: 1, error: null };
        if (fn === "claim_due_report_emails")
          return { data: [{ email_id: ID }], error: null };
        if (fn === "claim_report_email")
          return { data: await box.claim(), error: null };
        if (fn === "complete_report_email") {
          await box.complete(ID, {
            ok: args["p_sent"] === true,
            id: "re_1",
          } as SendResult);
          return { data: null, error: null };
        }
        return { data: null, error: { message: "unexpected" } };
      },
      from: () => {
        throw new Error("not used");
      },
    });
    const e: HandlerEnv = {
      get: (n) =>
        ({ ORDER_EMAIL_FROM: "MIS <orders@masteris.ly>", ...vars })[n],
      client,
      sender,
    };
    return { env: e, calls };
  }
  const post = (secret: string | null) =>
    new Request("https://fn.example/dispatch-report-emails", {
      method: "POST",
      headers: secret ? { "x-dispatch-secret": secret } : {},
    });

  it("is closed without the right secret", async () => {
    const sender = vi.fn<EmailSender>();
    expect(
      (await handleReportDispatch(post(SECRET), env({}, sender).env)).status,
    ).toBe(503);
    const open = env({ DISPATCH_SECRET: SECRET }, sender);
    expect((await handleReportDispatch(post("wrong"), open.env)).status).toBe(
      401,
    );
    expect(open.calls).toHaveLength(0);
  });

  it("queues and sends due reports", async () => {
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_1" }));
    const { env: e, calls } = env({ DISPATCH_SECRET: SECRET }, sender);
    const response = await handleReportDispatch(post(SECRET), e);
    expect(await response.json()).toEqual({
      status: "ok",
      queued: 1,
      due: 1,
      results: { sent: 1 },
    });
    expect(calls.map(([fn]) => fn)).toEqual([
      "queue_monthly_report",
      "claim_due_report_emails",
      "claim_report_email",
      "complete_report_email",
    ]);
  });
});

describe("ReportEmailPanel", () => {
  const settings = parseReportEmailSettings({
    enabled: false,
    recipients: [],
    recent: [
      {
        id: "r1",
        period_start: "2026-11-01",
        manual: true,
        status: "sent",
        recipients: ["a@x.test"],
        created_at: "2026-12-02T10:00:00Z",
        sent_at: "2026-12-02T10:41:00Z",
        attempts: 1,
      },
    ],
  });

  function renderPanel(api: ReportEmailApi) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    return render(
      <QueryClientProvider client={client}>
        <StoreProvider>
          <ReportEmailPanel api={api} />
        </StoreProvider>
      </QueryClientProvider>,
    );
  }

  it("parses recipients like the database", () => {
    expect(parseRecipients(" A@X.test, a@x.test;\nb@y.test ")).toEqual([
      "a@x.test",
      "b@y.test",
    ]);
  });

  it("saves the switch and recipients, and can send now", async () => {
    const api: ReportEmailApi = {
      settings: vi.fn(async () => settings),
      save: vi.fn(async () => {}),
      sendNow: vi.fn(async () => {}),
    };
    renderPanel(api);
    expect(await screen.findByText(/Monthly report email/)).toBeTruthy();
    expect(screen.getByText("2026-11 (sent on request)")).toBeTruthy();
    const send = screen.getByRole("button", {
      name: "Send last month's report now",
    });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Send the monthly report"));
    fireEvent.change(screen.getByLabelText(/Email addresses/), {
      target: { value: "Owner@Example.test, second@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(true, [
        "owner@example.test",
        "second@example.test",
      ]),
    );
  });

  it("explains refusals from the server", async () => {
    const api: ReportEmailApi = {
      settings: vi.fn(async () => ({
        ...settings,
        enabled: true,
        recipients: ["a@x.test"],
      })),
      save: vi.fn(async () => {}),
      sendNow: vi.fn(async () => {
        throw new Error("too_many_requests");
      }),
    };
    renderPanel(api);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Send last month's report now",
      }),
    );
    expect(
      await screen.findByText("Already sent 3 times this hour. Try later."),
    ).toBeTruthy();
    expect(screen.getByText(/ON — to a@x.test/)).toBeTruthy();
  });
});

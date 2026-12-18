// dispatch-report-emails: POST with header x-dispatch-secret (pg_cron, hourly). Queues last
// month's report when due (queue_monthly_report decides) and sends every due report email.
// Same DISPATCH_SECRET as the other dispatchers; deployed with verify_jwt = false.

import { createResendSender } from "./order-email.ts";
import { secretsMatch, type HandlerEnv } from "./handler.ts";
import { sendReportEmail, type ReportClaimResult } from "./report-email.ts";

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleReportDispatch(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  if (request.method !== "POST")
    return json(405, { status: "method_not_allowed" });
  const expected = env.get("DISPATCH_SECRET") ?? "";
  const given = request.headers.get("x-dispatch-secret") ?? "";
  if (expected.length < 32) return json(503, { status: "not_configured" });
  if (!secretsMatch(given, expected))
    return json(401, { status: "unauthorized" });
  const apiKey = env.get("RESEND_API_KEY");
  const baseUrl = env.get("RESEND_API_URL");
  const sender =
    env.sender !== undefined
      ? env.sender
      : apiKey
        ? createResendSender({ apiKey, ...(baseUrl ? { baseUrl } : {}) })
        : null;
  const from = env.get("ORDER_EMAIL_FROM");
  if (!sender || !from)
    return json(200, { status: "not_configured", queued: 0, due: 0 });
  const service = env.client(null);
  try {
    const queued = await service.rpc("queue_monthly_report", {});
    if (queued.error) throw new Error(queued.error.message);
    const due = await service.rpc("claim_due_report_emails", { p_limit: 5 });
    if (due.error) throw new Error(due.error.message);
    const jobs = Array.isArray(due.data)
      ? (due.data as Array<{ email_id: string }>)
      : [];
    const deps = {
      claim: async (id: string) => {
        const { data, error } = await service.rpc("claim_report_email", {
          p_email_id: id,
        });
        if (error) throw new Error(`claim failed: ${error.message}`);
        return data as ReportClaimResult;
      },
      complete: async (
        id: string,
        outcome: { ok: true; id: string } | { ok: false; error: string },
      ) => {
        const { error } = await service.rpc("complete_report_email", {
          p_email_id: id,
          p_sent: outcome.ok,
          p_provider_message_id: outcome.ok ? outcome.id : null,
          p_error: outcome.ok ? null : outcome.error,
        });
        if (error) throw new Error(`complete failed: ${error.message}`);
      },
      sender,
      from,
      replyTo: env.get("ORDER_EMAIL_REPLY_TO"),
      siteUrl: env.get("PUBLIC_SITE_URL"),
    };
    const results: Partial<Record<string, number>> = {};
    for (const job of jobs) {
      let status: string;
      try {
        status = (await sendReportEmail(job.email_id, deps)).status;
      } catch {
        status = "error";
      }
      results[status] = (results[status] ?? 0) + 1;
    }
    return json(200, {
      status: "ok",
      queued: Number(queued.data) || 0,
      due: jobs.length,
      results,
    });
  } catch (error) {
    console.error(
      "report dispatch failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

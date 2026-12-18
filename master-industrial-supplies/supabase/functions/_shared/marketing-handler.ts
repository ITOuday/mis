// Request handling for the marketing Edge Functions. Runtime-neutral (Vitest exercises it).
//
//   dispatch-marketing-emails  POST, header x-dispatch-secret (pg_cron, hourly). Queues win-back
//                              emails (queue_winback_emails decides if anything is due) and sends
//                              every due job. Same DISPATCH_SECRET as dispatch-order-emails.
//   marketing-unsubscribe      POST ?token=<64 hex> (RFC 8058 one-click from mail apps) or a JSON
//                              body {token}. No sign-in: the unguessable token is the proof.
// Both are deployed with verify_jwt = false.

import { createResendSender } from "./order-email.ts";
import { secretsMatch, type HandlerEnv } from "./handler.ts";
import {
  sendMarketingEmail,
  type MarketingClaimResult,
  type MarketingEmailDeps,
} from "./marketing-email.ts";

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function marketingDeps(env: HandlerEnv): MarketingEmailDeps {
  const service = env.client(null);
  const apiKey = env.get("RESEND_API_KEY");
  const baseUrl = env.get("RESEND_API_URL");
  const sender =
    env.sender !== undefined
      ? env.sender
      : apiKey
        ? createResendSender({ apiKey, ...(baseUrl ? { baseUrl } : {}) })
        : null;
  const supabaseUrl = env.get("SUPABASE_URL");
  return {
    claim: async (id) => {
      const { data, error } = await service.rpc("claim_marketing_email", {
        p_email_id: id,
      });
      if (error) throw new Error(`claim failed: ${error.message}`);
      return data as MarketingClaimResult;
    },
    complete: async (id, outcome) => {
      const { error } = await service.rpc("complete_marketing_email", {
        p_email_id: id,
        p_sent: outcome.ok,
        p_provider_message_id: outcome.ok ? outcome.id : null,
        p_error: outcome.ok ? null : outcome.error,
      });
      if (error) throw new Error(`complete failed: ${error.message}`);
    },
    sender,
    from: env.get("ORDER_EMAIL_FROM"),
    replyTo: env.get("ORDER_EMAIL_REPLY_TO"),
    siteUrl: env.get("PUBLIC_SITE_URL"),
    unsubscribeEndpoint: supabaseUrl
      ? `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/marketing-unsubscribe`
      : undefined,
  };
}

export async function handleMarketingDispatch(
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
  let limit = 25;
  try {
    const body = (await request.json()) as Record<string, unknown> | null;
    const requested = Number(body?.["limit"] ?? 25);
    if (Number.isInteger(requested))
      limit = Math.min(Math.max(requested, 1), 100);
  } catch {
    // No body: defaults apply.
  }
  const deps = marketingDeps(env);
  // Without a sender nothing is queued either, so the daily cap and the 6-month rule are not
  // used up by emails that cannot go out.
  if (!deps.sender || !deps.from)
    return json(200, { status: "not_configured", queued: 0, due: 0 });
  try {
    const service = env.client(null);
    const queued = await service.rpc("queue_winback_emails", {
      p_limit: limit,
    });
    if (queued.error) throw new Error(queued.error.message);
    const due = await service.rpc("claim_due_marketing_emails", {
      p_limit: limit,
    });
    if (due.error) throw new Error(due.error.message);
    const jobs = Array.isArray(due.data)
      ? (due.data as Array<{ email_id: string }>)
      : [];
    const results: Partial<Record<string, number>> = {};
    for (const job of jobs) {
      let status: string;
      try {
        status = (await sendMarketingEmail(job.email_id, deps)).status;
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
      "marketing dispatch failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

const tokenPattern = /^[0-9a-f]{64}$/;

export async function handleUnsubscribe(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  if (request.method !== "POST")
    return json(405, { status: "method_not_allowed" });
  let token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) {
    try {
      const body = (await request.json()) as Record<string, unknown> | null;
      token = typeof body?.["token"] === "string" ? body["token"] : "";
    } catch {
      token = "";
    }
  }
  if (!tokenPattern.test(token)) return json(400, { status: "invalid_token" });
  try {
    const { data, error } = await env
      .client(null)
      .rpc("unsubscribe_marketing", { p_token: token });
    if (error) throw new Error(error.message);
    const state = String((data as Record<string, unknown> | null)?.["state"]);
    if (state === "not_found") return json(404, { status: "not_found" });
    return json(200, { status: "unsubscribed" });
  } catch (error) {
    console.error(
      "unsubscribe failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

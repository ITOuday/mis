// Request handling shared by the order Edge Functions. Runtime-neutral: the Supabase client
// factory and environment are injected, so Vitest can exercise authorization and retries.

import {
  createResendSender,
  httpStatusFor,
  sendOrderEmail,
  type ClaimResult,
  type EmailSender,
  type OrderEmailKind,
} from "./order-email.ts";
import { sendQuoteEmail, type QuoteClaimResult } from "./quote-email.ts";

type RpcResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};
type SelectResult = { data: unknown; error: { message: string } | null };

export type DbClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => { maybeSingle: () => PromiseLike<SelectResult> };
    };
  };
};

export type HandlerEnv = {
  get: (name: string) => string | undefined;
  /** Builds a client acting as the caller (their JWT) or, without a token, as service_role. */
  client: (authorization: string | null) => DbClient;
  sender?: EmailSender | null;
};

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  // x-dispatch-secret is deliberately not allowed: the dispatcher is called server-to-server only.
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function emailDeps(env: HandlerEnv) {
  const service = env.client(null);
  const apiKey = env.get("RESEND_API_KEY");
  const baseUrl = env.get("RESEND_API_URL");
  const sender =
    env.sender !== undefined
      ? env.sender
      : apiKey
        ? createResendSender({ apiKey, ...(baseUrl ? { baseUrl } : {}) })
        : null;
  return {
    claim: async (id: string, kind: OrderEmailKind) => {
      const { data, error } = await service.rpc("claim_order_email", {
        p_order_id: id,
        p_kind: kind,
      });
      if (error) throw new Error(`claim failed: ${error.message}`);
      return data as ClaimResult;
    },
    complete: async (
      id: string,
      kind: OrderEmailKind,
      outcome: { ok: true; id: string } | { ok: false; error: string },
    ) => {
      const { error } = await service.rpc("complete_order_email", {
        p_order_id: id,
        p_kind: kind,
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
  };
}

async function readBody(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function preflight(request: Request): Response | string {
  if (request.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST")
    return json(405, { status: "method_not_allowed" });
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ") || authorization.length < 20) {
    return json(401, { status: "unauthorized" });
  }
  return authorization;
}

/** POST {order_id}: send the order confirmation. The caller must be able to read the order (RLS). */
export async function handleConfirmation(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  const auth = preflight(request);
  if (auth instanceof Response) return auth;
  const body = await readBody(request);
  const orderId = body?.["order_id"];
  if (typeof orderId !== "string" || !uuidPattern.test(orderId)) {
    return json(400, { status: "invalid_request" });
  }
  try {
    const { data, error } = await env
      .client(auth)
      .from("orders")
      .select("id")
      .eq("id", orderId)
      .maybeSingle();
    if (error) return json(401, { status: "unauthorized" });
    if (!data) return json(404, { status: "not_found" });
    const result = await sendOrderEmail(
      orderId,
      "confirmation",
      emailDeps(env),
    );
    return json(httpStatusFor[result.status], { status: result.status });
  } catch (error) {
    console.error(
      "order confirmation failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

const shipErrors: Record<string, number> = {
  not_authenticated: 401,
  not_authorized: 403,
  dispatch_not_confirmed: 400,
  invalid_shipping: 400,
  invalid_request: 400,
  order_not_found: 404,
  customer_email_missing: 409,
};

/**
 * POST {order_id, dispatched: true, carrier?, tracking_number?, tracking_url?}
 * Marks the order shipped as the caller (public.mark_order_shipped checks the admin role in the
 * database) and then sends the shipped notice. A retry after a failed email re-runs both steps
 * safely: the status change is idempotent and the email is claimed at most once.
 */
export async function handleShip(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  const auth = preflight(request);
  if (auth instanceof Response) return auth;
  const body = await readBody(request);
  const orderId = body?.["order_id"];
  if (typeof orderId !== "string" || !uuidPattern.test(orderId)) {
    return json(400, { status: "invalid_request" });
  }
  const optional = (key: string) => {
    const value = body?.[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  try {
    const { data, error } = await env.client(auth).rpc("mark_order_shipped", {
      p_order_id: orderId,
      p_dispatched: body?.["dispatched"] === true,
      p_carrier: optional("carrier"),
      p_tracking_number: optional("tracking_number"),
      p_tracking_url: optional("tracking_url"),
    });
    if (error) {
      const code = error.message in shipErrors ? error.message : "error";
      return json(shipErrors[code] ?? 400, { status: code });
    }
    const shipped = (data ?? {}) as Record<string, unknown>;
    const email = await sendOrderEmail(orderId, "shipped", emailDeps(env));
    return json(
      email.status === "sent" || email.status === "already_sent" ? 200 : 207,
      {
        status: "shipped",
        changed: shipped["changed"] === true,
        shipped_at: shipped["shipped_at"] ?? null,
        email: email.status,
      },
    );
  } catch (error) {
    console.error(
      "mark shipped failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

const deliverErrors: Record<string, number> = {
  not_authenticated: 401,
  not_authorized: 403,
  delivery_not_confirmed: 400,
  payment_not_confirmed: 400,
  invalid_request: 400,
  order_not_found: 404,
  order_not_shipped: 409,
  customer_email_missing: 409,
};

/**
 * POST {order_id, delivered: true, payment_collected: true}
 * Records delivery and the cash collected as the caller (public.mark_order_delivered checks the
 * admin role in the database), then sends the delivered receipt. The satisfaction survey is queued
 * by the same database call and sent later by the dispatcher. Safe to retry.
 */
export async function handleDeliver(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  const auth = preflight(request);
  if (auth instanceof Response) return auth;
  const body = await readBody(request);
  const orderId = body?.["order_id"];
  if (typeof orderId !== "string" || !uuidPattern.test(orderId)) {
    return json(400, { status: "invalid_request" });
  }
  try {
    const { data, error } = await env.client(auth).rpc("mark_order_delivered", {
      p_order_id: orderId,
      p_delivered: body?.["delivered"] === true,
      p_payment_collected: body?.["payment_collected"] === true,
    });
    if (error) {
      const code = error.message in deliverErrors ? error.message : "error";
      return json(deliverErrors[code] ?? 400, { status: code });
    }
    const delivered = (data ?? {}) as Record<string, unknown>;
    const email = await sendOrderEmail(orderId, "delivered", emailDeps(env));
    return json(
      email.status === "sent" || email.status === "already_sent" ? 200 : 207,
      {
        status: "delivered",
        changed: delivered["changed"] === true,
        delivered_at: delivered["delivered_at"] ?? null,
        email: email.status,
      },
    );
  } catch (error) {
    console.error(
      "mark delivered failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

/** Length-independent comparison that does not stop at the first differing character. */
export function secretsMatch(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0 && b.length > 0;
}

/**
 * POST with header x-dispatch-secret: sends every email job that is due (pending or failed with
 * attempts left, send_after reached), up to `limit`. Called on a schedule (pg_cron + pg_net) so the
 * satisfaction survey goes out after its delay, and so failed emails are retried automatically.
 * The secret is an Edge Function secret (DISPATCH_SECRET); without it the endpoint is closed.
 */
export async function handleDispatch(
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
  const body = await readBody(request);
  const requested = Number(body?.["limit"] ?? 25);
  const limit = Number.isInteger(requested)
    ? Math.min(Math.max(requested, 1), 100)
    : 25;
  try {
    const { data, error } = await env
      .client(null)
      .rpc("claim_due_order_emails", { p_limit: limit });
    if (error) throw new Error(error.message);
    const jobs = Array.isArray(data)
      ? (data as Array<{ order_id: string; kind: OrderEmailKind }>)
      : [];
    const deps = emailDeps(env);
    const results: Partial<Record<string, number>> = {};
    for (const job of jobs) {
      let status: string;
      try {
        status = (await sendOrderEmail(job.order_id, job.kind, deps)).status;
      } catch {
        status = "error";
      }
      results[status] = (results[status] ?? 0) + 1;
    }
    return json(200, { status: "ok", due: jobs.length, results });
  } catch (error) {
    console.error(
      "dispatch failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

const orderActionErrors: Record<string, number> = {
  not_authenticated: 401,
  not_authorized: 403,
  invalid_request: 400,
  invalid_note: 400,
  note_required: 400,
  cancel_not_confirmed: 400,
  restock_not_specified: 400,
  order_not_found: 404,
  order_not_shipped: 409,
  order_cancelled: 409,
  order_already_delivered: 409,
  customer_email_missing: 409,
};
const cancelReasons = new Set([
  "customer_request",
  "delivery_failed",
  "out_of_stock",
  "other",
]);

/** Runs an admin order RPC as the caller, then sends the email it queued (if any). */
async function adminOrderAction(
  request: Request,
  env: HandlerEnv,
  options: {
    label: string;
    rpc: string;
    args: (
      body: Record<string, unknown>,
      orderId: string,
    ) => Record<string, unknown> | null;
    email: OrderEmailKind;
    status: string;
    fields: string[];
  },
): Promise<Response> {
  const auth = preflight(request);
  if (auth instanceof Response) return auth;
  const body = await readBody(request);
  const orderId = body?.["order_id"];
  if (!body || typeof orderId !== "string" || !uuidPattern.test(orderId)) {
    return json(400, { status: "invalid_request" });
  }
  const args = options.args(body, orderId);
  if (!args) return json(400, { status: "invalid_request" });
  try {
    const { data, error } = await env.client(auth).rpc(options.rpc, args);
    if (error) {
      const code = error.message in orderActionErrors ? error.message : "error";
      return json(orderActionErrors[code] ?? 400, { status: code });
    }
    const result = (data ?? {}) as Record<string, unknown>;
    const email = await sendOrderEmail(orderId, options.email, emailDeps(env));
    const extra: Record<string, unknown> = {};
    for (const field of options.fields) extra[field] = result[field] ?? null;
    return json(
      email.status === "sent" || email.status === "already_sent" ? 200 : 207,
      {
        status: options.status,
        changed: result["changed"] === true,
        ...extra,
        email: email.status,
      },
    );
  } catch (error) {
    console.error(
      `${options.label} failed:`,
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

const noteFrom = (body: Record<string, unknown>) => {
  const note = body["note"];
  return typeof note === "string" && note.trim() ? note.trim() : null;
};

/**
 * POST {order_id, reason, confirmed: true, restock?: boolean, note?}
 * Cancels the order as the caller (public.cancel_order checks the admin role, releases or
 * returns stock and queues the cancellation email), then sends that email. Safe to retry.
 */
export function handleCancel(request: Request, env: HandlerEnv) {
  return adminOrderAction(request, env, {
    label: "cancel order",
    rpc: "cancel_order",
    args: (body, orderId) => {
      const reason = body["reason"];
      if (typeof reason !== "string" || !cancelReasons.has(reason)) return null;
      const restock = body["restock"];
      return {
        p_order_id: orderId,
        p_reason: reason,
        p_confirmed: body["confirmed"] === true,
        p_restock: typeof restock === "boolean" ? restock : null,
        p_note: noteFrom(body),
      };
    },
    email: "cancelled",
    status: "cancelled",
    fields: ["cancelled_at", "restocked"],
  });
}

/**
 * POST {order_id, expected_attempts, note?}
 * Records a failed delivery attempt as the caller (public.record_failed_delivery checks the admin
 * role; expected_attempts makes a retry harmless) and sends the customer the one-time
 * "we couldn't deliver" email.
 */
export function handleFailedDelivery(request: Request, env: HandlerEnv) {
  return adminOrderAction(request, env, {
    label: "record failed delivery",
    rpc: "record_failed_delivery",
    args: (body, orderId) => {
      const expected = body["expected_attempts"];
      if (
        typeof expected !== "number" ||
        !Number.isInteger(expected) ||
        expected < 0
      )
        return null;
      return {
        p_order_id: orderId,
        p_expected_attempts: expected,
        p_note: noteFrom(body),
      };
    },
    email: "delivery_failed",
    status: "delivery_failed",
    fields: ["delivery_attempts", "last_delivery_attempt_at"],
  });
}

const quoteErrors: Record<string, number> = {
  not_authenticated: 401,
  not_authorized: 403,
  quote_not_found: 404,
  quote_closed: 409,
};

/**
 * POST {quote_id}: marks a quote request "in review" as the caller (public.review_quote_request
 * checks the admin role in the database) and sends the "being handled" email once. A repeat call
 * changes nothing and only retries an email that has not been sent.
 */
export async function handleQuoteReview(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  const auth = preflight(request);
  if (auth instanceof Response) return auth;
  const body = await readBody(request);
  const quoteId = body?.["quote_id"];
  if (typeof quoteId !== "string" || !uuidPattern.test(quoteId)) {
    return json(400, { status: "invalid_request" });
  }
  try {
    const { data, error } = await env
      .client(auth)
      .rpc("review_quote_request", { p_quote_id: quoteId });
    if (error) {
      const code = error.message in quoteErrors ? error.message : "error";
      return json(quoteErrors[code] ?? 400, { status: code });
    }
    const review = (data ?? {}) as Record<string, unknown>;
    const deps = emailDeps(env);
    const service = env.client(null);
    const email = await sendQuoteEmail(quoteId, {
      claim: async (id) => {
        const { data: claim, error: claimError } = await service.rpc(
          "claim_quote_email",
          { p_quote_id: id },
        );
        if (claimError) throw new Error(`claim failed: ${claimError.message}`);
        return claim as QuoteClaimResult;
      },
      complete: async (id, outcome) => {
        const { error: completeError } = await service.rpc(
          "complete_quote_email",
          {
            p_quote_id: id,
            p_sent: outcome.ok,
            p_provider_message_id: outcome.ok ? outcome.id : null,
            p_error: outcome.ok ? null : outcome.error,
          },
        );
        if (completeError)
          throw new Error(`complete failed: ${completeError.message}`);
      },
      sender: deps.sender,
      from: deps.from,
      replyTo: deps.replyTo,
      siteUrl: deps.siteUrl,
    });
    return json(
      email.status === "sent" || email.status === "already_sent" ? 200 : 207,
      {
        status:
          typeof review["status"] === "string" ? review["status"] : "in_review",
        changed: review["changed"] === true,
        email: email.status,
      },
    );
  } catch (error) {
    console.error(
      "review quote failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

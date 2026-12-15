// Request handling shared by the two order Edge Functions. Runtime-neutral: the Supabase client
// factory and environment are injected, so Vitest can exercise authorization and retries.

import {
  createResendSender,
  httpStatusFor,
  sendOrderEmail,
  type ClaimResult,
  type EmailSender,
  type OrderEmailKind,
} from "./order-email.ts";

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

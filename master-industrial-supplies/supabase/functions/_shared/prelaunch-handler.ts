// Request handling for the prelaunch-email Edge Function. Runtime-neutral (Vitest exercises it).
//
//   prelaunch-email  POST {signup_id}. Called by the pre-launch page right after a sign-up, with
//                    no sign-in (verify_jwt = false; the site is public before launch). Sends the
//                    thank-you email of that sign-up only: claim_prelaunch_email (service_role)
//                    allows one email per sign-up, to the address given there, within 2 days.
//                    The sign-up id is random and only returned to the person who signed up.

import { createResendSender } from "./order-email.ts";
import { corsHeaders, type HandlerEnv } from "./handler.ts";
import {
  sendPrelaunchEmail,
  type PrelaunchClaimResult,
  type PrelaunchEmailDeps,
} from "./prelaunch-email.ts";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function prelaunchDeps(env: HandlerEnv): PrelaunchEmailDeps {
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
      const { data, error } = await service.rpc("claim_prelaunch_email", {
        p_signup_id: id,
      });
      if (error) throw new Error(`claim failed: ${error.message}`);
      return data as PrelaunchClaimResult;
    },
    complete: async (id, outcome) => {
      const { error } = await service.rpc("complete_prelaunch_email", {
        p_signup_id: id,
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

const statusCodes: Record<string, number> = {
  sent: 200,
  already_sent: 200,
  skipped: 200,
  in_progress: 202,
  not_found: 404,
  gave_up: 410,
  failed: 502,
  not_configured: 503,
};

export async function handlePrelaunchEmail(
  request: Request,
  env: HandlerEnv,
): Promise<Response> {
  if (request.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST")
    return json(405, { status: "method_not_allowed" });
  let signupId: unknown;
  try {
    const body = (await request.json()) as Record<string, unknown> | null;
    signupId = body?.["signup_id"];
  } catch {
    signupId = undefined;
  }
  if (typeof signupId !== "string" || !uuidPattern.test(signupId))
    return json(400, { status: "invalid_request" });
  try {
    const { status } = await sendPrelaunchEmail(signupId, prelaunchDeps(env));
    return json(statusCodes[status] ?? 500, { status });
  } catch (error) {
    console.error(
      "prelaunch email failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return json(500, { status: "error" });
  }
}

// Deno wiring for the order Edge Functions: environment and Supabase clients.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// RESEND_API_KEY, ORDER_EMAIL_FROM and optional ORDER_EMAIL_REPLY_TO are Edge Function secrets
// (Supabase Dashboard → Edge Functions → Secrets). They are never sent to the browser.
import { createClient } from "npm:@supabase/supabase-js@2";
import type { DbClient, HandlerEnv } from "./handler.ts";

export function denoEnv(): HandlerEnv {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  return {
    get: (name) => Deno.env.get(name),
    client: (authorization) =>
      (authorization
        ? createClient(url, anonKey, {
            ...options,
            global: { headers: { Authorization: authorization } },
          })
        : createClient(url, serviceKey, options)) as unknown as DbClient,
  };
}

// POST { "order_id", "expected_attempts", "note"? } with an admin's access token. The database
// (public.record_failed_delivery) enforces the admin role and counts the attempt; the customer
// gets one "we couldn't deliver" email. Safe to retry. See ../_shared/handler.ts.
import { handleFailedDelivery } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleFailedDelivery(request, env));

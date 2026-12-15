// POST { "order_id", "delivered": true, "payment_collected": true } with an admin's access token.
// The database (public.mark_order_delivered) enforces the admin role, records the cash collected,
// and queues the delivered receipt and the satisfaction survey. Safe to retry.
// See ../_shared/handler.ts.
import { handleDeliver } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleDeliver(request, env));

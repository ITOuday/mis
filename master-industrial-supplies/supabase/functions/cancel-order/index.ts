// POST { "order_id", "reason", "confirmed": true, "restock"?: boolean, "note"? } with an admin's
// access token. The database (public.cancel_order) enforces the admin role, releases or returns
// stock and queues the cancellation email, which is sent once. Safe to retry.
// See ../_shared/handler.ts.
import { handleCancel } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleCancel(request, env));

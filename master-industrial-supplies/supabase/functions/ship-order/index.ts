// POST { "order_id", "dispatched": true, "carrier"?, "tracking_number"?, "tracking_url"? } with an
// admin's access token. The database (public.mark_order_shipped) enforces the admin role; the
// shipped notice is sent once; safe to retry. See ../_shared/handler.ts.
import { handleShip } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleShip(request, env));

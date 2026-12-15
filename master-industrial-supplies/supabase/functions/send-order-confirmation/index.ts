// POST { "order_id": "<uuid>" } with the customer's access token.
// Sends the order confirmation once; safe to retry. See ../_shared/handler.ts.
import { handleConfirmation } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleConfirmation(request, env));

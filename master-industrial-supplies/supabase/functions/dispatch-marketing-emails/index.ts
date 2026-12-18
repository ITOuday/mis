// Hourly sender for marketing emails (the win-back email). Called by pg_cron through pg_net with
// the x-dispatch-secret header; deployed with verify_jwt = false because the shared secret, not a
// user token, authorizes it. Sends nothing while the campaign is switched off in /admin.
// See ../_shared/marketing-handler.ts.
import { handleMarketingDispatch } from "../_shared/marketing-handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleMarketingDispatch(request, env));

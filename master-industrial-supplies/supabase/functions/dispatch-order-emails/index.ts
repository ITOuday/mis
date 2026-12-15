// Scheduled sender for due order emails (the satisfaction survey, and retries of failed emails).
// Called by pg_cron through pg_net with the x-dispatch-secret header; deployed with
// verify_jwt = false because the shared secret, not a user token, authorizes it.
// See ../_shared/handler.ts.
import { handleDispatch } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleDispatch(request, env));

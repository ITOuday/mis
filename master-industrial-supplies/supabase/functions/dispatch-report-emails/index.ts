// Hourly sender for the monthly report email (1st of the month, after 08:00 Libya time, and
// "send now" from /admin -> Reports). Called by pg_cron through pg_net with x-dispatch-secret;
// deployed with verify_jwt = false. See ../_shared/report-handler.ts.
import { handleReportDispatch } from "../_shared/report-handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleReportDispatch(request, env));

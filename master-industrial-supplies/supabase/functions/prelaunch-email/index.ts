// Thank-you email after a pre-launch sign-up. Public (verify_jwt = false): the pre-launch page
// calls it with the sign-up id it just received. See ../_shared/prelaunch-handler.ts.
import { handlePrelaunchEmail } from "../_shared/prelaunch-handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handlePrelaunchEmail(request, env));

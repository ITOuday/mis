// One-click unsubscribe target of the List-Unsubscribe header in marketing emails (RFC 8058).
// POST ?token=<64 hex>. No sign-in (verify_jwt = false): the unguessable token is the proof.
// The visible link in the email opens the site's /unsubscribe page instead.
// See ../_shared/marketing-handler.ts.
import { handleUnsubscribe } from "../_shared/marketing-handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleUnsubscribe(request, env));

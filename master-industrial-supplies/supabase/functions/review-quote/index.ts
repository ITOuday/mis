// POST { "quote_id" } with an admin's access token. The database (public.review_quote_request)
// enforces the admin role; the "being handled" email is sent once; safe to retry.
// See ../_shared/handler.ts and ../_shared/quote-email.ts.
import { handleQuoteReview } from "../_shared/handler.ts";
import { denoEnv } from "../_shared/deno-env.ts";

const env = denoEnv();
Deno.serve((request) => handleQuoteReview(request, env));

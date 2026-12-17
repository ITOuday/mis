import { useContext } from "react";
import { AuthContext } from "@/features/auth/context";
import { supabaseReviewsApi, type ReviewsApi } from "./service";

/** The reviews API from the signed-in Supabase client, unless a test injects one. */
export function useReviewsApi(api?: ReviewsApi): ReviewsApi | null {
  const auth = useContext(AuthContext);
  return api ?? (auth?.client ? supabaseReviewsApi(auth.client) : null);
}

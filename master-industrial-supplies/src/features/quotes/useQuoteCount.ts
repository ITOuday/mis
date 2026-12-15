import { useQuery } from "@tanstack/react-query";
import type { QuotesApi } from "./service";

export const quotesKey = ["admin", "quotes"] as const;

/** Number of new (not yet reviewed) quote requests, for the admin tab label. */
export function useQuoteCount(api: QuotesApi | null) {
  const quotes = useQuery({
    queryKey: quotesKey,
    queryFn: () => api!.list(),
    enabled: !!api,
  });
  return quotes.data?.filter((q) => q.status === "new").length ?? 0;
}

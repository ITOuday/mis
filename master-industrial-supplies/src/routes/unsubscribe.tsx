import { createFileRoute } from "@tanstack/react-router";
import { UnsubscribePage } from "@/features/customers/UnsubscribePage";

export const Route = createFileRoute("/unsubscribe")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search["token"] === "string" ? search["token"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Email preferences | MIS" },
      { name: "robots", content: "noindex, nofollow" },
      // The link carries a private token: never send it to other sites as a referrer.
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: UnsubscribeRoute,
});

function UnsubscribeRoute() {
  const { token } = Route.useSearch();
  return <UnsubscribePage token={token} />;
}

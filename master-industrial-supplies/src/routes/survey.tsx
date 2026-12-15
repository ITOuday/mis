import { createFileRoute } from "@tanstack/react-router";
import { SurveyPage } from "@/features/survey/SurveyPage";

export const Route = createFileRoute("/survey")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search["token"] === "string" ? search["token"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Customer satisfaction survey | MIS" },
      { name: "robots", content: "noindex, nofollow" },
      // The link carries a private token: never send it to other sites as a referrer.
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: SurveyRoute,
});

function SurveyRoute() {
  const { token } = Route.useSearch();
  return <SurveyPage token={token} />;
}

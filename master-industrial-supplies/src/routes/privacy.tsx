import { createFileRoute } from "@tanstack/react-router";
import { InformationPage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Information | MIS" },
      {
        name: "description",
        content:
          "How this frontend demo handles browser storage, form previews and external resources.",
      },
    ],
  }),
  component: PolicyRoute,
});
function PolicyRoute() {
  return <InformationPage kind="privacy" />;
}

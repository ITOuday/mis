import { createFileRoute } from "@tanstack/react-router";
import { InformationPage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/returns")({
  head: () => ({
    meta: [
      { title: "Returns & Warranty | MIS" },
      {
        name: "description",
        content:
          "What to confirm about returns, product issues and warranty before a real purchase.",
      },
    ],
  }),
  component: PolicyRoute,
});
function PolicyRoute() {
  return <InformationPage kind="returns" />;
}

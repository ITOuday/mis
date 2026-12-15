import { createFileRoute } from "@tanstack/react-router";
import { InformationPage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/delivery")({
  head: () => ({
    meta: [
      { title: "Delivery Information | MIS" },
      {
        name: "description",
        content:
          "Delivery planning, coverage enquiries and charges for industrial supplies in Libya.",
      },
    ],
  }),
  component: PolicyRoute,
});
function PolicyRoute() {
  return <InformationPage kind="delivery" />;
}

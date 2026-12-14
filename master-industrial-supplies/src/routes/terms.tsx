import { createFileRoute } from "@tanstack/react-router";
import { InformationPage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Website Terms | MIS" },
      {
        name: "description",
        content:
          "Important information about this demonstration storefront and sample product data.",
      },
    ],
  }),
  component: PolicyRoute,
});
function PolicyRoute() {
  return <InformationPage kind="terms" />;
}

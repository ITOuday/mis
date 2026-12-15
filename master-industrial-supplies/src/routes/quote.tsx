import { createFileRoute } from "@tanstack/react-router";
import { QuotePage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/quote")({
  head: () => ({
    meta: [
      { title: "Request a Quote | MIS" },
      {
        name: "description",
        content:
          "Prepare and review a demo quote request for industrial products and project supplies.",
      },
    ],
  }),
  component: QuotePage,
});

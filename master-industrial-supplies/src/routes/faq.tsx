import { createFileRoute } from "@tanstack/react-router";
import { FaqPage } from "@/features/company/CompanyPages";
export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "Frequently Asked Questions | Master Industrial Supplies" },
      {
        name: "description",
        content:
          "Answers about our catalog, cart, demo checkout, delivery enquiries and website.",
      },
    ],
  }),
  component: FaqPage,
});

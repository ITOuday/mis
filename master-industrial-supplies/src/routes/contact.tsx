import { createFileRoute } from "@tanstack/react-router";
import { ContactPage } from "@/features/company/CompanyPages";
export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us | Master Industrial Supplies" },
      {
        name: "description",
        content:
          "Prepare a demo enquiry about industrial products, project requirements or delivery in Libya.",
      },
    ],
  }),
  component: ContactPage,
});

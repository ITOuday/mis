import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/features/company/CompanyPages";
export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Us | Master Industrial Supplies" },
      {
        name: "description",
        content:
          "Meet Master Industrial Supplies and our approach to industrial purchasing for businesses in Libya.",
      },
    ],
  }),
  component: AboutPage,
});

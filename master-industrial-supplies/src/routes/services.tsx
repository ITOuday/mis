import { createFileRoute } from "@tanstack/react-router";
import { ServicesPage } from "@/features/company/CompanyPages";
export const Route = createFileRoute("/services")({
  head: () => ({
    meta: [
      { title: "Our Services | Master Industrial Supplies" },
      {
        name: "description",
        content:
          "Explore industrial product sourcing, project supply, delivery planning and selection guidance.",
      },
    ],
  }),
  component: ServicesPage,
});

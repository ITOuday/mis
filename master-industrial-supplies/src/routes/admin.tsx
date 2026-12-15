import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/features/admin/AdminPage";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Administration | MIS" },
      {
        name: "description",
        content: "Master Industrial Supplies administration dashboard.",
      },
    ],
  }),
  component: AdminPage,
});

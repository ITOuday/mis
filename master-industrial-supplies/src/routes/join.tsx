import { createFileRoute } from "@tanstack/react-router";
import { PrelaunchPage } from "@/features/prelaunch/PrelaunchPage";

export const Route = createFileRoute("/join")({
  head: () => ({
    meta: [
      {
        title:
          "Opening soon — join the early list | Master Industrial Supplies",
      },
      {
        name: "description",
        content:
          "Industrial and workplace supplies in Libya for businesses and individuals, opening soon. Tell us what you need and be the first to know when we open.",
      },
    ],
  }),
  component: PrelaunchPage,
});

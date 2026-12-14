import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/features/company/SupportPages";
export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Professional Account | MIS" },
      {
        name: "description",
        content:
          "Preview professional account registration, sign-in and password reset.",
      },
    ],
  }),
  component: AccountPage,
});

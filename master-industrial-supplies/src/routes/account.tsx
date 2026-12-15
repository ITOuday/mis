import { createFileRoute } from "@tanstack/react-router";
import { AccountPage, type AccountMode } from "@/features/company/SupportPages";
export const Route = createFileRoute("/account")({
  validateSearch: (search: Record<string, unknown>) => {
    const mode = search["mode"];
    return {
      mode:
        mode === "register" || mode === "reset" || mode === "update-password"
          ? mode
          : ("signin" as AccountMode),
    };
  },
  head: () => ({
    meta: [
      { title: "Professional Account | MIS" },
      {
        name: "description",
        content:
          "Create a professional account, sign in, verify your email or reset your password.",
      },
    ],
  }),
  component: AccountRoute,
});

function AccountRoute() {
  const { mode } = Route.useSearch();
  return <AccountPage initialMode={mode} />;
}

import { createFileRoute } from "@tanstack/react-router";
import { CheckoutPage } from "@/features/store/CheckoutPage";
export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout | MIS" },
      {
        name: "description",
        content:
          "Enter delivery details and place your order. Pay in cash on delivery; no online payment is taken.",
      },
    ],
  }),
  component: CheckoutPage,
});

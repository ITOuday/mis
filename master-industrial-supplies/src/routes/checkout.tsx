import { createFileRoute } from "@tanstack/react-router";
import { CheckoutPage } from "@/features/store/CheckoutPage";
export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Demo Checkout | MIS" },
      {
        name: "description",
        content:
          "Preview delivery details and review a demo order. No actual order or payment is submitted.",
      },
    ],
  }),
  component: CheckoutPage,
});

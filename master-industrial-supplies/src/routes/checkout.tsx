import { createFileRoute } from "@tanstack/react-router";
import { CheckoutPage } from "@/features/store/CheckoutPage";
export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout | MIS" },
      {
        name: "description",
        content:
          "Enter delivery details and place your order. No online payment is taken; our team confirms delivery.",
      },
    ],
  }),
  component: CheckoutPage,
});

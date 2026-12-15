import { createFileRoute } from "@tanstack/react-router";
import { CartPage } from "@/features/store/CartPage";
export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your Cart | MIS" },
      {
        name: "description",
        content:
          "Review quantities and estimated prices for your industrial supplies.",
      },
    ],
  }),
  component: CartPage,
});

import { createFileRoute } from "@tanstack/react-router";
import { BrandsPage } from "@/features/store/BrandsPage";
export const Route = createFileRoute("/brands")({
  head: () => ({
    meta: [
      { title: "Our Brands | MIS" },
      {
        name: "description",
        content:
          "Brands supplied by Master Industrial Supplies in Libya: Henkel (LOCTITE, BONDERITE, TEROSON), KNIPEX, Wera, SHOWA, HAZET, Bosch Professional, MICROTECH and BESSEY.",
      },
    ],
  }),
  component: BrandsPage,
});

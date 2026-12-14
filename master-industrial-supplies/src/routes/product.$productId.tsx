import { createFileRoute } from "@tanstack/react-router";
import { ProductPage } from "@/features/store/ProductPage";
export const Route = createFileRoute("/product/$productId")({
  head: () => ({
    meta: [
      { title: "Product Details | MIS" },
      {
        name: "description",
        content:
          "Product specifications, availability and pricing for industrial supplies.",
      },
    ],
  }),
  component: ProductRoute,
});

function ProductRoute() {
  const { productId } = Route.useParams();
  return <ProductPage key={productId} id={productId} />;
}

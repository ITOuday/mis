import { createFileRoute } from "@tanstack/react-router";
import { CatalogPage, parseCatalogSearch } from "@/features/store/CatalogPage";
export const Route = createFileRoute("/shop")({
  validateSearch: parseCatalogSearch,
  head: () => ({
    meta: [
      { title: "Shop Industrial Supplies | MIS" },
      {
        name: "description",
        content:
          "Browse industrial tools, safety equipment and workplace supplies by category.",
      },
    ],
  }),
  component: ShopRoute,
});

function ShopRoute() {
  const query = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CatalogPage
      query={query}
      onApply={(next) => void navigate({ search: next })}
    />
  );
}

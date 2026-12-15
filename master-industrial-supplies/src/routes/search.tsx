import { createFileRoute } from "@tanstack/react-router";
import { CatalogPage, parseCatalogSearch } from "@/features/store/CatalogPage";
export const Route = createFileRoute("/search")({
  validateSearch: parseCatalogSearch,
  head: () => ({
    meta: [
      { title: "Search Products | MIS" },
      {
        name: "description",
        content: "Find industrial supplies by product, brand or reference.",
      },
    ],
  }),
  component: SearchRoute,
});

function SearchRoute() {
  const query = Route.useSearch();
  return <CatalogPage key={JSON.stringify(query)} query={query} search />;
}

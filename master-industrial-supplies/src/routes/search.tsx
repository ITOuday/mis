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
  const navigate = Route.useNavigate();
  return (
    <CatalogPage
      query={query}
      search
      onApply={(next) => void navigate({ search: next })}
    />
  );
}

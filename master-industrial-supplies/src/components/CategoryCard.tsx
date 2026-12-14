import { ChevronDown, type LucideIcon } from "lucide-react";

type Props = {
  id: string;
  name: string;
  icon: LucideIcon;
  subcategories: readonly string[];
};

export function CategoryCard({ id, name, icon: Icon, subcategories }: Props) {
  return (
    <details
      id={id}
      className="group scroll-mt-40 border bg-card open:border-primary"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center bg-accent text-accent-foreground group-open:bg-primary group-open:text-primary-foreground">
          <Icon className="h-6 w-6" strokeWidth={1.6} />
        </span>
        <span className="text-sm font-semibold">{name}</span>
        <ChevronDown
          aria-hidden="true"
          className="ms-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <a
        href={`/shop?category=${id.replace("category-", "")}`}
        className="mx-4 mb-3 block text-sm font-semibold text-primary"
      >
        {name}
      </a>
      <ul className="mx-4 mb-4 border-t pt-2">
        {subcategories.map((name, i) => (
          <li
            key={name}
            className="border-s-2 border-primary/30 px-3 py-2 text-sm text-muted-foreground"
          >
            <a
              className="block hover:text-primary focus-visible:underline"
              href={`/shop?category=${id.replace("category-", "")}&subcategory=${i}`}
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

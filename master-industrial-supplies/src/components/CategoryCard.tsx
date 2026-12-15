import { ChevronDown, type LucideIcon } from "lucide-react";

type Props = {
  id: string;
  name: string;
  icon: LucideIcon;
  actionLabel: string;
};

export function CategoryCard({ id, name, icon: Icon, actionLabel }: Props) {
  return (
    <details
      id={id}
      className="group scroll-mt-40 border border-border bg-card transition-colors open:border-primary"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center bg-accent text-accent-foreground transition-colors group-open:bg-primary group-open:text-primary-foreground">
          <Icon className="h-6 w-6" strokeWidth={1.6} />
        </span>
        <span className="text-sm font-semibold">{name}</span>
        <ChevronDown
          aria-hidden="true"
          className="ms-auto h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <div className="border-t px-4 py-3">
        <a
          href={`/shop?category=${id.replace("category-", "")}`}
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline focus-visible:underline"
        >
          {actionLabel}
          <span aria-hidden="true">→</span>
        </a>
      </div>
    </details>
  );
}

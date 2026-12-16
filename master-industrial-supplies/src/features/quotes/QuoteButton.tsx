import type { ReactNode } from "react";
import type { Product } from "@/features/store/catalog";
import { addToQuote } from "./quoteList";

/**
 * A link to the quote form that first puts the product in the quotation cart, so the customer
 * does not have to type it again. Without JavaScript it is still a plain link to /quote.
 */
export function QuoteButton({
  product,
  className,
  label,
  children,
}: {
  product: Pick<Product, "id" | "sku" | "name" | "minQuantity">;
  className: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <a
      href="/quote"
      className={className}
      {...(label ? { "aria-label": label } : {})}
      onClick={() => addToQuote(product)}
    >
      {children}
    </a>
  );
}

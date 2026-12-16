import { Trash2 } from "lucide-react";
import { useStore } from "@/features/store/state";
import { useText } from "@/features/store/ui";
import {
  MAX_QUOTE_QUANTITY,
  removeFromQuote,
  setQuoteQuantity,
  type QuoteLine,
} from "./quoteList";

/** The quotation cart on the quote form: products to quote, with a quantity for each. */
export function QuoteListEditor({ lines }: { lines: QuoteLine[] }) {
  const text = useText();
  const { lang } = useStore();
  return (
    <section
      aria-label={text("Products in your request", "المنتجات في طلبك")}
      className="space-y-2 border p-4 text-sm"
    >
      <h3 className="font-semibold">
        {text(
          `Products in your request (${lines.length})`,
          `المنتجات في طلبك (${lines.length})`,
        )}
      </h3>
      {!lines.length ? (
        <p className="text-muted-foreground">
          {text(
            'Use "Quote" on a product, or pick a suggestion while typing above, to add it here.',
            'استخدم زر "عرض سعر" على أي منتج، أو اختر اقتراحاً أثناء الكتابة أعلاه، لإضافته هنا.',
          )}
        </p>
      ) : (
        <ul className="divide-y">
          {lines.map((line) => (
            <li
              key={line.productId}
              data-quote-line={line.sku}
              className="flex flex-wrap items-center gap-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{line.name[lang]}</span>
                <span className="block text-xs text-muted-foreground" dir="ltr">
                  {line.sku}
                </span>
              </span>
              <label className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {text("Qty", "الكمية")}
                </span>
                <input
                  type="number"
                  name={`quote-qty-${line.sku}`}
                  min={1}
                  max={MAX_QUOTE_QUANTITY}
                  value={line.quantity}
                  aria-label={text(
                    `Quantity of ${line.name.en}`,
                    `كمية ${line.name.ar}`,
                  )}
                  className="w-20 border bg-background px-2 py-1 text-center"
                  onChange={(e) =>
                    setQuoteQuantity(
                      line.productId,
                      Math.floor(Number(e.target.value)),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="p-2 text-muted-foreground hover:text-destructive"
                aria-label={text(
                  `Remove ${line.name.en}`,
                  `إزالة ${line.name.ar}`,
                )}
                onClick={() => removeFromQuote(line.productId)}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

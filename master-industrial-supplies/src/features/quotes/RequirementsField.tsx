import {
  useDeferredValue,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { catalogService } from "@/features/store/catalog";
import { useStore } from "@/features/store/state";
import { icons } from "@/features/store/styles";
import { input, useText } from "@/features/store/ui";
import { addToQuote } from "./quoteList";
import { currentQuery, quoteSuggestions, removeTyped } from "./suggest";

// The quote "requirements" text with product suggestions: typing on a line suggests matching
// products (out-of-stock ones first, since those are what customers usually ask a quote for).
// Choosing one adds it to the quotation cart and removes the typed word. The text stays
// free-form and is submitted as before (name="requirements").

export function RequirementsField({
  required = true,
}: {
  /** The text is optional once products are in the quotation cart. */
  required?: boolean;
}) {
  const text = useText();
  const { lang } = useStore();
  const id = useId();
  const listId = `${id}-suggestions`;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [active, setActive] = useState(-1);

  const catalog = useQuery({
    queryKey: ["catalog", "search-index"],
    queryFn: () => catalogService.list({}),
    enabled: used,
    staleTime: 60 * 1000,
  });
  const at = currentQuery(value, caret);
  const query = useDeferredValue(at?.query ?? "");
  const suggestions =
    query && catalog.data ? quoteSuggestions(catalog.data, query) : [];
  const expanded = open && suggestions.length > 0;
  const optionId = (i: number) => `${id}-option-${i}`;

  function track(el: HTMLTextAreaElement) {
    setCaret(el.selectionStart ?? el.value.length);
  }

  function choose(index: number) {
    const product = suggestions[index];
    const el = ref.current;
    if (!product || !el) return;
    // The product goes into the quotation cart (listed under this box with its quantity);
    // the word typed to find it is removed so it is not listed twice.
    addToQuote(product);
    const next = removeTyped(value, caret);
    setValue(next.value);
    setCaret(next.caret);
    setActive(-1);
    setOpen(false);
    // Put the caret back where the typed word was, once React has rendered the text.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!expanded) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const slots = suggestions.length + 1;
      setActive((i) => ((i + 1 + step + slots) % slots) - 1);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <label className="block space-y-2 text-sm">
        <span>
          {text("Product requirements", "متطلبات المنتجات")}
          {required ? " *" : ""}
        </span>
        <textarea
          ref={ref}
          name="requirements"
          className={input}
          rows={7}
          minLength={10}
          maxLength={6000}
          required={required}
          value={value}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={expanded}
          aria-activedescendant={
            expanded && active >= 0 ? optionId(active) : undefined
          }
          aria-describedby={`${id}-hint`}
          placeholder={text(
            "Type a product name or reference to get suggestions, or describe what you need (quantities, sizes, specifications)…",
            "اكتب اسم المنتج أو مرجعه لتظهر الاقتراحات، أو صف ما تحتاجه (الكميات والمقاسات والمواصفات)…",
          )}
          onFocus={() => setUsed(true)}
          onChange={(e) => {
            setUsed(true);
            setValue(e.target.value);
            track(e.target);
            setOpen(true);
            setActive(-1);
          }}
          onSelect={(e) => track(e.currentTarget)}
          onKeyDown={onKeyDown}
        />
      </label>
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
        {text(
          "Type a product name or reference: products to order on request are suggested first. Choosing one adds it to your list below.",
          "اكتب اسم المنتج أو مرجعه: تُقترح أولاً المنتجات المتوفرة عند الطلب. اختيار منتج يضيفه إلى قائمتك أدناه.",
        )}
      </p>
      <ul
        id={listId}
        role="listbox"
        aria-label={text("Product suggestions", "اقتراحات المنتجات")}
        hidden={!expanded}
        // Keep focus (and the caret) in the text while choosing with the mouse.
        onMouseDown={(e) => e.preventDefault()}
        className="absolute inset-x-0 z-40 mt-1 max-h-80 overflow-y-auto border bg-card shadow-lg"
      >
        {suggestions.map((product, i) => {
          const Icon = icons[product.category]!;
          const image = product.images?.[0];
          const onRequest = product.availability === "out_of_stock";
          return (
            <li
              key={product.id}
              id={optionId(i)}
              role="option"
              aria-selected={active === i}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${active === i ? "bg-accent" : ""}`}
            >
              <span className="flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden bg-muted">
                {image ? (
                  <img
                    src={image.url}
                    alt=""
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Icon
                    size={20}
                    strokeWidth={1.5}
                    className="text-secondary/60"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {product.name[lang]}
                </span>
                <span
                  className="block truncate text-xs text-muted-foreground"
                  dir="ltr"
                >
                  {[product.brand, product.sku].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span
                className={`shrink-0 border px-2 py-0.5 text-[11px] font-semibold ${onRequest ? "border-primary text-primary" : "text-muted-foreground"}`}
              >
                {onRequest
                  ? text("On request", "عند الطلب")
                  : text("In stock", "متوفر")}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

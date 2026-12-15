import {
  useDeferredValue,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowLeft, Search, Tag, X } from "lucide-react";
import { catalogService, type Product } from "./catalog";
import { brandHref, useBrands, type Brand } from "./brands";
import {
  categoryHref,
  normalize,
  searchCategories,
  searchHref,
  searchProducts,
  tokenize,
  type CategorySuggestion,
} from "./search";
import { useStore } from "./state";
import { button, icons, input } from "./styles";

// Header search with suggestions. It is a plain GET form to /search, so it works without
// JavaScript; with JavaScript it suggests products, brands and departments while typing
// (WAI-ARIA combobox: arrow keys move, Enter opens, Escape closes).

const MAX_PRODUCTS = 5;
const MAX_BRANDS = 3;

type Option =
  | { kind: "product"; href: string; product: Product }
  | { kind: "brand"; href: string; brand: Brand }
  | { kind: "category"; href: string; category: CategorySuggestion }
  | { kind: "all"; href: string };

function matchBrands(brands: Brand[], query: string) {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  return brands
    .filter((b) => {
      const text = normalize(`${b.name.en} ${b.name.ar} ${b.slug}`);
      return tokens.every((t) => text.includes(t));
    })
    .slice(0, MAX_BRANDS);
}

function priceText(value: number, lang: "en" | "ar") {
  return `${value.toLocaleString(lang === "ar" ? "ar-LY" : "en", {
    maximumFractionDigits: 3,
  })} ${lang === "ar" ? "د.ل" : "LYD"}`;
}

/** The search term on /search pages, so the header box shows what was searched. */
function currentQuery() {
  if (typeof window === "undefined" || window.location.pathname !== "/search")
    return "";
  return new URLSearchParams(window.location.search).get("q") ?? "";
}

export function SearchBox({ initial = "" }: { initial?: string }) {
  const { lang } = useStore();
  const text = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [active, setActive] = useState(-1);
  const query = useDeferredValue(value.trim());

  // Filled after hydration, so the server and first client render match.
  useEffect(() => {
    if (!initial) {
      const q = currentQuery();
      if (q) setValue(q);
    }
  }, [initial]);

  // The catalog is loaded once, on first use, and searched in the browser while typing.
  const catalog = useQuery({
    queryKey: ["catalog", "search-index"],
    queryFn: () => catalogService.list({}),
    enabled: used,
    staleTime: 60 * 1000,
  });
  const brands = useBrands();

  const products = query
    ? searchProducts(catalog.data ?? [], query).slice(0, MAX_PRODUCTS)
    : [];
  const brandHits = query ? matchBrands(brands.data ?? [], query) : [];
  const categoryHits = query ? searchCategories(query) : [];
  const options: Option[] = query
    ? [
        ...products.map((product) => ({
          kind: "product" as const,
          href: `/product/${product.id}`,
          product,
        })),
        ...brandHits.map((brand) => ({
          kind: "brand" as const,
          href: brandHref(brand.slug),
          brand,
        })),
        ...categoryHits.map((category) => ({
          kind: "category" as const,
          href: categoryHref(category),
          category,
        })),
        { kind: "all" as const, href: searchHref(query) },
      ]
    : [];
  const expanded = open && options.length > 0;
  const optionId = (i: number) => `${id}-option-${i}`;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (expanded) e.preventDefault();
      setOpen(false);
      setActive(-1);
      return;
    }
    if (!options.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      // Cycles through the options and back to the input itself (-1).
      const slots = options.length + 1;
      setActive((i) => ((i + 1 + step + slots) % slots) - 1);
      return;
    }
    if (e.key === "Enter" && expanded && active >= 0 && options[active]) {
      e.preventDefault();
      window.location.assign(options[active].href);
    }
  }

  const Arrow = lang === "ar" ? ArrowLeft : ArrowRight;
  let index = -1;
  const optionProps = (option: Option) => {
    index += 1;
    const i = index;
    return {
      id: optionId(i),
      role: "option" as const,
      "aria-selected": active === i,
      href: option.href,
      onMouseEnter: () => setActive(i),
      className: `flex items-center gap-3 px-3 py-2 text-sm ${active === i ? "bg-accent" : ""}`,
    };
  };
  const group = (label: string, children: React.ReactNode) => (
    <li role="presentation">
      <p className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <ul role="presentation">{children}</ul>
    </li>
  );

  return (
    <form
      action="/search"
      role="search"
      className="relative flex w-full"
      onSubmit={(e) => {
        if (!value.trim()) {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <div className="relative flex-1">
        <input
          ref={inputRef}
          name="q"
          type="search"
          role="combobox"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={200}
          aria-label={text("Search products", "البحث عن المنتجات")}
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={
            expanded && active >= 0 ? optionId(active) : undefined
          }
          placeholder={text(
            "Search products, brands or references…",
            "ابحث عن المنتجات والعلامات والمراجع…",
          )}
          className={`${input} pe-10 [&::-webkit-search-cancel-button]:hidden`}
          value={value}
          onFocus={() => {
            setUsed(true);
            setOpen(true);
          }}
          onChange={(e) => {
            setUsed(true);
            setValue(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
        />
        {value && (
          <button
            type="button"
            className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label={text("Clear search", "مسح البحث")}
            onClick={() => {
              setValue("");
              setActive(-1);
              inputRef.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <button className={button} aria-label={text("Search", "بحث")}>
        <Search size={20} />
      </button>
      <ul
        id={listId}
        role="listbox"
        aria-label={text("Search suggestions", "اقتراحات البحث")}
        hidden={!expanded}
        // Keep focus in the input while choosing with the mouse.
        onMouseDown={(e) => e.preventDefault()}
        className="absolute inset-x-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto border bg-card pb-1 shadow-lg"
      >
        {catalog.isPending && used && query && !products.length && (
          <li
            role="presentation"
            className="px-3 py-2 text-sm text-muted-foreground"
          >
            {text("Searching…", "جارٍ البحث…")}
          </li>
        )}
        {products.length > 0 &&
          group(
            text("Products", "المنتجات"),
            products.map((product) => {
              const Icon = icons[product.category]!;
              const image = product.images[0];
              return (
                <li key={product.id} role="presentation">
                  <a
                    {...optionProps({
                      kind: "product",
                      href: `/product/${product.id}`,
                      product,
                    })}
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
                      <span className="block truncate text-xs text-muted-foreground">
                        {[product.brand, product.sku]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-bold" dir="ltr">
                      {priceText(product.price, lang)}
                    </span>
                  </a>
                </li>
              );
            }),
          )}
        {brandHits.length > 0 &&
          group(
            text("Brands", "العلامات"),
            brandHits.map((brand) => (
              <li key={brand.id} role="presentation">
                <a
                  {...optionProps({
                    kind: "brand",
                    href: brandHref(brand.slug),
                    brand,
                  })}
                >
                  <Tag size={16} className="shrink-0 text-primary" />
                  <span className="font-semibold">{brand.name[lang]}</span>
                </a>
              </li>
            )),
          )}
        {categoryHits.length > 0 &&
          group(
            text("Departments", "الأقسام"),
            categoryHits.map((category) => {
              const Icon = icons[category.category]!;
              return (
                <li
                  key={`${category.category}-${category.subcategory ?? ""}`}
                  role="presentation"
                >
                  <a
                    {...optionProps({
                      kind: "category",
                      href: categoryHref(category),
                      category,
                    })}
                  >
                    <Icon size={16} className="shrink-0 text-primary" />
                    <span>{category.name[lang]}</span>
                  </a>
                </li>
              );
            }),
          )}
        {query && (
          <li role="presentation" className="mt-1 border-t">
            <a {...optionProps({ kind: "all", href: searchHref(query) })}>
              <Search size={16} className="shrink-0" />
              <span className="flex-1">
                {products.length || brandHits.length || categoryHits.length
                  ? text(
                      `See all results for “${query}”`,
                      `عرض كل النتائج لـ «${query}»`,
                    )
                  : text(
                      `No quick matches. Search all products for “${query}”`,
                      `لا توجد اقتراحات. ابحث في كل المنتجات عن «${query}»`,
                    )}
              </span>
              <Arrow size={16} className="shrink-0" />
            </a>
          </li>
        )}
      </ul>
    </form>
  );
}

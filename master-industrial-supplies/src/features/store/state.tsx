import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { isAvailable, type Lang, type Product } from "./catalog";
import { LANG_COOKIE, parseLang, readLangCookie, rememberLang } from "./lang";

export type CartLine = { productId: string; quantity: number };
export function parseCart(value: string | null): CartLine[] {
  try {
    const data: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(data)) return [];
    const result = new Map<string, number>();
    for (const line of data) {
      if (
        line &&
        typeof line.productId === "string" &&
        Number.isInteger(line.quantity) &&
        line.quantity > 0
      ) {
        result.set(line.productId, Math.min(999, line.quantity));
      }
    }
    return [...result].map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
  } catch {
    return [];
  }
}
type Store = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  cart: CartLine[];
  ready: boolean;
  add: (product: Product, quantity?: number) => void;
  update: (id: string, quantity: number) => void;
  clear: () => void;
  notice: string;
};
const Context = createContext<Store | null>(null);

/**
 * `initialLang` comes from the language cookie read on the server (root route loader), so the
 * server and the browser render the same language and hydration matches.
 */
export function StoreProvider({
  children,
  initialLang = "en",
}: {
  children: ReactNode;
  initialLang?: Lang;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      setCart(parseCart(localStorage.getItem("mis-cart")));
    } catch {
      /* Storage is optional. */
    }
    // Visitors from before the cookie existed: adopt their saved choice once, after hydration.
    try {
      if (!readLangCookie(document.cookie)) {
        const saved = parseLang(localStorage.getItem(LANG_COOKIE));
        if (saved) setLang(saved);
      }
    } catch {
      /* Storage is optional. */
    }
    setReady(true);
  }, []);
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    if (ready) {
      try {
        localStorage.setItem("mis-cart", JSON.stringify(cart));
      } catch {
        /* Keep working in memory. */
      }
      rememberLang(lang);
    }
  }, [cart, lang, ready]);
  // Keep tabs in step: a cart changed in another tab replaces this one (the storage event only
  // fires in the other tabs, and only when the stored value actually changed, so it cannot loop).
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "mis-cart") setCart(parseCart(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  function add(product: Product, quantity = 1) {
    if (!isAvailable(product) || !Number.isInteger(quantity) || quantity < 1)
      return;
    const cap = Math.max(1, Math.min(999, product.maxQuantity));
    setCart((lines) => {
      const existing = lines.find((l) => l.productId === product.id);
      return existing
        ? lines.map((l) =>
            l.productId === product.id
              ? {
                  ...l,
                  quantity: Math.min(cap, l.quantity + quantity),
                }
              : l,
          )
        : [
            ...lines,
            {
              productId: product.id,
              quantity: Math.min(cap, Math.max(product.minQuantity, quantity)),
            },
          ];
    });
    setNotice(
      lang === "ar" ? "تمت إضافة المنتج إلى السلة" : "Product added to cart",
    );
  }
  return (
    <Context.Provider
      value={{
        lang,
        setLang,
        cart,
        ready,
        add,
        update: (id, quantity) =>
          setCart((lines) =>
            lines.flatMap((l) =>
              l.productId !== id
                ? [l]
                : Number.isInteger(quantity) && quantity > 0
                  ? [{ ...l, quantity: Math.min(999, quantity) }]
                  : [],
            ),
          ),
        clear: () => setCart([]),
        notice,
      }}
    >
      {children}
      {notice && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-primary bg-secondary px-6 py-4 text-secondary-foreground shadow-lg"
        >
          {notice}
        </div>
      )}
    </Context.Provider>
  );
}
export function useStore() {
  const store = useContext(Context);
  if (!store) throw new Error("StoreProvider missing");
  return store;
}

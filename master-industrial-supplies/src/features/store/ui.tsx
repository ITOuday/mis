import {
  Gauge,
  Droplets,
  Zap,
  HardHat,
  Cog,
  Warehouse,
  TrendingUp,
  Wrench,
  Search,
  ShoppingCart,
  Globe,
  ArrowRight,
  ShieldCheck,
  Truck,
} from "lucide-react";
import type { ReactNode } from "react";
import logo from "@/assets/mis_logo.jpg.asset.json";
import { useStore } from "./state";
import { T } from "./translations";
import type { Product } from "./catalog";

export const icons = [
  Gauge,
  Droplets,
  Zap,
  HardHat,
  Cog,
  Warehouse,
  TrendingUp,
  Wrench,
];
export const button =
  "inline-flex items-center justify-center gap-2 bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
export const input =
  "w-full border bg-background px-3 py-3 text-sm focus:outline-2 focus:outline-primary";
export const panel = "border bg-card p-5 md:p-7";
export function useText() {
  const { lang } = useStore();
  return (en: string, ar: string) => (lang === "ar" ? ar : en);
}
export function Money({ value }: { value: number }) {
  const { lang } = useStore();
  return (
    <span className="whitespace-nowrap font-display font-bold">
      {value.toLocaleString(lang === "ar" ? "ar-LY" : "en", {
        maximumFractionDigits: 2,
      })}{" "}
      <span className="text-sm">{lang === "ar" ? "د.ل" : "LYD"}</span>
    </span>
  );
}
export function SearchForm({ initial = "" }: { initial?: string }) {
  const text = useText();
  return (
    <form action="/search" className="flex w-full">
      <input
        key={initial}
        name="q"
        defaultValue={initial}
        aria-label={text("Search products", "البحث عن المنتجات")}
        placeholder={text(
          "Search products, brands or references…",
          "ابحث عن المنتجات والعلامات والمراجع…",
        )}
        className={input}
      />
      <button className={button} aria-label={text("Search", "بحث")}>
        <Search size={20} />
      </button>
    </form>
  );
}
export function StoreShell({
  children,
  title,
  trail,
}: {
  children: ReactNode;
  title: string;
  trail?: string;
}) {
  const { lang, setLang, cart } = useStore();
  const text = useText();
  const t = T[lang];
  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-background text-foreground"
    >
      <div className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 text-xs">
          <span>{t.top}</span>
          <button
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            className="flex items-center gap-2"
          >
            <Globe size={14} />
            {lang === "en" ? "العربية" : "English"}
          </button>
        </div>
      </div>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-4 py-4">
          <a href="/" aria-label={text("Home", "الرئيسية")}>
            <img
              src={logo.url}
              alt="Master Industrial Supplies"
              className="h-12 w-auto"
            />
          </a>
          <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
            <SearchForm />
          </div>
          <a
            href="/cart"
            className="ms-auto flex items-center gap-2 text-sm font-semibold"
          >
            <ShoppingCart size={22} />
            {t.cart}
            <span className="bg-primary px-2 py-1 text-primary-foreground">
              {cart.reduce((n, l) => n + l.quantity, 0)}
            </span>
          </a>
        </div>
        <nav
          aria-label={text("Departments", "الأقسام")}
          className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 py-3 text-sm"
        >
          <a href="/shop" className="shrink-0 font-bold text-primary">
            {t.all}
          </a>
          {t.catList.map((name, i) => (
            <a
              className="shrink-0 hover:text-primary"
              key={name}
              href={`/shop?category=${i}`}
            >
              {name}
            </a>
          ))}
        </nav>
      </header>
      <div className="border-b bg-secondary text-secondary-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8">
          <nav
            aria-label={text("Breadcrumb", "مسار التنقل")}
            className="mb-4 text-xs text-secondary-foreground/70"
          >
            <a href="/">{text("Home", "الرئيسية")}</a> /{" "}
            <a href="/shop">{text("Shop", "المتجر")}</a>
            {trail && <> / {trail}</>}
          </nav>
          <h1 className="font-display text-4xl font-bold uppercase">{title}</h1>
        </div>
      </div>
      <main className="mx-auto min-h-[45vh] max-w-7xl px-4 py-10">
        {children}
      </main>
      <section className="border-y bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap gap-8 px-4 py-6 text-sm">
          <span className="flex items-center gap-2">
            <Truck className="text-primary" />
            {text("Delivery across Libya", "توصيل إلى جميع أنحاء ليبيا")}
          </span>
          <span className="flex items-center gap-2">
            <ShieldCheck className="text-primary" />
            {text("Supplies for professionals", "مستلزمات للمهنيين")}
          </span>
          <span className="text-muted-foreground">
            {text(
              "Demo catalog · Sample prices and availability",
              "كتالوج تجريبي · الأسعار والتوفر أمثلة توضيحية",
            )}
          </span>
        </div>
      </section>
      <footer className="bg-secondary px-4 py-8 text-center text-sm text-secondary-foreground">
        <a href="/" className="font-display text-xl font-bold">
          Master Industrial Supplies
        </a>
        <div className="my-4 flex justify-center gap-6">
          <a href="/shop">{text("Shop", "المتجر")}</a>
          <a href="/cart">{t.cart}</a>
        </div>
        <p className="opacity-60">{t.foot}</p>
      </footer>
    </div>
  );
}
export function ProductCard({ product: p }: { product: Product }) {
  const { lang, add } = useStore();
  const text = useText();
  const Icon = icons[p.category]!;
  return (
    <article className="card-lift flex min-w-0 flex-col border bg-card">
      <a
        href={`/product/${p.id}`}
        className="relative flex aspect-[4/3] items-center justify-center bg-muted"
        aria-label={p.name[lang]}
      >
        <Icon className="h-20 w-20 text-secondary/60" strokeWidth={1} />
        <span className="absolute start-3 top-3 border bg-card px-2 py-1 text-[10px] font-bold uppercase">
          {p.brand}
        </span>
      </a>
      <div className="flex flex-1 flex-col p-4">
        <a
          href={`/shop?category=${p.category}`}
          className="text-xs text-muted-foreground"
        >
          {T[lang].catList[p.category]}
        </a>
        <a
          href={`/product/${p.id}`}
          className="mt-2 font-semibold hover:text-primary"
        >
          {p.name[lang]}
        </a>
        <span
          className={`mt-3 text-xs ${p.stock ? "text-muted-foreground" : "text-destructive"}`}
        >
          {p.stock
            ? text("In stock", "متوفر")
            : text("Out of stock", "غير متوفر")}
        </span>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
          <span className="text-2xl">
            <Money value={p.price} />
          </span>
          <button
            disabled={!p.stock}
            onClick={() => add(p)}
            className={button}
            aria-label={`${text("Add to cart", "أضف للسلة")}: ${p.name[lang]}`}
          >
            <ShoppingCart size={16} />
            {text("Add", "أضف")}
          </button>
        </div>
      </div>
    </article>
  );
}
export function Empty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const text = useText();
  return (
    <div className="border bg-card px-6 py-16 text-center">
      <Search className="mx-auto mb-5 text-primary" size={40} />
      <h2 className="font-display text-3xl font-bold">{title}</h2>
      <p className="my-4 text-muted-foreground">{description}</p>
      <a className={button} href="/shop">
        {text("Browse all products", "تصفح كل المنتجات")}
        <ArrowRight size={16} />
      </a>
    </div>
  );
}

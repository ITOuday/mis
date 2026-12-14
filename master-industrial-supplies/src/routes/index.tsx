import { createFileRoute } from "@tanstack/react-router";
import {
  Search,
  ShoppingCart,
  User,
  Phone,
  Truck,
  ShieldCheck,
  Headset,
  FileText,
  Menu,
  Globe,
  HardHat,
  Wrench,
  Package,
  Warehouse,
  Zap,
  Gauge,
  Droplets,
  Cog,
  TrendingUp,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { CategoryCard } from "@/components/CategoryCard";
import logo from "@/assets/mis_logo.jpg.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Master Industrial Supplies | الإمداد الصناعي المتقن" },
      {
        name: "description",
        content:
          "Industrial, safety and workplace supplies for businesses across Libya. Fast delivery, quotes for professionals.",
      },
      { property: "og:title", content: "Master Industrial Supplies — Libya" },
      {
        property: "og:description",
        content:
          "Your B2B partner for industrial, safety and workplace equipment in Libya.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

import { useStore } from "@/features/store/state";
import { SearchForm, ProductCard } from "@/features/store/ui";
import { catalogService } from "@/features/store/catalog";
import { useQuery } from "@tanstack/react-query";
import { T } from "@/features/store/translations";

const catIcons = [
  Gauge,
  Droplets,
  Zap,
  HardHat,
  Cog,
  Warehouse,
  TrendingUp,
  Wrench,
];
const perkIcons = [Truck, ShieldCheck, Headset, FileText];

function Index() {
  const { lang, setLang, cart } = useStore();
  const featured = useQuery({
    queryKey: ["catalog", "featured"],
    queryFn: () => catalogService.list({}),
  });
  const t = T[lang];
  const rtl = lang === "ar";
  const Arrow = rtl ? ArrowLeft : ArrowRight;

  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      className="min-h-screen bg-background font-sans text-foreground"
    >
      <div className="bg-secondary text-secondary-foreground text-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2">
          <span className="truncate">{t.top}</span>
          <div className="flex items-center gap-4">
            <span className="hidden items-center gap-1 sm:flex">
              <Phone className="h-3 w-3" />
              {t.call}
            </span>
            <button
              onClick={() => setLang(rtl ? "en" : "ar")}
              className="flex items-center gap-1 font-semibold hover:text-primary"
            >
              <Globe className="h-3.5 w-3.5" />
              {rtl ? "English" : "العربية"}
            </button>
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-20 border-b bg-card">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <img
            src={logo.url}
            alt="Master Industrial Supplies"
            width={180}
            height={60}
            className="h-10 w-auto sm:h-12"
          />
          <div className="relative hidden flex-1 md:block">
            <SearchForm />
          </div>
          <nav className="ms-auto flex items-center gap-1 text-sm">
            <span
              title={rtl ? "الحسابات قريباً" : "Accounts coming soon"}
              className="hidden flex-col items-center px-3 py-1 text-muted-foreground sm:flex"
            >
              <User className="h-5 w-5" />
              <span className="text-xs">{t.account}</span>
            </span>
            <a
              href="/cart"
              className="relative flex flex-col items-center px-3 py-1 hover:text-primary"
            >
              <ShoppingCart className="h-5 w-5" />
              <span className="text-xs">{t.cart}</span>
              <span className="absolute end-1 top-0 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                {cart.reduce((n, line) => n + line.quantity, 0)}
              </span>
            </a>
          </nav>
        </div>
        <div className="px-4 pb-3 md:hidden">
          <SearchForm />
        </div>
        <div className="border-t">
          <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-4 text-sm font-medium">
            <a
              href="/shop"
              className="clip-slant flex shrink-0 items-center gap-2 bg-primary py-2.5 pe-8 ps-4 text-primary-foreground"
            >
              <Menu className="h-4 w-4" />
              {t.all}
            </a>
            {t.catList.slice(0, 6).map((c, i) => (
              <a
                key={c}
                href={`/shop?category=${i}`}
                className="shrink-0 py-2.5 hover:text-primary"
              >
                {c}
              </a>
            ))}
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-secondary text-secondary-foreground">
        <div className="slash-stripe pointer-events-none absolute inset-y-0 end-0 w-1/2 opacity-30 [mask-image:linear-gradient(to_left,black,transparent)] rtl:[mask-image:linear-gradient(to_right,black,transparent)]" />
        <span
          aria-hidden
          className="text-outline pointer-events-none absolute -bottom-10 start-4 select-none font-display text-[12rem] font-bold leading-none md:text-[18rem]"
        >
          M/S
        </span>
        <div className="rise relative mx-auto grid max-w-7xl gap-8 px-4 py-14 md:grid-cols-[1.3fr_1fr] md:py-16">
          <div>
            <span className="inline-block border-s-4 border-primary ps-3 text-xs font-semibold uppercase tracking-widest text-primary">
              {t.heroTag}
            </span>
            <h1 className="mt-4 font-display text-4xl font-bold uppercase leading-[1.05] sm:text-6xl rtl:normal-case">
              {t.heroTitle[0]}
              <br />
              <span className="text-primary">{t.heroTitle[1]}</span>
            </h1>
            <p className="mt-4 max-w-lg text-secondary-foreground/75">
              {t.heroText}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="/shop"
                className="clip-slant inline-flex items-center gap-2 bg-primary py-3 pe-10 ps-6 font-semibold text-primary-foreground hover:opacity-90"
              >
                {t.shop}
                <Arrow className="h-4 w-4" />
              </a>
              <a
                href="/shop"
                className="inline-flex items-center gap-2 border border-secondary-foreground/30 px-6 py-3 font-semibold hover:border-primary"
              >
                {rtl ? "تصفح الكتالوج" : "Browse catalog"}
              </a>
            </div>
          </div>
          <div className="hidden grid-cols-2 gap-3 md:grid">
            {catIcons.slice(0, 4).map((I, i) => (
              <a
                href={`/shop?category=${i}`}
                key={i}
                className="slash-sweep flex h-36 flex-col justify-between border border-secondary-foreground/15 bg-secondary-foreground/5 p-5"
              >
                <div className="flex items-start justify-between">
                  <I className="h-10 w-10 text-primary" strokeWidth={1.5} />
                  <span className="font-display text-sm text-secondary-foreground/40">
                    0{i + 1}
                  </span>
                </div>
                <span className="text-sm font-semibold">{t.catList[i]}</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <div
        className="overflow-hidden bg-primary py-2 text-primary-foreground"
        aria-hidden
      >
        <div className="marquee flex w-max gap-8 font-display text-lg font-bold uppercase">
          {[...t.ticker, ...t.ticker, ...t.ticker, ...t.ticker].map((w, i) => (
            <span key={i} className="flex items-center gap-8">
              {w}
              <span className="opacity-50">/</span>
            </span>
          ))}
        </div>
      </div>

      <section className="border-b bg-card">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-5 md:grid-cols-4">
          {t.perks.map(([a, b], i) => {
            const I = perkIcons[i]!;
            return (
              <div key={a} className="flex items-center gap-3">
                <I
                  className="h-7 w-7 shrink-0 text-primary"
                  strokeWidth={1.5}
                />
                <div>
                  <p className="text-sm font-semibold">{a}</p>
                  <p className="text-xs text-muted-foreground">{b}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-14 px-4 py-12">
        <section id="categories" className="scroll-mt-40">
          <SectionTitle>{t.cats}</SectionTitle>
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {t.catList.map((c, i) => (
              <CategoryCard
                key={i}
                id={`category-${i}`}
                name={c}
                icon={catIcons[i]!}
                subcategories={t.subcategories[i]!}
              />
            ))}
          </div>
        </section>

        <section>
          <SectionTitle>
            {rtl ? "منتجات مختارة" : "Featured products"}
          </SectionTitle>
          <p className="mb-5 text-xs text-muted-foreground">
            {rtl
              ? "كتالوج تجريبي · الأسعار والتوفر أمثلة توضيحية"
              : "Demo catalog · Sample prices and availability"}
          </p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {featured.isPending ? (
              <p role="status">
                {rtl ? "جارٍ تحميل المنتجات…" : "Loading products…"}
              </p>
            ) : featured.isError ? (
              <p role="alert">
                {rtl ? "تعذر تحميل المنتجات." : "Couldn't load products."}{" "}
                <button
                  className="underline"
                  onClick={() => featured.refetch()}
                >
                  {rtl ? "حاول مجدداً" : "Try again"}
                </button>
              </p>
            ) : (
              featured.data
                ?.slice(0, 4)
                .map((p) => <ProductCard key={p.id} product={p} />)
            )}
          </div>
        </section>

        <section className="grid grid-cols-2 border-y md:grid-cols-4">
          {t.stats.map(([n, l], i) => (
            <div key={l} className={`px-4 py-6 ${i ? "md:border-s" : ""}`}>
              <p className="font-display text-5xl font-bold text-primary">
                {n}
              </p>
              <p className="mt-1 text-sm font-medium text-muted-foreground">
                {l}
              </p>
            </div>
          ))}
        </section>

        <section className="relative overflow-hidden bg-primary p-8 text-primary-foreground md:p-12">
          <div className="slash-stripe absolute inset-0 opacity-20" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="font-display text-3xl font-bold">
                {rtl
                  ? "كل مستلزمات العمل في مكان واحد"
                  : "Your next job starts here"}
              </h2>
              <p className="mt-2 max-w-xl opacity-90">
                {rtl
                  ? "تصفح معدات السلامة والعدد ومستلزمات الورش."
                  : "Explore safety equipment, tools and workshop essentials."}
              </p>
            </div>
            <a
              href="/shop"
              className="inline-flex shrink-0 items-center gap-2 bg-secondary px-6 py-3 font-semibold text-secondary-foreground"
            >
              {rtl ? "تصفح المنتجات" : "Browse products"}
              <Arrow className="h-4 w-4" />
            </a>
          </div>
        </section>
      </main>

      <footer className="bg-secondary py-8 text-center text-sm text-secondary-foreground/70">
        <p className="font-display text-lg font-bold text-secondary-foreground">
          {rtl ? "الإمداد الصناعي المتقن" : "Master Industrial Supplies"}
        </p>
        <p className="mt-1">{t.foot}</p>
      </footer>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-5 flex items-center gap-3 font-display text-2xl font-bold uppercase rtl:normal-case">
      <span className="h-6 w-1.5 -skew-x-12 bg-primary" />
      {children}
    </h2>
  );
}

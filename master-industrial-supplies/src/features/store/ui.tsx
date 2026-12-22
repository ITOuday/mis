import { CompanyNavigation } from "@/features/company/navigation";
import {
  Search,
  ShoppingCart,
  Globe,
  ArrowRight,
  ShieldCheck,
  Truck,
  User,
  Menu,
  ChevronDown,
} from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "./state";
import { T } from "./translations";
import {
  catalogSource,
  isAvailable,
  isPriceOnRequest,
  type Product,
} from "./catalog";
import { button, input, panel, icons } from "./styles";
import { SearchBox } from "./SearchBox";
import { QuoteButton } from "@/features/quotes/QuoteButton";
import { PRELAUNCH_PATH, useLaunchRestricted } from "@/features/launch/gate";
export { button, input, panel, icons };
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
/** The header search box (with suggestions). */
export function SearchForm({ initial = "" }: { initial?: string }) {
  return <SearchBox initial={initial} />;
}
export function SiteHeader() {
  const { lang, setLang, cart } = useStore();
  const text = useText();
  const t = T[lang];
  const restricted = useLaunchRestricted();
  if (restricted) return <PrelaunchHeader />;
  return (
    <>
      <a
        href="#main-content"
        className="sr-only fixed start-4 top-4 z-50 bg-primary px-5 py-3 font-semibold text-primary-foreground focus:not-sr-only"
      >
        {text("Skip to content", "انتقل إلى المحتوى")}
      </a>
      <div className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 text-xs">
          <span>
            {text(
              "Industrial & workplace supplies · Libya",
              "مستلزمات الصناعة وأماكن العمل · ليبيا",
            )}
          </span>
          <button
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            className="flex shrink-0 items-center gap-2 py-1"
          >
            <Globe size={14} />
            {lang === "en" ? "العربية" : "English"}
          </button>
        </div>
      </div>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-4">
          <a href="/" aria-label={text("Home", "الرئيسية")}>
            <img
              src="/mis-logo.jpg"
              alt="Master Industrial Supplies"
              width={180}
              height={60}
              className="h-10 w-auto sm:h-12"
            />
          </a>
          <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
            <SearchForm />
          </div>
          <div className="ms-auto flex items-center gap-4 text-xs font-semibold">
            <a
              href="/account"
              className="flex flex-col items-center gap-1 hover:text-primary"
            >
              <User size={21} />
              {t.account}
            </a>
            <a
              href="/cart"
              className="flex items-center gap-2 hover:text-primary"
            >
              <span className="flex flex-col items-center gap-1">
                <ShoppingCart size={21} />
                {t.cart}
              </span>
              <span className="bg-primary px-1.5 py-1 text-primary-foreground">
                {cart.reduce((n, l) => n + l.quantity, 0)}
              </span>
            </a>
          </div>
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
              key={name}
              href={`/shop?category=${i}`}
              className="shrink-0 hover:text-primary"
            >
              {name}
            </a>
          ))}
        </nav>
        <div className="hidden border-t px-4 py-2 md:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <CompanyNavigation />
            <a href="/quote" className="text-sm font-semibold text-primary">
              {text("Request a quote", "اطلب عرض سعر")} ↗
            </a>
          </div>
        </div>
        <details className="group border-t md:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <Menu size={18} />
              {text("Company & help", "الشركة والمساعدة")}
            </span>
            <ChevronDown
              size={18}
              className="transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="space-y-5 border-t bg-muted p-5">
            <CompanyNavigation />
            <nav
              aria-label={text("Quick links", "روابط سريعة")}
              className="flex flex-wrap justify-center gap-5 text-sm"
            >
              <a href="/quote">{text("Request a quote", "اطلب عرض سعر")}</a>
              <a href="/delivery">{text("Delivery", "التوصيل")}</a>
              <a href="/returns">{text("Returns", "الإرجاع")}</a>
            </nav>
          </div>
        </details>
      </header>
    </>
  );
}
/** Before launch, visitors who are not staff see only the logo, language and the sign-up link. */
function PrelaunchHeader() {
  const { lang, setLang } = useStore();
  const text = useText();
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <a href={PRELAUNCH_PATH} aria-label={text("Home", "الرئيسية")}>
          <img
            src="/mis-logo.jpg"
            alt="Master Industrial Supplies"
            width={180}
            height={60}
            className="h-10 w-auto sm:h-12"
          />
        </a>
        <div className="flex items-center gap-3 text-sm font-semibold">
          <button
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            className="flex items-center gap-2 py-1"
          >
            <Globe size={16} />
            {lang === "en" ? "العربية" : "English"}
          </button>
          <a href={PRELAUNCH_PATH} className={button}>
            {text("Join the early list", "انضم إلى القائمة")}
          </a>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const { lang } = useStore();
  const text = useText();
  const restricted = useLaunchRestricted();
  if (restricted)
    return (
      <footer className="bg-secondary text-secondary-foreground">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-secondary-foreground/70">
          <span>© Master Industrial Supplies · contact@masteris.ly</span>
          <nav className="flex gap-4" aria-label={text("Legal", "قانوني")}>
            <a href={PRELAUNCH_PATH} className="hover:underline">
              {text("Opening soon", "قريباً")}
            </a>
            <a href="/privacy" className="hover:underline">
              {text("Privacy", "الخصوصية")}
            </a>
            <a href="/terms" className="hover:underline">
              {text("Website terms", "شروط الموقع")}
            </a>
          </nav>
        </div>
      </footer>
    );
  const groups = [
    {
      title: text("Explore", "استكشف"),
      links: [
        ["/shop", "Shop all products", "كل المنتجات"],
        ["/brands", "Our brands", "علاماتنا التجارية"],
        ["/account", "Professional account", "حساب مهني"],
        ["/quote", "Request a quote", "اطلب عرض سعر"],
        ["/cart", "Your cart", "سلتك"],
      ],
    },
    {
      title: text("Our company", "شركتنا"),
      links: [
        ["/about", "About us", "من نحن"],
        ["/services", "Services", "خدماتنا"],
        ["/contact", "Contact", "تواصل معنا"],
      ],
    },
    {
      title: text("Help & information", "المساعدة والمعلومات"),
      links: [
        ["/faq", "FAQs", "الأسئلة الشائعة"],
        ["/delivery", "Delivery", "التوصيل"],
        ["/returns", "Returns & warranty", "الإرجاع والضمان"],
        ["/privacy", "Privacy", "الخصوصية"],
        ["/terms", "Website terms", "شروط الموقع"],
      ],
    },
  ];
  return (
    <footer className="bg-secondary text-secondary-foreground">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <a href="/" className="font-display text-2xl font-bold">
            Master Industrial Supplies
          </a>
          <p className="mt-4 max-w-xs text-sm leading-7 text-secondary-foreground/60">
            {text(
              "Industrial tools, safety equipment and workplace essentials in Libya, for businesses and individuals.",
              "عدد صناعية ومعدات سلامة ومستلزمات أماكن العمل في ليبيا، للشركات والأفراد.",
            )}
          </p>
          <p className="mt-5 text-xs text-secondary-foreground/50">
            {catalogSource === "live"
              ? text(
                  "Orders are confirmed by our team · No online payment",
                  "يتم تأكيد الطلبات من فريقنا · لا دفع عبر الإنترنت",
                )
              : text(
                  "Frontend demo · No live orders or payments",
                  "واجهة تجريبية · لا طلبات أو دفعات فعلية",
                )}
          </p>
        </div>
        {groups.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <h2 className="mb-5 font-display text-lg font-bold">
              {group.title}
            </h2>
            <ul className="space-y-3 text-sm text-secondary-foreground/70">
              {group.links.map(([href, en, ar]) => (
                <li key={href}>
                  <a
                    className="hover:text-secondary-foreground hover:underline"
                    href={href}
                  >
                    {text(en!, ar!)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-secondary-foreground/15 px-4 py-5 text-center text-xs text-secondary-foreground/60">
        {T[lang].foot}
      </div>
    </footer>
  );
}

export function StoreShell({
  children,
  title,
  trail,
  company = false,
}: {
  children: ReactNode;
  title: string;
  trail?: string;
  company?: boolean;
}) {
  const { lang } = useStore();
  const text = useText();
  const t = T[lang];
  const restricted = useLaunchRestricted();
  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-background text-foreground"
    >
      <SiteHeader />
      <div className="border-b bg-secondary text-secondary-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8">
          <nav
            hidden={restricted}
            aria-label={text("Breadcrumb", "مسار التنقل")}
            className="mb-4 text-xs text-secondary-foreground/70"
          >
            <a href="/">{text("Home", "الرئيسية")}</a>
            {!company && (
              <>
                {" "}
                / <a href="/shop">{text("Shop", "المتجر")}</a>
              </>
            )}
            {trail && <> / {trail}</>}
          </nav>
          <h1 className="font-display text-4xl font-bold uppercase">{title}</h1>
        </div>
      </div>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-[45vh] max-w-7xl px-4 py-10"
      >
        {children}
      </main>
      <section className="border-y bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap gap-8 px-4 py-6 text-sm">
          <span className="flex items-center gap-2">
            <Truck className="text-primary" />
            {text("Delivery planning for Libya", "تخطيط التوصيل في ليبيا")}
          </span>
          <span className="flex items-center gap-2">
            <ShieldCheck className="text-primary" />
            {text("Supplies for professionals", "مستلزمات للمهنيين")}
          </span>
          <span className="text-muted-foreground">
            {catalogSource === "live"
              ? text(
                  "Prices in LYD · Delivery and taxes confirmed with your order",
                  "الأسعار بالدينار الليبي · يتم تأكيد التوصيل والضرائب مع طلبك",
                )
              : text(
                  "Demo catalog · Sample prices and availability",
                  "كتالوج تجريبي · الأسعار والتوفر أمثلة توضيحية",
                )}
          </span>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
export function availabilityLabel(
  p: Product,
  text: (en: string, ar: string) => string,
) {
  if (isPriceOnRequest(p))
    return text("Available on request", "متوفر عند الطلب");
  if (p.availability === "out_of_stock")
    return text("Out of stock", "غير متوفر");
  if (p.availability === "low_stock") return text("Low stock", "كمية محدودة");
  return text("In stock", "متوفر");
}
export function ProductCard({ product: p }: { product: Product }) {
  const { lang, add } = useStore();
  const text = useText();
  const Icon = icons[p.category]!;
  return (
    <article className="card-lift flex min-w-0 flex-col border bg-card">
      <a
        href={`/product/${p.id}`}
        className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted"
        aria-label={p.name[lang]}
      >
        {p.images[0] ? (
          <img
            src={p.images[0].url}
            alt={p.images[0].alt[lang]}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : (
          <Icon className="h-20 w-20 text-secondary/60" strokeWidth={1} />
        )}
        {p.brand && (
          <span className="absolute start-3 top-3 border bg-card px-2 py-1 text-[10px] font-bold uppercase">
            {p.brand}
          </span>
        )}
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
          className={`mt-3 text-xs ${isAvailable(p) || isPriceOnRequest(p) ? "text-muted-foreground" : "text-destructive"}`}
        >
          {availabilityLabel(p, text)}
        </span>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
          {isPriceOnRequest(p) ? (
            <>
              <span className="text-sm font-semibold">
                {text("Price on request", "السعر عند الطلب")}
              </span>
              <QuoteButton
                product={p}
                className={button}
                label={`${text("Request a quote", "اطلب عرض سعر")}: ${p.name[lang]}`}
              >
                {text("Quote", "عرض سعر")}
              </QuoteButton>
            </>
          ) : (
            <>
              <span className="text-2xl">
                <Money value={p.price} />
              </span>
              {isAvailable(p) ? (
                <button
                  onClick={() => add(p, p.minQuantity)}
                  className={button}
                  aria-label={`${text("Add to cart", "أضف للسلة")}: ${p.name[lang]}`}
                >
                  <ShoppingCart size={16} />
                  {text("Add", "أضف")}
                </button>
              ) : (
                <QuoteButton
                  product={p}
                  className={button}
                  label={`${text("Request a quote", "اطلب عرض سعر")}: ${p.name[lang]}`}
                >
                  {text("Quote", "عرض سعر")}
                </QuoteButton>
              )}
            </>
          )}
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

import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Search, ShoppingCart, User, Phone, Truck, ShieldCheck, Headset, FileText, Menu, Globe,
  HardHat, Wrench, Package, Warehouse, Zap, Gauge, Droplets, Cog, TrendingUp, ArrowRight, ArrowLeft,
} from "lucide-react";
import logo from "@/assets/mis_logo.jpg.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Master Industrial Supplies | الإمداد الصناعي المتقن" },
      { name: "description", content: "Industrial, safety and workplace supplies for businesses across Libya. Fast delivery, quotes for professionals." },
      { property: "og:title", content: "Master Industrial Supplies — Libya" },
      { property: "og:description", content: "Your B2B partner for industrial, safety and workplace equipment in Libya." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Lang = "en" | "ar";
const T = {
  en: {
    top: "Free delivery in Tripoli & Benghazi on orders over 1,500 LYD", call: "+218 91 000 0000",
    search: "Search 10,000+ products, brands, references…", account: "Account", cart: "Cart", all: "All categories",
    heroTag: "B2B supplier · Libya", heroTitle: ["Equip your business.", "Master every job."],
    heroText: "Industrial tools, safety gear, storage and workplace equipment — delivered across Libya.",
    shop: "Shop now", quote: "Request a quote", cats: "Shop by category", promos: "This week's deals",
    perks: [["Nationwide delivery", "Tripoli, Benghazi, Misrata & more"], ["Certified quality", "CE & ISO compliant products"], ["Expert advice", "Dedicated B2B advisors"], ["Pay on invoice", "Professional accounts"]],
    catList: ["Measurement & Control", "Fluid Transmission", "Automation & Electrical", "Safety & PPE", "Maintenance & Production", "Logistics & Workshop", "Industrial Performance", "Tooling"],
    products: [["Safety helmet EN397", "Hard hats"], ["Cordless drill 18V", "Power tools"], ["Steel shelving 5 levels", "Storage"], ["Pallet truck 2.5T", "Handling"]],
    add: "Add", from: "LYD", proTitle: "Open a professional account", proText: "Volume pricing, invoice payment and a dedicated advisor for your company.", proCta: "Create account",
    stats: [["10K+", "Products"], ["8", "Expert categories"], ["48h", "Delivery in major cities"], ["24/7", "Online ordering"]], ticker: ["Measurement", "Fluids", "Automation", "Safety", "Maintenance", "Logistics", "Performance", "Tooling"],
    foot: "© 2026 Master Industrial Supplies. All rights reserved.",
  },
  ar: {
    top: "توصيل مجاني في طرابلس وبنغازي للطلبات فوق 1,500 د.ل", call: "‎+218 91 000 0000",
    search: "ابحث بين أكثر من 10,000 منتج وعلامة تجارية…", account: "حسابي", cart: "السلة", all: "كل الأقسام",
    heroTag: "مورّد للشركات · ليبيا", heroTitle: ["جهّز عملك.", "وأتقن كل مهمة."],
    heroText: "أدوات صناعية، معدات سلامة، تخزين وتجهيزات مكاتب — توصيل إلى كل ليبيا.",
    shop: "تسوّق الآن", quote: "اطلب عرض سعر", cats: "تسوّق حسب القسم", promos: "عروض هذا الأسبوع",
    perks: [["توصيل لكل المدن", "طرابلس، بنغازي، مصراتة وغيرها"], ["جودة معتمدة", "منتجات مطابقة لمعايير CE و ISO"], ["استشارة خبراء", "مستشارون مخصصون للشركات"], ["الدفع بالفاتورة", "حسابات للمهنيين"]],
    catList: ["القياس والتحكم", "نقل السوائل", "الأتمتة والكهرباء", "السلامة ومعدات الوقاية", "الصيانة والإنتاج", "اللوجستيات والورشة", "الأداء الصناعي", "العدد والأدوات"],
    products: [["خوذة سلامة EN397", "خوذ واقية"], ["مثقاب لاسلكي 18 فولت", "عدد كهربائية"], ["رف معدني 5 طوابق", "تخزين"], ["رافعة منصات 2.5 طن", "مناولة"]],
    add: "أضف", from: "د.ل", proTitle: "افتح حساباً مهنياً", proText: "أسعار الكميات، الدفع بالفاتورة ومستشار مخصص لشركتك.", proCta: "إنشاء حساب",
    stats: [["+10K", "منتج"], ["8", "أقسام متخصصة"], ["48س", "توصيل للمدن الكبرى"], ["24/7", "طلب أونلاين"]], ticker: ["القياس", "السوائل", "الأتمتة", "السلامة", "الصيانة", "اللوجستيات", "الأداء", "الأدوات"],
    foot: "© 2026 الإمداد الصناعي المتقن. جميع الحقوق محفوظة.",
  },
} as const;

const catIcons = [Gauge, Droplets, Zap, HardHat, Cog, Warehouse, TrendingUp, Wrench];
const prodIcons = [HardHat, Wrench, Warehouse, Package];
const prices = ["45", "389", "620", "1,150"];
const perkIcons = [Truck, ShieldCheck, Headset, FileText];

function Index() {
  const [lang, setLang] = useState<Lang>("en");
  const t = T[lang];
  const rtl = lang === "ar";
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [lang, rtl]);
  const Arrow = rtl ? ArrowLeft : ArrowRight;

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="min-h-screen bg-background font-sans text-foreground">
      <div className="bg-secondary text-secondary-foreground text-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2">
          <span className="truncate">{t.top}</span>
          <div className="flex items-center gap-4">
            <span className="hidden items-center gap-1 sm:flex"><Phone className="h-3 w-3" />{t.call}</span>
            <button onClick={() => setLang(rtl ? "en" : "ar")} className="flex items-center gap-1 font-semibold hover:text-primary">
              <Globe className="h-3.5 w-3.5" />{rtl ? "English" : "العربية"}
            </button>
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-20 border-b bg-card">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <img src={logo.url} alt="Master Industrial Supplies" width={180} height={60} className="h-10 w-auto sm:h-12" />
          <div className="relative hidden flex-1 md:block">
            <input placeholder={t.search} className="w-full rounded-sm border-2 border-secondary bg-background py-2.5 pe-12 ps-4 text-sm outline-none focus:border-primary" />
            <button aria-label="search" className="absolute end-0 top-0 flex h-full w-11 items-center justify-center bg-primary text-primary-foreground"><Search className="h-4 w-4" /></button>
          </div>
          <nav className="ms-auto flex items-center gap-1 text-sm">
            <a className="flex flex-col items-center px-3 py-1 hover:text-primary"><User className="h-5 w-5" /><span className="text-xs">{t.account}</span></a>
            <a className="relative flex flex-col items-center px-3 py-1 hover:text-primary"><ShoppingCart className="h-5 w-5" /><span className="text-xs">{t.cart}</span>
              <span className="absolute end-1 top-0 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">0</span></a>
          </nav>
        </div>
        <div className="border-t">
          <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-4 text-sm font-medium">
            <span className="clip-slant flex shrink-0 items-center gap-2 bg-primary py-2.5 pe-8 ps-4 text-primary-foreground"><Menu className="h-4 w-4" />{t.all}</span>
            {t.catList.slice(0, 6).map((c) => <a key={c} className="shrink-0 py-2.5 hover:text-primary">{c}</a>)}
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-secondary text-secondary-foreground">
        <div className="slash-stripe pointer-events-none absolute inset-y-0 end-0 w-1/2 opacity-30 [mask-image:linear-gradient(to_left,black,transparent)] rtl:[mask-image:linear-gradient(to_right,black,transparent)]" />
        <span aria-hidden className="text-outline pointer-events-none absolute -bottom-10 start-4 select-none font-display text-[12rem] font-bold leading-none md:text-[18rem]">M/S</span>
        <div className="rise relative mx-auto grid max-w-7xl gap-8 px-4 py-14 md:grid-cols-[1.3fr_1fr] md:py-16">
          <div>
            <span className="inline-block border-s-4 border-primary ps-3 text-xs font-semibold uppercase tracking-widest text-primary">{t.heroTag}</span>
            <h1 className="mt-4 font-display text-4xl font-bold uppercase leading-[1.05] sm:text-6xl rtl:normal-case">
              {t.heroTitle[0]}<br /><span className="text-primary">{t.heroTitle[1]}</span>
            </h1>
            <p className="mt-4 max-w-lg text-secondary-foreground/75">{t.heroText}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a className="clip-slant inline-flex items-center gap-2 bg-primary py-3 pe-10 ps-6 font-semibold text-primary-foreground hover:opacity-90">{t.shop}<Arrow className="h-4 w-4" /></a>
              <a className="inline-flex items-center gap-2 border border-secondary-foreground/30 px-6 py-3 font-semibold hover:border-primary">{t.quote}</a>
            </div>
          </div>
          <div className="hidden grid-cols-2 gap-3 md:grid">
            {catIcons.slice(0, 4).map((I, i) => (
              <div key={i} className="slash-sweep flex h-36 flex-col justify-between border border-secondary-foreground/15 bg-secondary-foreground/5 p-5">
                <div className="flex items-start justify-between"><I className="h-10 w-10 text-primary" strokeWidth={1.5} /><span className="font-display text-sm text-secondary-foreground/40">0{i + 1}</span></div>
                <span className="text-sm font-semibold">{t.catList[i]}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="overflow-hidden bg-primary py-2 text-primary-foreground" aria-hidden>
        <div className="marquee flex w-max gap-8 font-display text-lg font-bold uppercase">
          {[...t.ticker, ...t.ticker, ...t.ticker, ...t.ticker].map((w, i) => <span key={i} className="flex items-center gap-8">{w}<span className="opacity-50">/</span></span>)}
        </div>
      </div>

      <section className="border-b bg-card">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-5 md:grid-cols-4">
          {t.perks.map(([a, b], i) => { const I = perkIcons[i]!; return (
            <div key={a} className="flex items-center gap-3"><I className="h-7 w-7 shrink-0 text-primary" strokeWidth={1.5} />
              <div><p className="text-sm font-semibold">{a}</p><p className="text-xs text-muted-foreground">{b}</p></div></div>
          ); })}
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-14 px-4 py-12">
        <section>
          <SectionTitle>{t.cats}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {t.catList.map((c, i) => { const I = catIcons[i]!; return (
              <a key={c} className="card-lift group flex items-center gap-3 border bg-card p-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center bg-accent text-accent-foreground group-hover:bg-primary group-hover:text-primary-foreground"><I className="h-6 w-6" strokeWidth={1.6} /></span>
                <span className="text-sm font-semibold">{c}</span>
                <span className="ms-auto font-display text-xs text-muted-foreground">0{i + 1}</span>
              </a>
            ); })}
          </div>
        </section>

        <section>
          <SectionTitle>{t.promos}</SectionTitle>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {t.products.map(([n, c], i) => { const I = prodIcons[i]!; return (
              <div key={n} className="card-lift relative flex flex-col border bg-card">
                <span className="clip-slant absolute start-0 top-3 bg-primary py-0.5 pe-5 ps-2 text-xs font-bold text-primary-foreground">-15%</span>
                <div className="flex aspect-[4/3] items-center justify-center bg-muted"><I className="h-16 w-16 text-secondary/70" strokeWidth={1.2} /></div>
                <div className="flex flex-1 flex-col p-4">
                  <span className="text-xs text-muted-foreground">{c}</span>
                  <p className="mt-1 font-semibold leading-snug">{n}</p>
                  <div className="mt-auto flex items-end justify-between pt-4">
                    <p className="font-display text-2xl font-bold">{prices[i]} <span className="text-sm">{t.from}</span></p>
                    <button className="flex items-center gap-1 bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground hover:bg-primary"><ShoppingCart className="h-3.5 w-3.5" />{t.add}</button>
                  </div>
                </div>
              </div>
            ); })}
          </div>
        </section>

        <section className="grid grid-cols-2 border-y md:grid-cols-4">
          {t.stats.map(([n, l], i) => (
            <div key={l} className={`px-4 py-6 ${i ? "md:border-s" : ""}`}>
              <p className="font-display text-5xl font-bold text-primary">{n}</p>
              <p className="mt-1 text-sm font-medium text-muted-foreground">{l}</p>
            </div>
          ))}
        </section>

        <section className="relative overflow-hidden bg-primary p-8 text-primary-foreground md:p-12">
          <div className="slash-stripe absolute inset-0 opacity-20" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div><h2 className="font-display text-3xl font-bold">{t.proTitle}</h2><p className="mt-2 max-w-xl opacity-90">{t.proText}</p></div>
            <a className="inline-flex shrink-0 items-center gap-2 bg-secondary px-6 py-3 font-semibold text-secondary-foreground">{t.proCta}<Arrow className="h-4 w-4" /></a>
          </div>
        </section>
      </main>

      <footer className="bg-secondary py-8 text-center text-sm text-secondary-foreground/70">
        <p className="font-display text-lg font-bold text-secondary-foreground">{rtl ? "الإمداد الصناعي المتقن" : "Master Industrial Supplies"}</p>
        <p className="mt-1">{t.foot}</p>
      </footer>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-5 flex items-center gap-3 font-display text-2xl font-bold uppercase rtl:normal-case">
      <span className="h-6 w-1.5 -skew-x-12 bg-primary" />{children}
    </h2>
  );
}

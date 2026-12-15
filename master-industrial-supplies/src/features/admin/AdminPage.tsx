import { useState } from "react";
import {
  BarChart3,
  Bell,
  Box,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  Search,
  Settings,
  ShoppingCart,
  Users,
  X,
} from "lucide-react";
import { useStore } from "@/features/store/state";

type NavItem = {
  id: string;
  label: { en: string; ar: string };
  icon: typeof LayoutDashboard;
};

const navItems: NavItem[] = [
  {
    id: "overview",
    label: { en: "Overview", ar: "نظرة عامة" },
    icon: LayoutDashboard,
  },
  {
    id: "orders",
    label: { en: "Orders", ar: "الطلبات" },
    icon: ShoppingCart,
  },
  {
    id: "products",
    label: { en: "Products", ar: "المنتجات" },
    icon: Package,
  },
  {
    id: "inventory",
    label: { en: "Inventory", ar: "المخزون" },
    icon: Box,
  },
  {
    id: "customers",
    label: { en: "Customers", ar: "العملاء" },
    icon: Users,
  },
  {
    id: "messages",
    label: { en: "Messages", ar: "الرسائل" },
    icon: MessageSquare,
  },
  {
    id: "reports",
    label: { en: "Reports", ar: "التقارير" },
    icon: BarChart3,
  },
];

const orders = [
  { id: "#MIS-1048", customer: "Al-Madar Engineering", total: "2,450 LYD", status: "Processing" },
  { id: "#MIS-1047", customer: "Tripoli Industrial Co.", total: "1,180 LYD", status: "Shipped" },
  { id: "#MIS-1046", customer: "Libya Safety Services", total: "890 LYD", status: "Delivered" },
  { id: "#MIS-1045", customer: "Northport Workshop", total: "3,210 LYD", status: "Pending" },
];

export function AdminPage() {
  const { lang, setLang } = useStore();
  const [active, setActive] = useState("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const rtl = lang === "ar";
  const text = (en: string, ar: string) => (rtl ? ar : en);

  const activeLabel =
    navItems.find((item) => item.id === active)?.label[lang] ?? text("Overview", "نظرة عامة");

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="min-h-screen bg-[#f4f5f2] text-foreground">
      {mobileOpen && (
        <button
          aria-label={text("Close navigation", "إغلاق التنقل")}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 z-50 flex w-64 flex-col bg-secondary text-secondary-foreground transition-transform lg:translate-x-0 ${
          rtl
            ? mobileOpen
              ? "translate-x-0"
              : "translate-x-full"
            : mobileOpen
              ? "translate-x-0"
              : "-translate-x-full"
        } ${rtl ? "right-0" : "left-0"}`}
      >
        <div className="flex h-20 items-center gap-3 border-b border-secondary-foreground/10 px-5">
          <div className="flex h-10 w-10 items-center justify-center bg-primary font-display text-sm font-bold text-primary-foreground">
            M/S
          </div>
          <div>
            <p className="font-display text-sm font-bold">MIS</p>
            <p className="text-xs text-secondary-foreground/60">
              {text("Administration", "الإدارة")}
            </p>
          </div>
          <button
            className="ms-auto lg:hidden"
            aria-label={text("Close navigation", "إغلاق التنقل")}
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label={text("Admin navigation", "تنقل الإدارة")}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const selected = item.id === active;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActive(item.id);
                  setMobileOpen(false);
                }}
                className={`flex w-full items-center gap-3 px-3 py-3 text-sm transition-colors ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-secondary-foreground/70 hover:bg-secondary-foreground/10 hover:text-secondary-foreground"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={1.7} />
                {item.label[lang]}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          className="flex items-center gap-3 border-t border-secondary-foreground/10 px-6 py-5 text-sm text-secondary-foreground/70 hover:text-secondary-foreground"
        >
          <Settings className="h-5 w-5" strokeWidth={1.7} />
          {text("Settings", "الإعدادات")}
        </button>
      </aside>

      <div className={rtl ? "lg:mr-64" : "lg:ml-64"}>
        <header className="sticky top-0 z-30 flex h-20 items-center gap-3 border-b bg-card px-4 md:px-7">
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center border lg:hidden"
            aria-label={text("Open navigation", "فتح التنقل")}
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="h-10 w-full border bg-background ps-10 pe-3 text-sm outline-none focus:border-primary"
              placeholder={text("Search administration…", "البحث في الإدارة…")}
            />
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "ar" : "en")}
            className="hidden h-10 items-center gap-2 border px-3 text-sm sm:flex"
          >
            {lang === "en" ? "العربية" : "English"}
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={text("Notifications", "الإشعارات")}
            className="relative flex h-10 w-10 items-center justify-center border"
          >
            <Bell className="h-5 w-5" />
            <span className="absolute end-2 top-2 h-2 w-2 rounded-full bg-primary" />
          </button>
          <div className="hidden items-center gap-3 sm:flex">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
              MA
            </div>
            <div className="hidden xl:block">
              <p className="text-sm font-semibold">{text("Admin User", "المستخدم الإداري")}</p>
              <p className="text-xs text-muted-foreground">{text("Administrator", "مدير النظام")}</p>
            </div>
          </div>
        </header>

        <main className="p-4 md:p-7">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-primary">
                MIS {text("Admin", "الإدارة")}
              </p>
              <h1 className="font-display text-3xl font-bold uppercase">{activeLabel}</h1>
            </div>
            {active === "overview" && (
              <button
                type="button"
                className="hidden h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-primary-foreground sm:flex"
              >
                <ClipboardList className="h-4 w-4" />
                {text("Create report", "إنشاء تقرير")}
              </button>
            )}
          </div>

          {active === "overview" ? (
            <Overview text={text} />
          ) : (
            <SectionPlaceholder
              title={activeLabel}
              text={text(
                "This section is ready for the next implementation phase.",
                "هذا القسم جاهز لمرحلة التنفيذ التالية.",
              )}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function Overview({
  text,
}: {
  text: (en: string, ar: string) => string;
}) {
  const stats = [
    { label: text("Total revenue", "إجمالي الإيرادات"), value: "48,290 LYD", change: "+12.5%", icon: BarChart3 },
    { label: text("Orders", "الطلبات"), value: "248", change: "+8.2%", icon: ShoppingCart },
    { label: text("Customers", "العملاء"), value: "1,429", change: "+5.1%", icon: Users },
    { label: text("Products", "المنتجات"), value: "86", change: "+3.4%", icon: Package },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.label} className="border bg-card p-5">
              <div className="mb-5 flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center bg-accent">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <span className="bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                  {stat.change}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="mt-1 font-display text-2xl font-bold">{stat.value}</p>
            </article>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <article className="border bg-card">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="font-display text-lg font-bold">
              {text("Recent orders", "الطلبات الأخيرة")}
            </h2>
            <button type="button" className="text-sm font-semibold text-primary">
              {text("View all", "عرض الكل")}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 text-start font-medium">{text("Order", "الطلب")}</th>
                  <th className="px-5 py-3 text-start font-medium">{text("Customer", "العميل")}</th>
                  <th className="px-5 py-3 text-start font-medium">{text("Total", "الإجمالي")}</th>
                  <th className="px-5 py-3 text-start font-medium">{text("Status", "الحالة")}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-t">
                    <td className="px-5 py-4 font-semibold">{order.id}</td>
                    <td className="px-5 py-4">{order.customer}</td>
                    <td className="px-5 py-4">{order.total}</td>
                    <td className="px-5 py-4">
                      <span className="bg-accent px-2 py-1 text-xs">{order.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="border bg-card p-5">
          <h2 className="mb-5 font-display text-lg font-bold">
            {text("Inventory overview", "نظرة عامة على المخزون")}
          </h2>
          <div className="space-y-5">
            {[
              [text("In stock", "متوفر"), 68, "bg-primary"],
              [text("Low stock", "مخزون منخفض"), 14, "bg-amber-500"],
              [text("Out of stock", "غير متوفر"), 4, "bg-destructive"],
            ].map(([label, count, color]) => (
              <div key={String(label)}>
                <div className="mb-2 flex justify-between text-sm">
                  <span>{label}</span>
                  <span className="font-semibold">{count}</span>
                </div>
                <div className="h-2 overflow-hidden bg-muted">
                  <div
                    className={`h-full ${color}`}
                    style={{ width: `${Math.min(100, Number(count) * 1.3)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}

function SectionPlaceholder({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  return (
    <section className="flex min-h-[420px] items-center justify-center border bg-card p-8 text-center">
      <div>
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center bg-accent">
          <Package className="h-7 w-7 text-primary" />
        </div>
        <h2 className="font-display text-2xl font-bold">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      </div>
    </section>
  );
}

import { useStore } from "@/features/store/state";

const links = [
  ["/about", "About us", "من نحن"],
  ["/services", "Services", "خدماتنا"],
  ["/faq", "FAQs", "الأسئلة الشائعة"],
  ["/contact", "Contact", "تواصل معنا"],
] as const;

export function CompanyNavigation({ current }: { current?: string }) {
  const { lang } = useStore();
  return (
    <nav
      aria-label={lang === "en" ? "Company" : "الشركة"}
      className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm"
    >
      {links.map(([href, en, ar]) => (
        <a
          key={href}
          href={href}
          aria-current={current === href ? "page" : undefined}
          className="py-1 hover:text-primary aria-[current=page]:text-primary"
        >
          {lang === "en" ? en : ar}
        </a>
      ))}
    </nav>
  );
}

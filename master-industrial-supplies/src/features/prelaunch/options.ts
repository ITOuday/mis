// Answer options of the pre-launch form, with English and Arabic labels. The values must match
// the checks in supabase/migrations/20261222090000_prelaunch_signups.sql.

export type Option<V extends string = string> = {
  value: V;
  en: string;
  ar: string;
};

/** Top-level departments (slugs of public.categories, same order as the shop menu) + other. */
export const categoryOptions: Option[] = [
  {
    value: "measurement-control",
    en: "Measurement & Control",
    ar: "القياس والتحكم",
  },
  { value: "fluid-transmission", en: "Fluid Transmission", ar: "نقل السوائل" },
  {
    value: "automation-electrical",
    en: "Automation & Electrical",
    ar: "الأتمتة والكهرباء",
  },
  { value: "safety-ppe", en: "Safety & PPE", ar: "السلامة ومعدات الوقاية" },
  {
    value: "maintenance-production",
    en: "Maintenance & Production",
    ar: "الصيانة والإنتاج",
  },
  {
    value: "logistics-workshop",
    en: "Logistics & Workshop",
    ar: "اللوجستيات والورشة",
  },
  {
    value: "industrial-performance",
    en: "Industrial Performance",
    ar: "الأداء الصناعي",
  },
  { value: "tooling", en: "Tooling", ar: "العدد والأدوات" },
  { value: "other", en: "Something else", ar: "شيء آخر" },
];

export const customerTypeOptions: Option[] = [
  {
    value: "business",
    en: "A business or organization",
    ar: "شركة أو مؤسسة",
  },
  { value: "personal", en: "Myself (personal use)", ar: "نفسي (استخدام شخصي)" },
];

export const sectorOptions: Option[] = [
  { value: "oil_gas", en: "Oil & gas", ar: "النفط والغاز" },
  { value: "construction", en: "Construction", ar: "البناء والمقاولات" },
  { value: "manufacturing", en: "Manufacturing", ar: "التصنيع" },
  {
    value: "energy_utilities",
    en: "Electricity & utilities",
    ar: "الكهرباء والمرافق",
  },
  { value: "water", en: "Water & environment", ar: "المياه والبيئة" },
  {
    value: "food_agriculture",
    en: "Food & agriculture",
    ar: "الأغذية والزراعة",
  },
  { value: "healthcare", en: "Healthcare", ar: "الرعاية الصحية" },
  {
    value: "maintenance_workshop",
    en: "Maintenance & workshops",
    ar: "الصيانة والورش",
  },
  {
    value: "trading_resale",
    en: "Trading & resale",
    ar: "التجارة وإعادة البيع",
  },
  { value: "public_sector", en: "Public sector", ar: "القطاع العام" },
  { value: "other", en: "Other", ar: "أخرى" },
];

export const frequencyOptions: Option[] = [
  { value: "weekly", en: "Every week", ar: "كل أسبوع" },
  { value: "monthly", en: "Every month", ar: "كل شهر" },
  { value: "quarterly", en: "Every few months", ar: "كل بضعة أشهر" },
  { value: "yearly", en: "Once or twice a year", ar: "مرة أو مرتين في السنة" },
  { value: "one_off", en: "For one project", ar: "لمشروع واحد" },
];

export const orderSizeOptions: Option[] = [
  { value: "under_1k", en: "Under 1,000 LYD", ar: "أقل من 1,000 د.ل" },
  { value: "1k_5k", en: "1,000 – 5,000 LYD", ar: "1,000 – 5,000 د.ل" },
  { value: "5k_20k", en: "5,000 – 20,000 LYD", ar: "5,000 – 20,000 د.ل" },
  { value: "over_20k", en: "Over 20,000 LYD", ar: "أكثر من 20,000 د.ل" },
];

export const channelOptions: Option[] = [
  { value: "local_shops", en: "Local shops", ar: "المحلات المحلية" },
  {
    value: "distributors",
    en: "Distributors or agents",
    ar: "الموزعون أو الوكلاء",
  },
  { value: "direct_import", en: "We import ourselves", ar: "نستورد بأنفسنا" },
  { value: "online", en: "Online", ar: "عبر الإنترنت" },
  { value: "other", en: "Other", ar: "أخرى" },
];

export const contactMethodOptions: Option[] = [
  { value: "phone", en: "Phone call", ar: "اتصال هاتفي" },
  { value: "whatsapp", en: "WhatsApp", ar: "واتساب" },
  { value: "email", en: "Email", ar: "البريد الإلكتروني" },
];

export const statusOptions: Option[] = [
  { value: "new", en: "New", ar: "جديد" },
  { value: "contacted", en: "Contacted", ar: "تم التواصل" },
  { value: "spam", en: "Spam", ar: "رسائل مزعجة" },
];

/** Label of a stored value in the given language ("—" when empty, the raw value if unknown). */
export function labelOf(
  options: Option[],
  value: string | null | undefined,
  lang: "en" | "ar",
): string {
  if (!value) return "—";
  const found = options.find((o) => o.value === value);
  return found ? found[lang] : value;
}

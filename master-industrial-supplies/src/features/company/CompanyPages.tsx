import { useStore } from "@/features/store/state";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Wrench,
  HardHat,
  Warehouse,
  Gauge,
  PackageSearch,
  ClipboardList,
  Truck,
  Headset,
  Check,
  Building2,
  MapPin,
  MessageSquare,
  CircleHelp,
  ChevronDown,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { StoreShell, button, input, panel, useText } from "@/features/store/ui";
import { CompanyNavigation } from "./navigation";

type Card = { icon: LucideIcon; title: string; description: string };
function Cards({ items }: { items: Card[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ icon: Icon, title, description }, i) => (
        <article key={title} className="card-lift border bg-card p-6">
          <div className="mb-8 flex items-start justify-between">
            <Icon size={32} strokeWidth={1.3} className="text-primary" />
            <span className="font-display text-sm text-muted-foreground">
              0{i + 1}
            </span>
          </div>
          <h3 className="font-display text-2xl font-bold">{title}</h3>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            {description}
          </p>
        </article>
      ))}
    </div>
  );
}
function Heading({
  tag,
  title,
  children,
}: {
  tag: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-7 max-w-2xl">
      <p className="mb-3 border-s-4 border-primary ps-3 text-xs font-semibold uppercase tracking-widest text-primary">
        {tag}
      </p>
      <h2 className="font-display text-3xl font-bold sm:text-4xl">{title}</h2>
      {children && (
        <p className="mt-4 leading-8 text-muted-foreground">{children}</p>
      )}
    </div>
  );
}
function CallToAction() {
  const text = useText();
  return (
    <section className="relative overflow-hidden bg-secondary p-7 text-secondary-foreground md:p-10">
      <div className="slash-stripe pointer-events-none absolute inset-0 opacity-10" />
      <div className="relative flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-3xl font-bold">
            {text("Let’s equip your next project.", "لنجهّز مشروعك القادم.")}
          </h2>
          <p className="mt-3 text-sm text-secondary-foreground/70">
            {text(
              "Explore the catalog or tell us what your team needs.",
              "تصفح الكتالوج أو أخبرنا باحتياجات فريقك.",
            )}
          </p>
        </div>
        <a href="/contact" className={`${button} shrink-0`}>
          {text("Talk to us", "تواصل معنا")}
          <ArrowRight size={16} className="rtl:rotate-180" />
        </a>
      </div>
    </section>
  );
}
function CompanyShell({
  title,
  current,
  children,
}: {
  title: string;
  current: string;
  children: ReactNode;
}) {
  return (
    <StoreShell title={title} trail={title} company>
      <div className="mb-10 border-b pb-5">
        <CompanyNavigation current={current} />
      </div>
      <div className="space-y-14">{children}</div>
    </StoreShell>
  );
}
export function AboutPage() {
  const text = useText();
  return (
    <CompanyShell title={text("About us", "من نحن")} current="/about">
      <section className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
        <div>
          <Heading
            tag={text(
              "Master Industrial Supplies · Libya",
              "الإمداد الصناعي المتقن · ليبيا",
            )}
            title={text(
              "Practical supplies. A professional focus.",
              "مستلزمات عملية. وتركيز على احتياجات المهنيين.",
            )}
          >
            {text(
              "Master Industrial Supplies brings industrial tools, safety gear and workplace equipment together in one place for businesses in Libya. Our focus is simple: make it easier to identify the right supplies for the job.",
              "يجمع الإمداد الصناعي المتقن العدد الصناعية ومعدات السلامة وتجهيزات أماكن العمل في مكان واحد للشركات في ليبيا. هدفنا بسيط: تسهيل اختيار المستلزمات المناسبة لكل مهمة.",
            )}
          </Heading>
          <a href="/shop" className={button}>
            {text("Explore our range", "استكشف منتجاتنا")}
            <ArrowRight size={16} className="rtl:rotate-180" />
          </a>
        </div>
        <div className="relative overflow-hidden border bg-secondary p-8 text-secondary-foreground">
          <div className="slash-stripe pointer-events-none absolute inset-0 opacity-10" />
          <Building2
            size={64}
            strokeWidth={1}
            className="relative mb-10 text-primary"
          />
          <p className="relative font-display text-4xl font-bold uppercase">
            {text("Built around the way you work.", "مصمّم لطبيعة عملك.")}
          </p>
          <p className="relative mt-5 text-sm leading-7 text-secondary-foreground/70">
            {text(
              "From the workshop floor to the warehouse, useful equipment starts with understanding the task.",
              "من أرضية الورشة إلى المستودع، يبدأ اختيار المعدات المفيدة بفهم المهمة.",
            )}
          </p>
        </div>
      </section>
      <section>
        <Heading
          tag={text("Our approach", "نهجنا")}
          title={text("Clarity at every step", "وضوح في كل خطوة")}
        >
          {text(
            "A straightforward approach to industrial purchasing, with product information and requirements at the centre of every decision.",
            "نهج واضح للمشتريات الصناعية، يضع معلومات المنتج ومتطلبات العمل في صميم كل قرار.",
          )}
        </Heading>
        <Cards
          items={[
            {
              icon: Gauge,
              title: text("Fit for purpose", "ملائم للمهمة"),
              description: text(
                "Start with the application, operating conditions and technical reference—not just the product name.",
                "نبدأ بالاستخدام وظروف التشغيل والمرجع الفني، وليس باسم المنتج فقط.",
              ),
            },
            {
              icon: HardHat,
              title: text("Safety in focus", "السلامة أولاً"),
              description: text(
                "Check protection levels and relevant specifications against the needs of your workplace.",
                "نراجع مستويات الحماية والمواصفات ذات الصلة وفق احتياجات مكان العمل.",
              ),
            },
            {
              icon: ClipboardList,
              title: text("Clear requirements", "متطلبات واضحة"),
              description: text(
                "Bring quantities, sizes and references together to simplify purchasing discussions.",
                "نجمع الكميات والمقاسات والمراجع لتسهيل مناقشة احتياجات الشراء.",
              ),
            },
            {
              icon: Headset,
              title: text("A helpful dialogue", "حوار مفيد"),
              description: text(
                "Ask questions before choosing equipment, especially for specialist or critical applications.",
                "اطرح أسئلتك قبل اختيار المعدات، خصوصاً للاستخدامات المتخصصة أو الحساسة.",
              ),
            },
          ]}
        />
      </section>
      <section className="grid gap-8 border-y py-10 md:grid-cols-2">
        <Heading
          tag={text("Who we serve", "من نخدم")}
          title={text(
            "For the people who keep work moving",
            "لمن يحافظون على استمرارية العمل",
          )}
        >
          {text(
            "A range organised for professional purchasing, whether you are planning a workshop, maintaining equipment or preparing a worksite.",
            "مجموعة منظمة للمشتريات المهنية، سواء كنت تخطط لتجهيز ورشة أو صيانة معدات أو إعداد موقع عمل.",
          )}
        </Heading>
        <ul className="grid gap-4 sm:grid-cols-2">
          {[
            ["Maintenance teams", "فرق الصيانة"],
            ["Workshops & production", "الورش والإنتاج"],
            ["Construction & contractors", "البناء والمقاولون"],
            ["Warehouses & logistics", "المستودعات واللوجستيات"],
          ].map(([en, ar]) => (
            <li
              key={en}
              className="flex items-center gap-3 border bg-card p-4 text-sm font-semibold"
            >
              <Check size={18} className="shrink-0 text-primary" />
              {text(en!, ar!)}
            </li>
          ))}
        </ul>
      </section>
      <CallToAction />
    </CompanyShell>
  );
}
export function ServicesPage() {
  const text = useText();
  return (
    <CompanyShell title={text("Our services", "خدماتنا")} current="/services">
      <section>
        <Heading
          tag={text("Support beyond the product", "دعم يتجاوز المنتج")}
          title={text(
            "From a requirement to a better-equipped workplace",
            "من تحديد الاحتياج إلى تجهيز مكان العمل",
          )}
        >
          {text(
            "Explore how we approach sourcing and supply for professional teams. Specific availability, pricing, delivery and service scope must be confirmed before any order.",
            "تعرّف على نهجنا في توفير المستلزمات للفرق المهنية. يجب تأكيد التوفر والأسعار والتوصيل ونطاق الخدمة قبل أي طلب.",
          )}
        </Heading>
        <Cards
          items={[
            {
              icon: PackageSearch,
              title: text("Product sourcing", "توفير المنتجات"),
              description: text(
                "Start with a part number, specification or application. Outline your requirements so suitable options can be discussed.",
                "ابدأ برقم القطعة أو المواصفات أو الاستخدام. حدد احتياجاتك لمناقشة الخيارات المناسبة.",
              ),
            },
            {
              icon: ClipboardList,
              title: text("Project & bulk supply", "توريد المشاريع والكميات"),
              description: text(
                "Organise multi-item requirements, quantities and delivery priorities for a workshop or project purchasing plan.",
                "نظّم احتياجات الأصناف والكميات وأولويات التوصيل ضمن خطة مشتريات الورشة أو المشروع.",
              ),
            },
            {
              icon: Truck,
              title: text("Delivery planning", "تخطيط التوصيل"),
              description: text(
                "Share your city, destination and preferred schedule. Delivery coverage, charges and timing require confirmation.",
                "حدد المدينة والوجهة والموعد المفضل. نطاق التوصيل ورسومه ومواعيده تخضع للتأكيد.",
              ),
            },
            {
              icon: Headset,
              title: text("Selection guidance", "المساعدة في الاختيار"),
              description: text(
                "Compare references and product information. Specialist applications may require advice from a qualified professional.",
                "قارن المراجع ومعلومات المنتجات. قد تتطلب الاستخدامات المتخصصة استشارة مختص مؤهل.",
              ),
            },
          ]}
        />
      </section>
      <section className="grid gap-8 md:grid-cols-2">
        <div>
          <Heading
            tag={text("Our range", "مجموعة منتجاتنا")}
            title={text(
              "A connected range for daily operations",
              "مجموعة متكاملة للعمليات اليومية",
            )}
          />
          <div className="space-y-4">
            {[
              [
                Wrench,
                "Tools & maintenance",
                "العدد والصيانة",
                "/shop?category=7",
              ],
              [
                HardHat,
                "Safety & PPE",
                "السلامة ومعدات الوقاية",
                "/shop?category=3",
              ],
              [
                Warehouse,
                "Storage & handling",
                "التخزين والمناولة",
                "/shop?category=5",
              ],
              [
                Gauge,
                "Measurement & control",
                "القياس والتحكم",
                "/shop?category=0",
              ],
            ].map(([Icon, en, ar, href]) => {
              const I = Icon as LucideIcon;
              return (
                <a
                  key={String(href)}
                  href={String(href)}
                  className="flex items-center gap-4 border bg-card p-4 text-sm font-semibold hover:border-primary"
                >
                  <I size={22} className="text-primary" />
                  {text(String(en), String(ar))}
                  <ArrowRight size={16} className="ms-auto rtl:rotate-180" />
                </a>
              );
            })}
          </div>
        </div>
        <div className="bg-accent p-7 md:p-9">
          <h3 className="font-display text-2xl font-bold">
            {text("What to include in an enquiry", "ما الذي تتضمنه رسالتك؟")}
          </h3>
          <ul className="mt-6 space-y-5 text-sm leading-7">
            {[
              [
                "Product references or a clear description of the application",
                "مراجع المنتجات أو وصف واضح للاستخدام",
              ],
              [
                "Required quantities, sizes and specifications",
                "الكميات والمقاسات والمواصفات المطلوبة",
              ],
              [
                "Delivery city and preferred timeline",
                "مدينة التوصيل والموعد المفضل",
              ],
              [
                "Any documents or compliance requirements to check",
                "أي مستندات أو متطلبات مطابقة تحتاج إلى مراجعة",
              ],
            ].map(([en, ar]) => (
              <li key={en} className="flex gap-3">
                <Check size={18} className="mt-1 shrink-0 text-primary" />
                {text(en!, ar!)}
              </li>
            ))}
          </ul>
          <a href="/contact" className={`${button} mt-7`}>
            {text("Prepare an enquiry", "جهّز استفسارك")}
          </a>
        </div>
      </section>
      <CallToAction />
    </CompanyShell>
  );
}

const questions = [
  [
    "Catalog & products",
    "الكتالوج والمنتجات",
    [
      [
        "How do I find a product?",
        "كيف أجد منتجاً؟",
        "Use search with a product name, brand or reference. You can also browse departments and filter by subcategory, stock or price.",
        "استخدم البحث باسم المنتج أو العلامة أو المرجع. يمكنك أيضاً تصفح الأقسام والتصفية حسب القسم الفرعي أو التوفر أو السعر.",
      ],
      [
        "Are the listed prices and stock final?",
        "هل الأسعار والمخزون نهائية؟",
        "Not yet. This website currently uses sample catalog data. Product details, stock, prices and specifications must be confirmed before a real purchase.",
        "ليس بعد. يستخدم الموقع حالياً بيانات تجريبية. يجب تأكيد تفاصيل المنتجات والمخزون والأسعار والمواصفات قبل الشراء الفعلي.",
      ],
      [
        "Can I ask about an item not listed?",
        "هل يمكنني الاستفسار عن منتج غير موجود؟",
        "Prepare the part number, technical specifications, quantity and intended use. The contact page lets you prepare a demo enquiry; live messaging is not connected yet.",
        "جهّز رقم القطعة والمواصفات الفنية والكمية والاستخدام المقصود. تتيح صفحة التواصل إعداد استفسار تجريبي؛ المراسلة الفعلية غير متصلة بعد.",
      ],
    ],
  ],
  [
    "Orders & delivery",
    "الطلبات والتوصيل",
    [
      [
        "Does checkout place a real order?",
        "هل يتم إرسال طلب حقيقي عند إتمام الشراء؟",
        "No. Checkout is a demonstration only. No order is submitted, no payment is collected and your cart remains saved in your browser.",
        "لا. إتمام الطلب للعرض فقط. لا يتم إرسال طلب أو تحصيل دفعات، وتبقى سلتك محفوظة في المتصفح.",
      ],
      [
        "Where do you deliver?",
        "ما مناطق التوصيل؟",
        "The storefront is designed for businesses across Libya. Coverage, delivery fees and timing for a real order need to be confirmed for the destination and items requested.",
        "المتجر موجّه للشركات في جميع أنحاء ليبيا. يجب تأكيد نطاق التوصيل والرسوم والمواعيد بحسب الوجهة والمنتجات المطلوبة.",
      ],
      [
        "How are delivery fees and taxes calculated?",
        "كيف تُحسب رسوم التوصيل والضرائب؟",
        "The cart shows a products subtotal only. Delivery charges and applicable taxes are not calculated in this demo and must be confirmed separately.",
        "تعرض السلة المجموع الفرعي للمنتجات فقط. رسوم التوصيل والضرائب المطبقة لا تُحسب في هذه النسخة التجريبية ويجب تأكيدها بشكل منفصل.",
      ],
      [
        "What about returns and warranty?",
        "ماذا عن الإرجاع والضمان؟",
        "Product-specific return and warranty terms are not published yet. Request written confirmation of eligibility, conditions and procedures before making a real purchase.",
        "لم تُنشر شروط الإرجاع والضمان الخاصة بالمنتجات بعد. اطلب تأكيداً خطياً للأهلية والشروط والإجراءات قبل الشراء الفعلي.",
      ],
    ],
  ],
  [
    "Using the website",
    "استخدام الموقع",
    [
      [
        "Can I use the website in Arabic?",
        "هل يمكن استخدام الموقع بالعربية؟",
        "Yes. Use the language switch at the top of the page. Your selection is saved in this browser when local storage is available.",
        "نعم. استخدم زر اللغة أعلى الصفحة. يُحفظ اختيارك في هذا المتصفح عندما يتوفر التخزين المحلي.",
      ],
      [
        "Will my cart be saved?",
        "هل تُحفظ سلتي؟",
        "Your cart is saved locally in this browser, not in an account. Clearing browser storage, using another device or private browsing can remove it.",
        "تُحفظ السلة محلياً في هذا المتصفح وليس في حساب. قد تُحذف عند مسح بيانات المتصفح أو استخدام جهاز آخر أو التصفح الخاص.",
      ],
      [
        "Does the contact form send messages?",
        "هل يرسل نموذج التواصل رسائل؟",
        "Not yet. It validates your details and shows a local preview only. It does not send or save your message on a server.",
        "ليس بعد. يتحقق النموذج من البيانات ويعرض معاينة محلية فقط. لا يرسل الرسالة أو يحفظها على خادم.",
      ],
    ],
  ],
] as const;
export function FaqPage() {
  const text = useText();
  const [search, setSearch] = useState("");
  const q = search.trim().toLocaleLowerCase();
  const groups = questions.map(([en, ar, items]) => ({
    title: text(en, ar),
    items: items.filter(
      (item) =>
        !q || item.some((value) => value.toLocaleLowerCase().includes(q)),
    ),
  }));
  return (
    <CompanyShell
      title={text("Frequently asked questions", "الأسئلة الشائعة")}
      current="/faq"
    >
      <section>
        <Heading
          tag={text("Help centre", "مركز المساعدة")}
          title={text("A few useful answers", "إجابات قد تفيدك")}
        >
          {text(
            "Learn how to browse, prepare an order and use this demo storefront.",
            "تعرّف على التصفح وتجهيز الطلب واستخدام هذا المتجر التجريبي.",
          )}
        </Heading>
        <label className="block max-w-xl">
          <span className="mb-2 block text-sm font-semibold">
            {text("Search questions", "ابحث في الأسئلة")}
          </span>
          <input
            type="search"
            className={input}
            value={search}
            maxLength={200}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={text(
              "Try delivery, stock or payment…",
              "جرّب التوصيل أو المخزون أو الدفع…",
            )}
          />
        </label>
      </section>
      <div className="space-y-9">
        {groups.map(
          (group) =>
            group.items.length > 0 && (
              <section key={group.title}>
                <h2 className="mb-4 flex items-center gap-3 font-display text-2xl font-bold">
                  <CircleHelp size={22} className="text-primary" />
                  {group.title}
                </h2>
                <div className="divide-y border bg-card">
                  {group.items.map(([en, ar, answerEn, answerAr]) => (
                    <details key={en} className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-5 p-5 font-semibold focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                        {text(en, ar)}
                        <ChevronDown
                          size={18}
                          className="shrink-0 text-primary transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <p className="max-w-4xl px-5 pb-6 text-sm leading-8 text-muted-foreground">
                        {text(answerEn, answerAr)}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            ),
        )}
        {groups.every((group) => !group.items.length) && (
          <div role="status" className={panel}>
            <p>
              {text(
                "No matching questions. Try another word or contact us.",
                "لا توجد أسئلة مطابقة. جرّب كلمة أخرى أو تواصل معنا.",
              )}
            </p>
            <button
              className="mt-4 text-sm underline"
              onClick={() => setSearch("")}
            >
              {text("Clear search", "مسح البحث")}
            </button>
          </div>
        )}
      </div>
      <CallToAction />
    </CompanyShell>
  );
}
export function ContactPage() {
  const { ready } = useStore();
  const text = useText();
  const [preview, setPreview] = useState<Record<string, string> | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const entries = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as Record<string, string>;
    if (!entries["name"]?.trim() || !entries["message"]?.trim()) return;
    setPreview(entries);
  }
  return (
    <CompanyShell title={text("Contact us", "تواصل معنا")} current="/contact">
      <section className="grid items-start gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <Heading
            tag={text("Start a conversation", "ابدأ حواراً")}
            title={text(
              "Tell us what the job needs.",
              "أخبرنا بما تحتاجه المهمة.",
            )}
          >
            {text(
              "A product question, a project list or a specific reference—prepare your enquiry here. Include enough detail to make the next conversation useful.",
              "سؤال عن منتج أو قائمة مشروع أو مرجع محدد — جهّز استفسارك هنا. أضف التفاصيل الكافية لتسهيل المناقشة التالية.",
            )}
          </Heading>
          <div className="space-y-4">
            <div className="flex gap-4 border-t py-5">
              <MapPin className="shrink-0 text-primary" />
              <div>
                <h3 className="font-semibold">
                  {text(
                    "Serving businesses in Libya",
                    "لخدمة الشركات في ليبيا",
                  )}
                </h3>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">
                  {text(
                    "Share your city and delivery requirements. Office location, opening hours and live contact details will be published once confirmed.",
                    "حدد مدينتك ومتطلبات التوصيل. سننشر عنوان المكتب وأوقات العمل وبيانات التواصل الفعلية بعد تأكيدها.",
                  )}
                </p>
              </div>
            </div>
            <div className="flex gap-4 border-t py-5">
              <MessageSquare className="shrink-0 text-primary" />
              <div>
                <h3 className="font-semibold">
                  {text("Need a quick answer?", "تبحث عن إجابة سريعة؟")}
                </h3>
                <a href="/faq" className="mt-2 inline-block text-sm underline">
                  {text(
                    "Read the frequently asked questions",
                    "اطّلع على الأسئلة الشائعة",
                  )}
                </a>
              </div>
            </div>
          </div>
        </div>
        <div className={panel}>
          <p className="mb-6 border-s-4 border-primary bg-accent p-4 text-sm leading-7">
            {text(
              "Demo form: no message is sent. Please use sample details, not sensitive or confidential information.",
              "نموذج تجريبي: لا يتم إرسال رسائل. يرجى استخدام بيانات تجريبية، وليس معلومات حساسة أو سرية.",
            )}
          </p>
          <form
            onSubmit={submit}
            method="post"
            className="space-y-5"
            hidden={!!preview}
          >
            <h2 className="font-display text-2xl font-bold">
              {text("Prepare an enquiry", "جهّز استفسارك")}
            </h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {[
                ["name", "Full name", "الاسم الكامل", "text", true],
                ["email", "Email", "البريد الإلكتروني", "email", true],
                [
                  "company",
                  "Company (optional)",
                  "الشركة (اختياري)",
                  "text",
                  false,
                ],
                ["phone", "Phone (optional)", "الهاتف (اختياري)", "tel", false],
              ].map(([name, en, ar, type, required]) => (
                <label key={String(name)} className="block space-y-2 text-sm">
                  <span>
                    {text(String(en), String(ar))}
                    {required ? " *" : ""}
                  </span>
                  <input
                    className={input}
                    name={String(name)}
                    type={String(type)}
                    required={Boolean(required)}
                    minLength={2}
                    maxLength={150}
                  />
                </label>
              ))}
            </div>
            <label className="block space-y-2 text-sm">
              <span>{text("Topic", "الموضوع")}</span>
              <select name="topic" className={input}>
                {[
                  ["Product enquiry", "استفسار عن منتج"],
                  ["Project or bulk supply", "توريد مشروع أو كميات"],
                  ["Delivery question", "سؤال عن التوصيل"],
                  ["General enquiry", "استفسار عام"],
                ].map(([en, ar]) => (
                  <option key={en} value={en}>
                    {text(en!, ar!)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm">
              <span>{text("Your message", "رسالتك")} *</span>
              <textarea
                name="message"
                required
                minLength={10}
                maxLength={3000}
                rows={6}
                className={input}
                placeholder={text(
                  "Include product references, quantities and your delivery city…",
                  "أضف مراجع المنتجات والكميات ومدينة التوصيل…",
                )}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {text(
                "* Required. Your details are used only for the on-screen preview and are not stored on a server.",
                "* مطلوب. تُستخدم البيانات للمعاينة على الشاشة فقط ولا تُخزَّن على خادم.",
              )}
            </p>
            <button disabled={!ready} className={button}>
              {text("Preview enquiry", "معاينة الاستفسار")}
            </button>
          </form>
          {preview && (
            <section role="status" className="space-y-5">
              <CheckCircle2 size={40} className="text-primary" />
              <h2 className="font-display text-2xl font-bold">
                {text(
                  "Enquiry preview — not sent",
                  "معاينة الاستفسار — لم يُرسل",
                )}
              </h2>
              <p className="text-sm text-muted-foreground">
                {text(
                  "This is a local preview only. Live messaging is not connected yet.",
                  "هذه معاينة محلية فقط. المراسلة الفعلية غير متصلة بعد.",
                )}
              </p>
              <dl className="space-y-3 text-sm">
                {preview["company"] && (
                  <div>
                    <dt className="text-muted-foreground">
                      {text("Company", "الشركة")}
                    </dt>
                    <dd className="break-words">{preview["company"]}</dd>
                  </div>
                )}
                {preview["phone"] && (
                  <div>
                    <dt className="text-muted-foreground">
                      {text("Phone", "الهاتف")}
                    </dt>
                    <dd>{preview["phone"]}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-muted-foreground">
                    {text("Topic", "الموضوع")}
                  </dt>
                  <dd>{preview["topic"]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {text("Name", "الاسم")}
                  </dt>
                  <dd className="break-words">{preview["name"]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {text("Email", "البريد الإلكتروني")}
                  </dt>
                  <dd className="break-words">{preview["email"]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    {text("Message", "الرسالة")}
                  </dt>
                  <dd className="whitespace-pre-wrap break-words leading-7">
                    {preview["message"]}
                  </dd>
                </div>
              </dl>
              <button className={button} onClick={() => setPreview(null)}>
                {text("Edit enquiry", "تعديل الاستفسار")}
              </button>
            </section>
          )}
        </div>
      </section>
    </CompanyShell>
  );
}

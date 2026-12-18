// "Your quote request is being handled" email, sent once when an admin reviews a request.
// Runtime-neutral like order-email.ts (Vitest exercises it); delivery reuses the Resend sender.

import {
  brand,
  emailLayout,
  infoBox,
  note,
  paragraph,
  sectionHeading,
} from "./email-layout.ts";
import {
  defaultSiteUrl,
  esc,
  type EmailSender,
  type Locale,
  type OrderEmailStatus,
  type SendResult,
} from "./order-email.ts";

export type QuoteEmailItem = { sku: string; name: string; quantity: number };

export type QuoteEmailPayload = {
  quote_id: string;
  reference: string;
  locale: Locale | string;
  recipient: string;
  attempt: number;
  contact_name: string;
  company: string | null;
  city: string;
  submitted_at: string;
  requirements: string;
  items: QuoteEmailItem[] | null;
};

export type QuoteClaimResult =
  | { state: "claimed"; email: QuoteEmailPayload }
  | { state: "already_sent" | "in_progress" | "gave_up" | "not_found" };

export type QuoteEmailDeps = {
  claim: (quoteId: string) => Promise<QuoteClaimResult>;
  complete: (quoteId: string, result: SendResult) => Promise<void>;
  sender: EmailSender | null;
  from: string | undefined;
  replyTo?: string | undefined;
  siteUrl?: string | undefined;
};

/** Requirements are quoted back in the email, shortened to this many characters. */
const EXCERPT = 600;

const copy = {
  en: {
    dir: "ltr",
    subject: (ref: string) =>
      `Your quote request ${ref} is being handled — Master Industrial Supplies`,
    title: (ref: string) => `We're working on your quote request ${ref}`,
    hello: (name: string) => `Hello ${name},`,
    body: "Thank you for your request. Our team has reviewed it and is preparing your quote. We will contact you soon to confirm the final details, prices and availability.",
    noPrice:
      "No order has been placed and nothing is due. Prices are confirmed only in our reply.",
    summary: "Your request",
    items: "Items from your cart",
    reference: "Reference",
    reply:
      "If anything has changed, just reply to this email and quote the reference above.",
    sign: "Master Industrial Supplies",
  },
  ar: {
    dir: "rtl",
    subject: (ref: string) =>
      `طلب عرض السعر ${ref} قيد المعالجة — Master Industrial Supplies`,
    title: (ref: string) => `نعمل على طلب عرض السعر ${ref}`,
    hello: (name: string) => `مرحباً ${name}،`,
    body: "شكراً لطلبك. راجع فريقنا الطلب ويعمل على إعداد عرض السعر. سنتواصل معك قريباً لتأكيد التفاصيل النهائية والأسعار والتوفر.",
    noPrice:
      "لم يتم إنشاء أي طلب شراء ولا يوجد أي مبلغ مستحق. تُؤكَّد الأسعار في ردنا فقط.",
    summary: "طلبك",
    items: "منتجات من سلتك",
    reference: "المرجع",
    reply: "إذا تغير أي شيء، يكفي الرد على هذه الرسالة مع ذكر المرجع أعلاه.",
    sign: "Master Industrial Supplies",
  },
} as const;

export function renderQuoteEmail(
  quote: QuoteEmailPayload,
  options: { siteUrl?: string } = {},
) {
  const locale: Locale = quote.locale === "ar" ? "ar" : "en";
  const t = copy[locale];
  const items = Array.isArray(quote.items) ? quote.items : [];
  const excerpt =
    quote.requirements.length > EXCERPT
      ? `${quote.requirements.slice(0, EXCERPT).trimEnd()}…`
      : quote.requirements;
  const itemLine = (i: QuoteEmailItem) =>
    `${i.name} (${i.sku}) × ${i.quantity}`;

  const subject = t.subject(quote.reference);
  const text = [
    t.hello(quote.contact_name),
    "",
    t.title(quote.reference),
    t.body,
    t.noPrice,
    "",
    `${t.reference}: ${quote.reference}`,
    "",
    `${t.summary}:`,
    excerpt,
    ...(items.length
      ? ["", `${t.items}:`, ...items.map((i) => `- ${itemLine(i)}`)]
      : []),
    "",
    t.reply,
    "",
    t.sign,
  ].join("\n");

  const html = emailLayout({
    locale,
    preheader: t.body,
    title: t.title(quote.reference),
    siteUrl: options.siteUrl || defaultSiteUrl,
    bodyHtml: [
      paragraph(t.hello(quote.contact_name)),
      paragraph(t.body),
      infoBox([[t.reference, quote.reference]], locale, { highlight: true }),
      note(t.noPrice),
      sectionHeading(t.summary),
      `<div style="margin:0 0 20px;padding:14px 16px;background:${brand.panel};white-space:pre-wrap;font-size:14px">${esc(excerpt)}</div>`,
      items.length
        ? `${sectionHeading(t.items)}<ul style="margin:0 0 20px;padding-${locale === "ar" ? "right" : "left"}:20px">${items.map((i) => `<li style="margin:0 0 6px">${esc(itemLine(i))}</li>`).join("")}</ul>`
        : "",
      paragraph(t.reply),
      paragraph(t.sign, "font-weight:bold"),
    ]
      .filter(Boolean)
      .join("\n"),
  });
  return { subject, html, text };
}

export type QuoteEmailStatus = Exclude<OrderEmailStatus, "not_due">;

/** Claims, renders, sends and records the email. Safe to call again: it is sent at most once. */
export async function sendQuoteEmail(
  quoteId: string,
  deps: QuoteEmailDeps,
): Promise<{ status: QuoteEmailStatus }> {
  // Check configuration before claiming, so a missing secret does not burn retry attempts.
  if (!deps.sender || !deps.from) return { status: "not_configured" };
  const claim = await deps.claim(quoteId);
  if (claim.state !== "claimed") return { status: claim.state };
  const content = renderQuoteEmail(
    claim.email,
    deps.siteUrl ? { siteUrl: deps.siteUrl } : {},
  );
  let result: SendResult;
  try {
    result = await deps.sender({
      from: deps.from,
      to: claim.email.recipient,
      ...(deps.replyTo ? { replyTo: deps.replyTo } : {}),
      subject: content.subject,
      html: content.html,
      text: content.text,
      idempotencyKey: `quote-in-review/${claim.email.quote_id}`,
    });
  } catch (error) {
    result = {
      ok: false,
      error: `sender error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  try {
    await deps.complete(quoteId, result);
  } catch {
    // Stays "sending" and becomes reclaimable after 5 minutes; the same Idempotency-Key then
    // stops Resend from delivering a duplicate.
  }
  return { status: result.ok ? "sent" : "failed" };
}

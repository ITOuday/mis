// Transactional order email logic shared by the Edge Functions and the Vitest suite.
// Pure TypeScript: no Deno or browser globals, so it runs in both.
//
// Guarantees
//   * Nothing is sent unless the email job exists and is claimed in the database
//     (public.claim_order_email). Jobs are created inside the committing transaction of
//     public.place_order (confirmation), public.mark_order_shipped (shipped notice) and
//     public.mark_order_delivered (delivered receipt now, satisfaction survey after a delay).
//   * A job scheduled for later (send_after) is not claimable early: the claim answers not_due.
//   * At most one email per order and kind: the database claim is exclusive and a sent job is
//     never claimed again; the Resend Idempotency-Key additionally de-duplicates a resend after a
//     crash between "Resend accepted" and "marked sent".
//   * The API key never appears in errors, logs or responses.

import { esc } from "./escape.ts";
import { LOGO_CONTENT_ID, LOGO_PNG_BASE64 } from "./email-logo.ts";
import {
  brand,
  callout,
  emailButton,
  emailLayout,
  infoBox,
  note,
  paragraph,
  sectionHeading,
} from "./email-layout.ts";

export type OrderEmailKind =
  | "confirmation"
  | "shipped"
  | "delivered"
  | "survey"
  | "delivery_failed"
  | "cancelled";
export const orderEmailKinds: readonly OrderEmailKind[] = [
  "confirmation",
  "shipped",
  "delivered",
  "survey",
  "delivery_failed",
  "cancelled",
];
export type CancelReason =
  "customer_request" | "delivery_failed" | "out_of_stock" | "other";
export type Locale = "en" | "ar";

export type OrderEmailItem = {
  sku: string;
  name_en: string;
  name_ar: string;
  quantity: number;
  unit_price_lyd: number | string;
  line_total_lyd: number | string;
};

export type OrderEmailPayload = {
  kind: OrderEmailKind;
  order_id: string;
  order_number: string;
  locale: Locale | string;
  placed_at: string;
  recipient: string;
  attempt: number;
  contact_name: string;
  company: string | null;
  contact_phone: string;
  delivery_city: string;
  delivery_address: string;
  subtotal_lyd: number | string;
  total_lyd: number | string;
  shipped_at: string | null;
  shipping_carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  /** Added by 20261216090000; optional so older payloads still render. */
  payment_method?: string | null;
  payment_status?: string | null;
  amount_collected_lyd?: number | string | null;
  delivered_at?: string | null;
  /** Present only for the survey email. */
  survey_token?: string | null;
  /** Added by 20261216120000; set for the cancellation email. */
  cancelled_at?: string | null;
  cancel_reason?: CancelReason | string | null;
  delivery_attempts?: number | null;
  items: OrderEmailItem[];
};

export type ClaimResult =
  | { state: "claimed"; email: OrderEmailPayload }
  | {
      state:
        "already_sent" | "in_progress" | "gave_up" | "not_found" | "not_due";
    };

export type OutgoingEmail = {
  from: string;
  /** One address, or several (report emails). */
  to: string | string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  /** Extra email headers (e.g. List-Unsubscribe on marketing emails). */
  headers?: Record<string, string>;
};

export type SendResult =
  { ok: true; id: string } | { ok: false; error: string };

export type EmailSender = (email: OutgoingEmail) => Promise<SendResult>;

export type OrderEmailDeps = {
  claim: (orderId: string, kind: OrderEmailKind) => Promise<ClaimResult>;
  complete: (
    orderId: string,
    kind: OrderEmailKind,
    result: SendResult,
  ) => Promise<void>;
  sender: EmailSender | null;
  from: string | undefined;
  replyTo?: string | undefined;
  /** Public storefront origin used for the survey link, e.g. https://masteris.ly */
  siteUrl?: string | undefined;
};

export type OrderEmailStatus =
  | "sent"
  | "already_sent"
  | "in_progress"
  | "failed"
  | "not_configured"
  | "gave_up"
  | "not_found"
  | "not_due";

export const httpStatusFor: Record<OrderEmailStatus, number> = {
  sent: 200,
  already_sent: 200,
  in_progress: 202,
  failed: 502,
  not_configured: 503,
  gave_up: 410,
  not_found: 404,
  not_due: 202,
};

export async function sendOrderEmail(
  orderId: string,
  kind: OrderEmailKind,
  deps: OrderEmailDeps,
): Promise<{ status: OrderEmailStatus }> {
  // Check configuration before claiming, so a missing secret does not burn retry attempts.
  if (!deps.sender || !deps.from) return { status: "not_configured" };

  const claim = await deps.claim(orderId, kind);
  if (claim.state !== "claimed") return { status: claim.state };

  const content = renderOrderEmail(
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
      idempotencyKey: `order-${kind}/${claim.email.order_id}`,
    });
  } catch (error) {
    result = {
      ok: false,
      error: `sender error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  try {
    await deps.complete(orderId, kind, result);
  } catch {
    // The job stays "sending" and becomes reclaimable after 5 minutes; a resend then reuses the
    // same Idempotency-Key, so Resend does not deliver a duplicate.
  }
  return { status: result.ok ? "sent" : "failed" };
}

export function createResendSender(options: {
  apiKey: string;
  fetch?: typeof fetch;
  baseUrl?: string;
}): EmailSender {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = (options.baseUrl ?? "https://api.resend.com").replace(
    /\/+$/,
    "",
  );
  const redact = (value: string) =>
    options.apiKey.length >= 8
      ? value.split(options.apiKey).join("[redacted]")
      : value;

  return async (email) => {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}/emails`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": email.idempotencyKey,
        },
        body: JSON.stringify({
          from: email.from,
          to: Array.isArray(email.to) ? email.to : [email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
          ...(email.headers ? { headers: email.headers } : {}),
          // The logo is an inline image (cid:) attached to every email that uses it.
          ...(email.html.includes(`cid:${LOGO_CONTENT_ID}`)
            ? {
                attachments: [
                  {
                    filename: "mis-logo.png",
                    content: LOGO_PNG_BASE64,
                    content_type: "image/png",
                    content_id: LOGO_CONTENT_ID,
                  },
                ],
              }
            : {}),
        }),
      });
    } catch (error) {
      return {
        ok: false,
        error: redact(
          `network error: ${error instanceof Error ? error.message : String(error)}`,
        ),
      };
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const record =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const id = record["id"];
    if (response.ok && typeof id === "string" && id) return { ok: true, id };
    const message =
      typeof record["message"] === "string"
        ? record["message"]
        : typeof record["name"] === "string"
          ? record["name"]
          : response.statusText || "error";
    return {
      ok: false,
      error: redact(`resend ${response.status}: ${message}`).slice(0, 300),
    };
  };
}

export { esc } from "./escape.ts";

export function formatLyd(value: number | string, locale: Locale = "en") {
  const amount = Number(value);
  const fixed = (Number.isFinite(amount) ? amount : 0).toFixed(3);
  return locale === "ar" ? `${fixed} د.ل` : `${fixed} LYD`;
}

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

const copy = {
  en: {
    dir: "ltr",
    confirmationSubject: (n: string) =>
      `Order ${n} received — Master Industrial Supplies`,
    confirmationTitle: (n: string) => `Order ${n} received`,
    confirmationBody: (placed: string) =>
      `We have received your order, placed ${placed}. No payment has been taken online. Our team will contact you to confirm availability and delivery.`,
    shippedSubject: (n: string) =>
      `Order ${n} is on its way — Master Industrial Supplies`,
    shippedTitle: (n: string) => `Order ${n} is on its way`,
    shippedBody: (shipped: string) =>
      `Your order was dispatched on ${shipped}. No payment has been taken online.`,
    payOnDelivery: (amount: string) =>
      `Payment: cash on delivery. Amount due for the products: ${amount}, paid when your order arrives.`,
    deliveredSubject: (n: string) =>
      `Order ${n} delivered — thank you — Master Industrial Supplies`,
    deliveredTitle: (n: string) => `Order ${n} has been delivered`,
    deliveredBody: (delivered: string) =>
      `Your order was delivered on ${delivered}. Thank you for shopping with us.`,
    paymentReceived: (amount: string) =>
      `Payment received: ${amount} (cash on delivery).`,
    surveySubject: (n: string) =>
      `How did we do with order ${n}? — Master Industrial Supplies`,
    surveyTitle: "How was your order?",
    surveyBody: (n: string) =>
      `Your order ${n} was recently delivered. Please take a minute to rate your experience — it helps us serve you better.`,
    surveyButton: "Rate your order",
    surveyOnce: "The survey takes under a minute and can be answered once.",
    deliveryFailedSubject: (n: string) =>
      `We couldn't deliver order ${n} — Master Industrial Supplies`,
    deliveryFailedTitle: (n: string) => `We couldn't deliver order ${n}`,
    deliveryFailedBody: (phone: string) =>
      `We tried to deliver your order but could not complete the delivery. Our team will contact you on ${phone} to arrange a new delivery. If your details have changed, please reply to this email.`,
    cancelledSubject: (n: string) =>
      `Order ${n} has been cancelled — Master Industrial Supplies`,
    cancelledTitle: (n: string) => `Order ${n} has been cancelled`,
    cancelledBody: (reason: string) =>
      `Your order has been cancelled${reason}. No payment has been taken. If you have any questions, please reply to this email.`,
    cancelReason: {
      customer_request: " at your request",
      delivery_failed: " because we were unable to deliver it",
      out_of_stock: " because some items are no longer available",
      other: "",
    } as Record<string, string>,
    carrier: "Carrier",
    tracking: "Tracking number",
    trackingLink: "Track your shipment",
    hello: (name: string) => `Hello ${name},`,
    product: "Product",
    qty: "Qty",
    unit: "Unit",
    total: "Total",
    subtotal: "Products subtotal",
    extras: "Delivery and taxes: to be confirmed",
    delivery: "Delivery",
    phone: "Phone",
    company: "Company",
    sign: "Master Industrial Supplies",
  },
  ar: {
    dir: "rtl",
    confirmationSubject: (n: string) =>
      `تم استلام الطلب ${n} — Master Industrial Supplies`,
    confirmationTitle: (n: string) => `تم استلام الطلب ${n}`,
    confirmationBody: (placed: string) =>
      `استلمنا طلبك بتاريخ ${placed}. لم يتم تحصيل أي دفعة عبر الإنترنت. سيتواصل فريقنا معك لتأكيد التوفر والتوصيل.`,
    shippedSubject: (n: string) =>
      `طلبك ${n} في الطريق إليك — Master Industrial Supplies`,
    shippedTitle: (n: string) => `طلبك ${n} في الطريق إليك`,
    shippedBody: (shipped: string) =>
      `تم شحن طلبك بتاريخ ${shipped}. لم يتم تحصيل أي دفعة عبر الإنترنت.`,
    payOnDelivery: (amount: string) =>
      `طريقة الدفع: نقداً عند الاستلام. المبلغ المستحق للمنتجات: ${amount}، يُدفع عند وصول الطلب.`,
    deliveredSubject: (n: string) =>
      `تم تسليم الطلب ${n} — شكراً لك — Master Industrial Supplies`,
    deliveredTitle: (n: string) => `تم تسليم الطلب ${n}`,
    deliveredBody: (delivered: string) =>
      `تم تسليم طلبك بتاريخ ${delivered}. شكراً لتسوقك معنا.`,
    paymentReceived: (amount: string) =>
      `تم استلام الدفعة: ${amount} (نقداً عند الاستلام).`,
    surveySubject: (n: string) =>
      `ما رأيك في طلبك ${n}؟ — Master Industrial Supplies`,
    surveyTitle: "ما رأيك في طلبك؟",
    surveyBody: (n: string) =>
      `تم تسليم طلبك ${n} مؤخراً. نرجو أن تخصص دقيقة لتقييم تجربتك، فذلك يساعدنا على خدمتك بشكل أفضل.`,
    surveyButton: "قيّم طلبك",
    surveyOnce: "يستغرق الاستبيان أقل من دقيقة ويمكن الإجابة عليه مرة واحدة.",
    deliveryFailedSubject: (n: string) =>
      `تعذّر تسليم الطلب ${n} — Master Industrial Supplies`,
    deliveryFailedTitle: (n: string) => `تعذّر تسليم الطلب ${n}`,
    deliveryFailedBody: (phone: string) =>
      `حاولنا تسليم طلبك لكن تعذّر إتمام التسليم. سيتواصل فريقنا معك على الرقم ${phone} لترتيب موعد تسليم جديد. إذا تغيّرت بياناتك، يرجى الرد على هذا البريد.`,
    cancelledSubject: (n: string) =>
      `تم إلغاء الطلب ${n} — Master Industrial Supplies`,
    cancelledTitle: (n: string) => `تم إلغاء الطلب ${n}`,
    cancelledBody: (reason: string) =>
      `تم إلغاء طلبك${reason}. لم يتم تحصيل أي مبلغ. إذا كانت لديك أي أسئلة، يرجى الرد على هذا البريد.`,
    cancelReason: {
      customer_request: " بناءً على طلبك",
      delivery_failed: " لتعذّر تسليمه",
      out_of_stock: " لعدم توفر بعض المنتجات",
      other: "",
    } as Record<string, string>,
    carrier: "شركة الشحن",
    tracking: "رقم التتبع",
    trackingLink: "تتبع الشحنة",
    hello: (name: string) => `مرحباً ${name}،`,
    product: "المنتج",
    qty: "الكمية",
    unit: "سعر الوحدة",
    total: "الإجمالي",
    subtotal: "إجمالي المنتجات",
    extras: "التوصيل والضرائب: يتم تأكيدها لاحقاً",
    delivery: "التوصيل",
    phone: "الهاتف",
    company: "الشركة",
    sign: "Master Industrial Supplies",
  },
} as const;

export const defaultSiteUrl = "https://masteris.ly";

/** The survey link, or null when the token or site URL is unusable (never links non-https). */
export function surveyUrl(token: string | null | undefined, siteUrl?: string) {
  const base = (siteUrl || defaultSiteUrl).replace(/\/+$/, "");
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  if (
    !/^https:\/\/[^\s/?#]+$/.test(base) &&
    !/^http:\/\/localhost(:\d+)?$/.test(base)
  )
    return null;
  return `${base}/survey?token=${token}`;
}

export function renderOrderEmail(
  order: OrderEmailPayload,
  options: { siteUrl?: string } = {},
) {
  const locale: Locale = order.locale === "ar" ? "ar" : "en";
  const t = copy[locale];
  const kind = order.kind;
  const shipped = kind === "shipped";
  const money = (value: number | string) => formatLyd(value, locale);

  const subject = {
    confirmation: t.confirmationSubject,
    shipped: t.shippedSubject,
    delivered: t.deliveredSubject,
    survey: t.surveySubject,
    delivery_failed: t.deliveryFailedSubject,
    cancelled: t.cancelledSubject,
  }[kind](order.order_number);
  const title =
    kind === "survey"
      ? t.surveyTitle
      : {
          confirmation: t.confirmationTitle,
          shipped: t.shippedTitle,
          delivered: t.deliveredTitle,
          delivery_failed: t.deliveryFailedTitle,
          cancelled: t.cancelledTitle,
        }[kind](order.order_number);
  const intro =
    kind === "shipped"
      ? t.shippedBody(formatDate(order.shipped_at))
      : kind === "delivered"
        ? t.deliveredBody(formatDate(order.delivered_at ?? null))
        : kind === "survey"
          ? t.surveyBody(order.order_number)
          : kind === "delivery_failed"
            ? t.deliveryFailedBody(order.contact_phone)
            : kind === "cancelled"
              ? t.cancelledBody(t.cancelReason[order.cancel_reason ?? ""] ?? "")
              : t.confirmationBody(formatDate(order.placed_at));
  // Cash on delivery is the only payment method: before delivery the customer is told what to
  // have ready; after delivery the amount collected is acknowledged.
  const paymentLine =
    kind === "confirmation" || kind === "shipped" || kind === "delivery_failed"
      ? t.payOnDelivery(money(order.total_lyd))
      : kind === "delivered"
        ? t.paymentReceived(
            money(order.amount_collected_lyd ?? order.total_lyd),
          )
        : null;
  const itemName = (item: OrderEmailItem) =>
    locale === "ar" ? item.name_ar : item.name_en;

  // Tracking details appear only when they exist; the URL is linked only if it is https.
  const tracking: string[] = [];
  if (shipped && order.shipping_carrier) {
    tracking.push(`${t.carrier}: ${order.shipping_carrier}`);
  }
  if (shipped && order.tracking_number) {
    tracking.push(`${t.tracking}: ${order.tracking_number}`);
  }
  if (
    shipped &&
    order.tracking_url &&
    /^https:\/\/\S+$/.test(order.tracking_url)
  ) {
    tracking.push(`${t.trackingLink}: ${order.tracking_url}`);
  }

  if (kind === "survey") {
    const link = surveyUrl(order.survey_token, options.siteUrl);
    if (!link) throw new Error("survey email without a valid survey link");
    const text = [
      t.hello(order.contact_name),
      "",
      title,
      intro,
      "",
      `${t.surveyButton}: ${link}`,
      t.surveyOnce,
      "",
      t.sign,
    ].join("\n");
    const html = emailLayout({
      locale,
      preheader: intro,
      eyebrow: `${locale === "ar" ? "الطلب" : "Order"} ${order.order_number}`,
      title,
      siteUrl: options.siteUrl || defaultSiteUrl,
      bodyHtml: [
        paragraph(t.hello(order.contact_name)),
        paragraph(intro),
        emailButton(link, t.surveyButton),
        note(t.surveyOnce),
        paragraph(t.sign, "font-weight:bold"),
      ].join("\n"),
    });
    return { subject, html, text };
  }

  const text = [
    t.hello(order.contact_name),
    "",
    title,
    intro,
    ...(paymentLine ? [paymentLine] : []),
    ...(tracking.length ? ["", ...tracking] : []),
    "",
    ...order.items.map(
      (item) =>
        `- ${itemName(item)} (${item.sku}) × ${item.quantity} @ ${money(item.unit_price_lyd)} = ${money(item.line_total_lyd)}`,
    ),
    "",
    `${t.subtotal}: ${money(order.subtotal_lyd)}`,
    ...(kind === "delivered" || kind === "cancelled" ? [] : [t.extras]),
    "",
    `${t.delivery}: ${order.delivery_city} — ${order.delivery_address}`,
    `${t.phone}: ${order.contact_phone}`,
    "",
    t.sign,
  ].join("\n");

  const align = locale === "ar" ? "left" : "right";
  const start = locale === "ar" ? "right" : "left";
  const cell = `padding:12px 8px;border-bottom:1px solid ${brand.line};vertical-align:top`;
  const head = `padding:8px;border-bottom:2px solid ${brand.ink};font-size:12px;text-transform:uppercase;letter-spacing:0.8px;color:${brand.muted}`;
  const rows = order.items
    .map(
      (item) => `<tr>
  <td style="${cell};text-align:${start}"><strong>${esc(itemName(item))}</strong><br><span style="font-size:13px;color:${brand.muted}">${esc(item.quantity)} × ${esc(money(item.unit_price_lyd))} · ${esc(item.sku)}</span></td>
  <td style="${cell};text-align:${align};white-space:nowrap;font-weight:bold">${esc(money(item.line_total_lyd))}</td>
</tr>`,
    )
    .join("\n");
  const itemsTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:0 0 8px">
<tr><td style="${head};text-align:${start}">${esc(t.product)}</td><td style="${head};text-align:${align}">${esc(t.total)}</td></tr>
${rows}
<tr><td style="padding:12px 8px;text-align:${align};font-weight:bold">${esc(t.subtotal)}</td><td style="padding:12px 8px;text-align:${align};font-weight:bold;font-size:16px;white-space:nowrap">${esc(money(order.subtotal_lyd))}</td></tr>
</table>`;
  const trackingLinkOk =
    shipped &&
    !!order.tracking_url &&
    /^https:\/\/\S+$/.test(order.tracking_url);
  const trackingRows: Array<[string, string]> = [];
  if (shipped && order.shipping_carrier)
    trackingRows.push([t.carrier, order.shipping_carrier]);
  if (shipped && order.tracking_number)
    trackingRows.push([t.tracking, order.tracking_number]);
  const deliveryRows: Array<[string, string]> = [
    [t.delivery, `${order.delivery_city} — ${order.delivery_address}`],
    [t.phone, order.contact_phone],
    ...(order.company
      ? ([[t.company, order.company]] as Array<[string, string]>)
      : []),
  ];
  const html = emailLayout({
    locale,
    preheader: paymentLine ? `${intro} ${paymentLine}` : intro,
    title,
    siteUrl: options.siteUrl || defaultSiteUrl,
    bodyHtml: [
      paragraph(t.hello(order.contact_name)),
      paragraph(intro),
      paymentLine ? callout(paymentLine, locale) : "",
      trackingRows.length ? infoBox(trackingRows, locale) : "",
      trackingLinkOk ? emailButton(order.tracking_url!, t.trackingLink) : "",
      itemsTable,
      kind === "delivered" || kind === "cancelled" ? "" : note(t.extras),
      sectionHeading(t.delivery),
      infoBox(deliveryRows, locale),
      paragraph(t.sign, "font-weight:bold"),
    ]
      .filter(Boolean)
      .join("\n"),
  });

  return { subject, html, text };
}

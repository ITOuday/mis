// Transactional order email logic shared by the Edge Functions and the Vitest suite.
// Pure TypeScript: no Deno or browser globals, so it runs in both.
//
// Guarantees
//   * Nothing is sent unless the email job exists and is claimed in the database
//     (public.claim_order_email). Jobs are created inside the committing transaction of
//     public.place_order (confirmation) and public.mark_order_shipped (shipped notice).
//   * At most one email per order and kind: the database claim is exclusive and a sent job is
//     never claimed again; the Resend Idempotency-Key additionally de-duplicates a resend after a
//     crash between "Resend accepted" and "marked sent".
//   * The API key never appears in errors, logs or responses.

export type OrderEmailKind = "confirmation" | "shipped";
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
  items: OrderEmailItem[];
};

export type ClaimResult =
  | { state: "claimed"; email: OrderEmailPayload }
  | { state: "already_sent" | "in_progress" | "gave_up" | "not_found" };

export type OutgoingEmail = {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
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
};

export type OrderEmailStatus =
  | "sent"
  | "already_sent"
  | "in_progress"
  | "failed"
  | "not_configured"
  | "gave_up"
  | "not_found";

export const httpStatusFor: Record<OrderEmailStatus, number> = {
  sent: 200,
  already_sent: 200,
  in_progress: 202,
  failed: 502,
  not_configured: 503,
  gave_up: 410,
  not_found: 404,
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

  const content = renderOrderEmail(claim.email);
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
          to: [email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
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

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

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
      `We have received your order, placed ${placed}. No payment has been taken. Our team will contact you to confirm availability, delivery and final pricing.`,
    shippedSubject: (n: string) =>
      `Order ${n} is on its way — Master Industrial Supplies`,
    shippedTitle: (n: string) => `Order ${n} is on its way`,
    shippedBody: (shipped: string) =>
      `Your order was dispatched on ${shipped}. No payment has been taken online.`,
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
      `استلمنا طلبك بتاريخ ${placed}. لم يتم تحصيل أي دفعة. سيتواصل فريقنا معك لتأكيد التوفر والتوصيل والسعر النهائي.`,
    shippedSubject: (n: string) =>
      `طلبك ${n} في الطريق إليك — Master Industrial Supplies`,
    shippedTitle: (n: string) => `طلبك ${n} في الطريق إليك`,
    shippedBody: (shipped: string) =>
      `تم شحن طلبك بتاريخ ${shipped}. لم يتم تحصيل أي دفعة عبر الإنترنت.`,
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

export function renderOrderEmail(order: OrderEmailPayload) {
  const locale: Locale = order.locale === "ar" ? "ar" : "en";
  const t = copy[locale];
  const shipped = order.kind === "shipped";
  const subject = shipped
    ? t.shippedSubject(order.order_number)
    : t.confirmationSubject(order.order_number);
  const title = shipped
    ? t.shippedTitle(order.order_number)
    : t.confirmationTitle(order.order_number);
  const intro = shipped
    ? t.shippedBody(formatDate(order.shipped_at))
    : t.confirmationBody(formatDate(order.placed_at));
  const itemName = (item: OrderEmailItem) =>
    locale === "ar" ? item.name_ar : item.name_en;
  const money = (value: number | string) => formatLyd(value, locale);

  // Tracking details appear only when they exist; the URL is linked only if it is https.
  const tracking: string[] = [];
  const trackingHtml: string[] = [];
  if (shipped && order.shipping_carrier) {
    tracking.push(`${t.carrier}: ${order.shipping_carrier}`);
    trackingHtml.push(`${esc(t.carrier)}: ${esc(order.shipping_carrier)}`);
  }
  if (shipped && order.tracking_number) {
    tracking.push(`${t.tracking}: ${order.tracking_number}`);
    trackingHtml.push(
      `${esc(t.tracking)}: <strong>${esc(order.tracking_number)}</strong>`,
    );
  }
  if (
    shipped &&
    order.tracking_url &&
    /^https:\/\/\S+$/.test(order.tracking_url)
  ) {
    tracking.push(`${t.trackingLink}: ${order.tracking_url}`);
    trackingHtml.push(
      `<a href="${esc(order.tracking_url)}">${esc(t.trackingLink)}</a>`,
    );
  }

  const text = [
    t.hello(order.contact_name),
    "",
    title,
    intro,
    ...(tracking.length ? ["", ...tracking] : []),
    "",
    ...order.items.map(
      (item) =>
        `- ${itemName(item)} (${item.sku}) × ${item.quantity} @ ${money(item.unit_price_lyd)} = ${money(item.line_total_lyd)}`,
    ),
    "",
    `${t.subtotal}: ${money(order.subtotal_lyd)}`,
    t.extras,
    "",
    `${t.delivery}: ${order.delivery_city} — ${order.delivery_address}`,
    `${t.phone}: ${order.contact_phone}`,
    "",
    t.sign,
  ].join("\n");

  const align = locale === "ar" ? "left" : "right";
  const start = locale === "ar" ? "right" : "left";
  const rows = order.items
    .map(
      (item) => `<tr>
  <td style="padding:8px;border-bottom:1px solid #ddd;text-align:${start}">${esc(itemName(item))}<br><small>${esc(item.sku)}</small></td>
  <td style="padding:8px;border-bottom:1px solid #ddd;text-align:center">${esc(item.quantity)}</td>
  <td style="padding:8px;border-bottom:1px solid #ddd;text-align:${align}">${esc(money(item.unit_price_lyd))}</td>
  <td style="padding:8px;border-bottom:1px solid #ddd;text-align:${align}">${esc(money(item.line_total_lyd))}</td>
</tr>`,
    )
    .join("\n");

  const html = `<!doctype html>
<html lang="${locale}" dir="${t.dir}"><body style="font-family:Arial,sans-serif;color:#1f2933;max-width:640px;margin:auto">
<h1 style="font-size:20px">${esc(title)}</h1>
<p>${esc(t.hello(order.contact_name))}</p>
<p>${esc(intro)}</p>
${trackingHtml.length ? `<p>${trackingHtml.join("<br>")}</p>` : ""}
<table style="width:100%;border-collapse:collapse;font-size:14px">
<thead><tr><th style="text-align:${start}">${esc(t.product)}</th><th>${esc(t.qty)}</th><th style="text-align:${align}">${esc(t.unit)}</th><th style="text-align:${align}">${esc(t.total)}</th></tr></thead>
<tbody>
${rows}
</tbody></table>
<p style="text-align:${align}">${esc(t.subtotal)}: <strong>${esc(money(order.subtotal_lyd))}</strong><br>${esc(t.extras)}</p>
<p>${esc(t.delivery)}: ${esc(order.delivery_city)} — ${esc(order.delivery_address)}<br>${esc(t.phone)}: ${esc(order.contact_phone)}${order.company ? `<br>${esc(t.company)}: ${esc(order.company)}` : ""}</p>
<p>${esc(t.sign)}</p>
</body></html>`;

  return { subject, html, text };
}

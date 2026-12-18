// Marketing email ("we haven't seen you in a while" win-back), shared by the
// dispatch-marketing-emails Edge Function and the Vitest suite. Runtime-neutral like
// order-email.ts.
//
// Guarantees
//   * Nothing is sent unless public.claim_marketing_email claims the job. The claim re-checks
//     every rule at send time (campaign on, not unsubscribed, no open or recent order, not
//     emailed in the last 6 months) and marks the job skipped otherwise.
//   * Every email carries a one-click unsubscribe: a visible link to the site's /unsubscribe page
//     and the List-Unsubscribe / List-Unsubscribe-Post headers (RFC 8058) pointing to the
//     marketing-unsubscribe Edge Function, so mail apps can unsubscribe without opening the site.
//   * The Resend Idempotency-Key de-duplicates a resend after a crash between "accepted" and
//     "marked sent".

import {
  defaultSiteUrl,
  esc,
  type EmailSender,
  type Locale,
  type SendResult,
} from "./order-email.ts";

export type MarketingEmailPayload = {
  email_id: string;
  campaign: "winback" | string;
  recipient: string;
  locale: Locale | string;
  name: string | null;
  unsubscribe_token: string;
  attempt: number;
};

export type MarketingClaimResult =
  | { state: "claimed"; email: MarketingEmailPayload }
  | {
      state:
        "already_sent" | "in_progress" | "gave_up" | "not_found" | "skipped";
      reason?: string;
    };

export type MarketingEmailStatus =
  | "sent"
  | "failed"
  | "not_configured"
  | "already_sent"
  | "in_progress"
  | "gave_up"
  | "not_found"
  | "skipped";

export type MarketingEmailDeps = {
  claim: (emailId: string) => Promise<MarketingClaimResult>;
  complete: (emailId: string, result: SendResult) => Promise<void>;
  sender: EmailSender | null;
  from: string | undefined;
  replyTo?: string | undefined;
  /** Public storefront origin, e.g. https://masteris.ly */
  siteUrl?: string | undefined;
  /** Full URL of the marketing-unsubscribe Edge Function (one-click POST target). */
  unsubscribeEndpoint?: string | undefined;
};

const tokenPattern = /^[0-9a-f]{64}$/;

export function unsubscribePageUrl(token: string, siteUrl?: string) {
  const base = (siteUrl || defaultSiteUrl).replace(/\/+$/, "");
  return `${base}/unsubscribe?token=${encodeURIComponent(token)}`;
}

const copy = {
  en: {
    dir: "ltr",
    subject:
      "It's been a while — here's what's new at Master Industrial Supplies",
    hello: (name: string | null) => (name ? `Hello ${name},` : "Hello,"),
    title: "It's been a while",
    body: "It has been some time since your last order with us, and we wanted to check in. We keep adding tools, equipment and supplies to our catalog.",
    help: "Need something that isn't listed, or a larger quantity? Send us a quote request and our team will get back to you with prices and availability.",
    browse: "Browse our products",
    quote: "Request a quote",
    reply: "Questions? Just reply to this email — we're happy to help.",
    sign: "The Master Industrial Supplies team",
    why: "You're receiving this occasional email because you have ordered from Master Industrial Supplies.",
    unsubscribe: "Unsubscribe from these emails",
    orders: "Order and delivery emails are not affected.",
  },
  ar: {
    dir: "rtl",
    subject: "مضى بعض الوقت — جديدنا في Master Industrial Supplies",
    hello: (name: string | null) => (name ? `مرحباً ${name}،` : "مرحباً،"),
    title: "مضى بعض الوقت",
    body: "مضى بعض الوقت منذ آخر طلب لك لدينا، وأردنا الاطمئنان عليك. نضيف باستمرار أدوات ومعدات ومستلزمات جديدة إلى الكتالوج.",
    help: "هل تحتاج منتجاً غير موجود في الموقع أو كمية أكبر؟ أرسل لنا طلب عرض سعر وسيرد عليك فريقنا بالأسعار والتوفر.",
    browse: "تصفح منتجاتنا",
    quote: "اطلب عرض سعر",
    reply: "لديك سؤال؟ يكفي الرد على هذه الرسالة، ويسعدنا مساعدتك.",
    sign: "فريق Master Industrial Supplies",
    why: "تصلك هذه الرسالة من حين لآخر لأنك طلبت سابقاً من Master Industrial Supplies.",
    unsubscribe: "إلغاء الاشتراك في هذه الرسائل",
    orders: "لا يؤثر ذلك على رسائل الطلبات والتوصيل.",
  },
} as const;

export function renderWinbackEmail(
  email: MarketingEmailPayload,
  options: { siteUrl?: string } = {},
) {
  const locale: Locale = email.locale === "ar" ? "ar" : "en";
  const t = copy[locale];
  const base = (options.siteUrl || defaultSiteUrl).replace(/\/+$/, "");
  const shop = `${base}/shop`;
  const quote = `${base}/quote`;
  const unsubscribe = unsubscribePageUrl(email.unsubscribe_token, base);
  const name = email.name?.trim() || null;
  const text = [
    t.hello(name),
    "",
    t.body,
    "",
    `${t.browse}: ${shop}`,
    "",
    t.help,
    `${t.quote}: ${quote}`,
    "",
    t.reply,
    "",
    t.sign,
    "",
    "—",
    t.why,
    `${t.unsubscribe}: ${unsubscribe}`,
    t.orders,
  ].join("\n");
  const buttonStyle =
    "display:inline-block;background:#1f2933;color:#ffffff;padding:12px 20px;text-decoration:none;border-radius:4px";
  const html = `<!doctype html>
<html lang="${locale}" dir="${t.dir}"><body style="font-family:Arial,sans-serif;color:#1f2933;max-width:640px;margin:auto">
<h1 style="font-size:20px">${esc(t.title)}</h1>
<p>${esc(t.hello(name))}</p>
<p>${esc(t.body)}</p>
<p><a href="${esc(shop)}" style="${buttonStyle}">${esc(t.browse)}</a></p>
<p>${esc(t.help)}</p>
<p><a href="${esc(quote)}">${esc(t.quote)}</a></p>
<p>${esc(t.reply)}</p>
<p>${esc(t.sign)}</p>
<hr style="border:none;border-top:1px solid #e4e7eb;margin:24px 0">
<p style="font-size:12px;color:#52606d">${esc(t.why)}<br><a href="${esc(unsubscribe)}" style="color:#52606d">${esc(t.unsubscribe)}</a> · ${esc(t.orders)}</p>
</body></html>`;
  return { subject: t.subject, html, text, unsubscribeUrl: unsubscribe };
}

/** Claims, renders, sends and records one marketing email. Safe to call again. */
export async function sendMarketingEmail(
  emailId: string,
  deps: MarketingEmailDeps,
): Promise<{ status: MarketingEmailStatus }> {
  // Check configuration before claiming, so a missing secret does not burn retry attempts.
  if (!deps.sender || !deps.from) return { status: "not_configured" };
  const claim = await deps.claim(emailId);
  if (claim.state !== "claimed") return { status: claim.state };
  const email = claim.email;
  if (
    email.campaign !== "winback" ||
    !tokenPattern.test(email.unsubscribe_token)
  ) {
    // Never send a marketing email without a working unsubscribe link.
    try {
      await deps.complete(emailId, { ok: false, error: "invalid payload" });
    } catch {
      // Reclaimable later; the claim will fail the same way and attempts run out.
    }
    return { status: "failed" };
  }
  const content = renderWinbackEmail(
    email,
    deps.siteUrl ? { siteUrl: deps.siteUrl } : {},
  );
  const oneClick = deps.unsubscribeEndpoint
    ? `${deps.unsubscribeEndpoint.replace(/\/+$/, "")}?token=${email.unsubscribe_token}`
    : null;
  const listUnsubscribe = [
    `<${oneClick ?? content.unsubscribeUrl}>`,
    ...(deps.replyTo ? [`<mailto:${deps.replyTo}?subject=unsubscribe>`] : []),
  ].join(", ");
  let result: SendResult;
  try {
    result = await deps.sender({
      from: deps.from,
      to: email.recipient,
      ...(deps.replyTo ? { replyTo: deps.replyTo } : {}),
      subject: content.subject,
      html: content.html,
      text: content.text,
      idempotencyKey: `marketing-${email.campaign}/${email.email_id}`,
      headers: {
        "List-Unsubscribe": listUnsubscribe,
        ...(oneClick
          ? { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
          : {}),
      },
    });
  } catch (error) {
    result = {
      ok: false,
      error: `sender error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  try {
    await deps.complete(emailId, result);
  } catch {
    // Stays "sending" and becomes reclaimable after 5 minutes; the same Idempotency-Key then
    // stops Resend from delivering a duplicate.
  }
  return { status: result.ok ? "sent" : "failed" };
}

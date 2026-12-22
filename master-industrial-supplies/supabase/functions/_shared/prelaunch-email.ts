// Thank-you email after a pre-launch sign-up, shared by the prelaunch-email Edge Function and
// the Vitest suite. Runtime-neutral like order-email.ts.
//
// Guarantees
//   * Nothing is sent unless public.claim_prelaunch_email claims the job: one email per sign-up,
//     only to the address given in that sign-up, at most 5 attempts within 2 days, and never to a
//     contact who unsubscribed.
//   * Every email carries the unsubscribe link (site page) and the List-Unsubscribe /
//     List-Unsubscribe-Post headers (RFC 8058) pointing to the marketing-unsubscribe function.
//   * The Resend Idempotency-Key de-duplicates a resend after a crash between "accepted" and
//     "marked sent".

import { emailLayout, infoBox, paragraph } from "./email-layout.ts";
import {
  defaultSiteUrl,
  esc,
  type EmailSender,
  type Locale,
  type SendResult,
} from "./order-email.ts";
import { unsubscribePageUrl } from "./marketing-email.ts";

export type PrelaunchEmailPayload = {
  signup_id: string;
  recipient: string;
  locale: Locale | string;
  name: string | null;
  unsubscribe_token: string;
  attempt: number;
};

export type PrelaunchClaimResult =
  | { state: "claimed"; email: PrelaunchEmailPayload }
  | {
      state:
        "already_sent" | "in_progress" | "gave_up" | "not_found" | "skipped";
    };

export type PrelaunchEmailStatus =
  "sent" | "failed" | "not_configured" | PrelaunchClaimResult["state"];

export type PrelaunchEmailDeps = {
  claim: (signupId: string) => Promise<PrelaunchClaimResult>;
  complete: (signupId: string, result: SendResult) => Promise<void>;
  sender: EmailSender | null;
  from: string | undefined;
  replyTo?: string | undefined;
  siteUrl?: string | undefined;
  unsubscribeEndpoint?: string | undefined;
};

const tokenPattern = /^[0-9a-f]{64}$/;

const copy = {
  en: {
    subject: "You're on the list — Master Industrial Supplies",
    preheader:
      "Thank you for signing up. We'll contact you as soon as we open.",
    eyebrow: "EARLY ACCESS",
    title: "You're on the list",
    hello: (name: string | null) => (name ? `Hello ${name},` : "Hello,"),
    body: "Thank you for telling us what your business needs. Your answers help us choose the products, brands and services we offer from day one.",
    next: "What happens next",
    steps: [
      ["1", "Our team reads every answer."],
      ["2", "We contact you when the shop opens."],
      ["3", "You get access to our catalog, quotes and delivery in Libya."],
    ] as Array<[string, string]>,
    reply:
      "Anything else we should know? Just reply to this email — it reaches our team.",
    sign: "The Master Industrial Supplies team",
    why: "You're receiving this email because you signed up for launch news from Master Industrial Supplies.",
    unsubscribe: "Unsubscribe",
  },
  ar: {
    subject: "تم تسجيلك — Master Industrial Supplies",
    preheader: "شكراً لتسجيلك. سنتواصل معك فور افتتاحنا.",
    eyebrow: "وصول مبكر",
    title: "تم تسجيلك",
    hello: (name: string | null) => (name ? `مرحباً ${name}،` : "مرحباً،"),
    body: "شكراً لإخبارنا بما يحتاجه عملك. تساعدنا إجاباتك على اختيار المنتجات والعلامات التجارية والخدمات التي نقدمها من اليوم الأول.",
    next: "ماذا يحدث بعد ذلك",
    steps: [
      ["1", "يقرأ فريقنا كل إجابة."],
      ["2", "نتواصل معك عند افتتاح المتجر."],
      ["3", "تحصل على الكتالوج وعروض الأسعار والتوصيل داخل ليبيا."],
    ] as Array<[string, string]>,
    reply:
      "هل هناك ما يجب أن نعرفه؟ يكفي الرد على هذه الرسالة، فهي تصل إلى فريقنا.",
    sign: "فريق Master Industrial Supplies",
    why: "تصلك هذه الرسالة لأنك سجلت لتلقي أخبار افتتاح Master Industrial Supplies.",
    unsubscribe: "إلغاء الاشتراك",
  },
} as const;

export function renderPrelaunchEmail(
  email: PrelaunchEmailPayload,
  options: { siteUrl?: string } = {},
) {
  const locale: Locale = email.locale === "ar" ? "ar" : "en";
  const t = copy[locale];
  const base = (options.siteUrl || defaultSiteUrl).replace(/\/+$/, "");
  const unsubscribe = unsubscribePageUrl(email.unsubscribe_token, base);
  const name = email.name?.trim() || null;
  const text = [
    t.hello(name),
    "",
    t.body,
    "",
    `${t.next}:`,
    ...t.steps.map(([n, s]) => `${n}. ${s}`),
    "",
    t.reply,
    "",
    t.sign,
    "",
    "—",
    t.why,
    `${t.unsubscribe}: ${unsubscribe}`,
  ].join("\n");
  const html = emailLayout({
    locale,
    preheader: t.preheader,
    eyebrow: t.eyebrow,
    title: t.title,
    siteUrl: base,
    bodyHtml: [
      paragraph(t.hello(name)),
      paragraph(t.body),
      paragraph(t.next, "font-weight:bold"),
      infoBox(t.steps, locale),
      paragraph(t.reply),
      paragraph(t.sign, "font-weight:bold"),
    ].join("\n"),
    footerExtraHtml: `${esc(t.why)}<br><a href="${esc(unsubscribe)}" style="color:#D9D9D9">${esc(t.unsubscribe)}</a>`,
  });
  return { subject: t.subject, html, text, unsubscribeUrl: unsubscribe };
}

/** Claims, renders, sends and records the thank-you email of one sign-up. Safe to call again. */
export async function sendPrelaunchEmail(
  signupId: string,
  deps: PrelaunchEmailDeps,
): Promise<{ status: PrelaunchEmailStatus }> {
  // Check configuration before claiming, so a missing secret does not burn attempts.
  if (!deps.sender || !deps.from) return { status: "not_configured" };
  const claim = await deps.claim(signupId);
  if (claim.state !== "claimed") return { status: claim.state };
  const email = claim.email;
  if (!tokenPattern.test(email.unsubscribe_token)) {
    // Never send without a working unsubscribe link.
    try {
      await deps.complete(signupId, { ok: false, error: "invalid payload" });
    } catch {
      // Reclaimable later; it fails the same way until attempts run out.
    }
    return { status: "failed" };
  }
  const content = renderPrelaunchEmail(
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
      idempotencyKey: `prelaunch-thanks/${email.signup_id}`,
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
    await deps.complete(signupId, result);
  } catch {
    // Stays "sending" and becomes reclaimable after 5 minutes; the Idempotency-Key then stops
    // Resend from delivering a duplicate.
  }
  return { status: result.ok ? "sent" : "failed" };
}

// Shared look for every email (orders, quotes, win-back, monthly report). Runtime-neutral.
//
// Email-client safe: table layout, inline styles only, 600px card, system fonts, a "bulletproof"
// button, a hidden preheader, and right-to-left layout for Arabic. The logo is an inline
// attachment (cid:), see email-logo.ts. Every caller passes already-escaped HTML fragments; the
// helpers here escape the plain strings they receive.

import { esc } from "./escape.ts";
import { LOGO_CONTENT_ID, LOGO_HEIGHT, LOGO_WIDTH } from "./email-logo.ts";

export const brand = {
  red: "#C50516",
  ink: "#141414",
  text: "#1F2933",
  muted: "#52606D",
  line: "#E4E7EB",
  page: "#F2F2F0",
  panel: "#F7F7F5",
};

export type EmailLocale = "en" | "ar";

const fonts =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const footerCopy = {
  en: {
    tagline: "Industrial & workplace supplies · Libya",
    questions: "Questions? Reply to this email or write to",
  },
  ar: {
    tagline: "مستلزمات صناعية ومهنية · ليبيا",
    questions: "لديك سؤال؟ رد على هذه الرسالة أو راسلنا على",
  },
} as const;

export function emailLayout(options: {
  locale: EmailLocale;
  /** Short line shown next to the subject in inbox lists (hidden in the email). */
  preheader: string;
  /** Small red label above the title, e.g. "ORDER CONFIRMED". */
  eyebrow?: string;
  title: string;
  /** Escaped HTML for the main content. */
  bodyHtml: string;
  /** Escaped HTML added under the standard footer (e.g. unsubscribe). */
  footerExtraHtml?: string;
  siteUrl: string;
  contactEmail?: string;
}) {
  const rtl = options.locale === "ar";
  const dir = rtl ? "rtl" : "ltr";
  const start = rtl ? "right" : "left";
  const f = footerCopy[options.locale];
  const site = options.siteUrl.replace(/\/+$/, "");
  const siteLabel = site.replace(/^https?:\/\//, "");
  const contact = options.contactEmail || "contact@masteris.ly";
  const logoWidth = 220;
  const logoHeight = Math.round((LOGO_HEIGHT / LOGO_WIDTH) * logoWidth);
  return `<!doctype html>
<html lang="${options.locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(options.title)}</title>
<style>@media only screen and (max-width:480px){.mis-px{padding-left:20px!important;padding-right:20px!important}.mis-h1{font-size:21px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${brand.page};color:${brand.text};font-family:${fonts}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(options.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brand.page}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${brand.line}">
<tr><td class="mis-px" style="padding:24px 32px 20px;text-align:${start}" dir="ltr">
<a href="${esc(site)}" style="text-decoration:none"><img src="cid:${LOGO_CONTENT_ID}" width="${logoWidth}" height="${logoHeight}" alt="Master Industrial Supplies" style="display:block;border:0;width:${logoWidth}px;height:auto;max-width:100%;color:${brand.ink};font-weight:bold;font-size:18px"></a>
</td></tr>
<tr><td style="height:4px;line-height:4px;font-size:0;background:${brand.red}">&nbsp;</td></tr>
<tr><td class="mis-px" dir="${dir}" style="padding:32px 32px 16px;text-align:${start}">
${options.eyebrow ? `<p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${brand.red}">${esc(options.eyebrow)}</p>` : ""}
<h1 class="mis-h1" style="margin:0 0 20px;font-size:24px;line-height:1.3;color:${brand.ink}">${esc(options.title)}</h1>
<div style="font-size:15px;line-height:1.6;color:${brand.text}">
${options.bodyHtml}
</div>
</td></tr>
<tr><td class="mis-px" dir="${dir}" style="background:${brand.ink};padding:24px 32px;text-align:${start};font-size:13px;line-height:1.6;color:#D9D9D9">
<p style="margin:0 0 4px;font-weight:bold;color:#ffffff">Master Industrial Supplies</p>
<p style="margin:0 0 12px">${esc(f.tagline)}</p>
<p style="margin:0">${esc(f.questions)} <a href="mailto:${esc(contact)}" style="color:#ffffff">${esc(contact)}</a> · <a href="${esc(site)}" style="color:#ffffff">${esc(siteLabel)}</a></p>
${options.footerExtraHtml ? `<p style="margin:12px 0 0;font-size:12px;color:#A6A6A6">${options.footerExtraHtml}</p>` : ""}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function paragraph(text: string, style = "") {
  return `<p style="margin:0 0 16px;${style}">${esc(text)}</p>`;
}

/** A red call-to-action button (table-based so it renders in Outlook). */
export function emailButton(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>
<td style="background:${brand.red};border-radius:4px"><a href="${esc(href)}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${esc(label)}</a></td>
</tr></table>`;
}

/** A light box of label/value rows (values are plain strings, escaped here). */
export function infoBox(
  rows: Array<[string, string]>,
  locale: EmailLocale,
  options: { highlight?: boolean } = {},
) {
  const start = locale === "ar" ? "right" : "left";
  const border = options.highlight ? brand.red : brand.line;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${brand.panel};border-${start}:4px solid ${border}">
${rows
  .map(
    ([label, value]) =>
      `<tr><td style="padding:10px 16px;font-size:13px;color:${brand.muted};text-align:${start};vertical-align:top;white-space:nowrap">${esc(label)}</td><td style="padding:10px 16px;font-size:15px;font-weight:bold;color:${brand.ink};text-align:${start};vertical-align:top">${esc(value)}</td></tr>`,
  )
  .join("\n")}
</table>`;
}

/** A small uppercase section heading. */
export function sectionHeading(text: string) {
  return `<h2 style="margin:28px 0 12px;font-size:13px;letter-spacing:1.2px;text-transform:uppercase;color:${brand.muted}">${esc(text)}</h2>`;
}

/** Note in small grey text. */
export function note(text: string) {
  return `<p style="margin:0 0 16px;font-size:13px;color:${brand.muted}">${esc(text)}</p>`;
}

/** A highlighted sentence (e.g. the amount to pay on delivery). */
export function callout(text: string, locale: EmailLocale) {
  const start = locale === "ar" ? "right" : "left";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:${brand.panel};border-${start}:4px solid ${brand.red}"><tr><td style="padding:14px 16px;font-size:15px;font-weight:bold;color:${brand.ink};text-align:${start}">${esc(text)}</td></tr></table>`;
}

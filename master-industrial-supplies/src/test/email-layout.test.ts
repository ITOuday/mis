// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  callout,
  emailButton,
  emailLayout,
  infoBox,
} from "../../supabase/functions/_shared/email-layout.ts";
import {
  LOGO_CONTENT_ID,
  LOGO_PNG_BASE64,
} from "../../supabase/functions/_shared/email-logo.ts";
import {
  createResendSender,
  type OutgoingEmail,
} from "../../supabase/functions/_shared/order-email.ts";

describe("emailLayout", () => {
  it("wraps content with the logo, preheader, escaped title and footer", () => {
    const html = emailLayout({
      locale: "en",
      preheader: "Your <order>",
      eyebrow: "Order",
      title: "Hello <there>",
      bodyHtml: "<p>body</p>",
      siteUrl: "https://shop.example/",
    });
    expect(html).toContain('lang="en" dir="ltr"');
    expect(html).toContain(`src="cid:${LOGO_CONTENT_ID}"`);
    expect(html).toContain('alt="Master Industrial Supplies"');
    expect(html).toContain("Your &lt;order&gt;");
    expect(html).toContain("Hello &lt;there&gt;");
    expect(html).toContain("<p>body</p>");
    expect(html).toContain('href="https://shop.example"');
    expect(html).toContain(">shop.example<");
    expect(html).toContain("mailto:contact@masteris.ly");
  });

  it("lays out Arabic right to left", () => {
    const html = emailLayout({
      locale: "ar",
      preheader: "x",
      title: "مرحبا",
      bodyHtml: "",
      siteUrl: "https://masteris.ly",
    });
    expect(html).toContain('lang="ar" dir="rtl"');
    expect(html).toContain("text-align:right");
    expect(html).toContain("مستلزمات صناعية ومهنية");
  });

  it("escapes helper text", () => {
    expect(emailButton("https://x.test/?a=1&b=2", "Go <now>")).toContain(
      'href="https://x.test/?a=1&amp;b=2"',
    );
    expect(emailButton("https://x.test", "Go <now>")).toContain(
      "Go &lt;now&gt;",
    );
    expect(infoBox([["A<", "B>"]], "en")).toContain("A&lt;");
    expect(callout("Pay <cash>", "ar")).toContain("border-right:4px");
  });
});

describe("logo attachment", () => {
  async function bodyFor(email: OutgoingEmail) {
    let body: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "re_1" }), { status: 200 });
    });
    await createResendSender({
      apiKey: "re_test_key_123",
      fetch: fetchMock as unknown as typeof fetch,
    })(email);
    return body;
  }
  const base: OutgoingEmail = {
    from: "a@b.test",
    to: "c@d.test",
    subject: "s",
    html: "<p>x</p>",
    text: "t",
    idempotencyKey: "k",
  };

  it("attaches the inline logo only when the email uses it", async () => {
    const withLogo = await bodyFor({
      ...base,
      html: `<img src="cid:${LOGO_CONTENT_ID}">`,
    });
    expect(withLogo["attachments"]).toEqual([
      {
        filename: "mis-logo.png",
        content: LOGO_PNG_BASE64,
        content_type: "image/png",
        content_id: LOGO_CONTENT_ID,
      },
    ]);
    expect(await bodyFor(base)).not.toHaveProperty("attachments");
  });

  it("keeps the logo small", () => {
    expect(LOGO_PNG_BASE64.length).toBeLessThan(16000);
    expect(LOGO_PNG_BASE64.startsWith("iVBOR")).toBe(true);
  });
});

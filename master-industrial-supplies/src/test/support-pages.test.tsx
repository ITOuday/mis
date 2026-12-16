import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import type { QuoteSubmitter } from "@/features/quotes/QuotePage";
import {
  parseQuoteList,
  resetQuoteListCache,
  QUOTE_LIST_KEY,
} from "@/features/quotes/quoteList";
import { products } from "@/features/store/catalog";
import { StoreProvider } from "@/features/store/state";
import { ProductCard, SiteHeader } from "@/features/store/ui";
import { QuotePage, InformationPage } from "@/features/company/SupportPages";
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
async function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <StoreProvider>{node}</StoreProvider>
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
});
async function click(text: string) {
  const button = [...container.querySelectorAll("button")].find(
    (b) => b.textContent === text,
  );
  expect(button).toBeTruthy();
  await act(async () => button!.click());
}
async function submit_(form: HTMLFormElement) {
  await act(async () => {
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}
/** Sets a field the way typing does, so React state (controlled fields) follows. */
function fill(form: HTMLFormElement, name: string, value: string) {
  const field = form.elements.namedItem(name) as
    HTMLInputElement | HTMLTextAreaElement;
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function withAuth(node: ReactNode, user: User | null = null) {
  const value: AuthContextValue = {
    client: null,
    session: null,
    user,
    loading: false,
    sessionError: "",
  };
  return <AuthContext.Provider value={value}>{node}</AuthContext.Provider>;
}
const filledForm = () => {
  const form = container.querySelector<HTMLFormElement>(
    'form[aria-label="Quote request form"]',
  )!;
  fill(form, "name", "TEST ONLY Buyer");
  fill(form, "email", "delivered@resend.dev");
  fill(form, "city", "Tripoli");
  fill(form, "requirements", "TEST ONLY: 10 pairs of gloves, size 9");
  return form;
};
describe("Quote requests", () => {
  it("sends the request with the cart items and shows the reference", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":2}]',
    );
    const submit = vi.fn<QuoteSubmitter>(async () => ({
      ok: true as const,
      reference: "Q-000042",
    }));
    await render(withAuth(<QuotePage submit={submit} />));
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Quote request form"]',
    )!;
    expect(form.checkValidity()).toBe(false);
    expect(container.textContent).toContain("Include the 1 item(s) in my cart");
    filledForm();
    fill(form, "phone", "+218 91 000 0000");
    expect(form.checkValidity()).toBe(true);
    await submit_(form);
    expect(submit).toHaveBeenCalledTimes(1);
    const [input, key] = submit.mock.calls[0]!;
    expect(input).toMatchObject({
      name: "TEST ONLY Buyer",
      email: "delivered@resend.dev",
      phone: "+218 91 000 0000",
      city: "Tripoli",
      locale: "en",
      items: [{ sku: "MIS-0001", name: "Safety helmet EN397", quantity: 2 }],
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    const status = container.querySelector('[role="status"]')!.textContent;
    expect(status).toContain("Q-000042");
    expect(status).toContain("email you at delivered@resend.dev");
  });

  it("reuses the same key when retrying after a failure, and can leave the cart out", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":2}]',
    );
    const submit = vi
      .fn<QuoteSubmitter>()
      .mockResolvedValueOnce({ ok: false, error: "network" })
      .mockResolvedValueOnce({
        ok: false,
        error: "invalid_request",
        field: "phone",
      })
      .mockResolvedValueOnce({ ok: false, error: "rate_limited" });
    await render(withAuth(<QuotePage submit={submit} />));
    const form = filledForm();
    const include = form.elements.namedItem("include_cart") as HTMLInputElement;
    await act(async () => include.click());
    await submit_(form);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "could not be sent",
    );
    await submit_(form);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Please check your phone number.",
    );
    await submit_(form);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "several requests today",
    );
    const keys = submit.mock.calls.map((c) => c[1]);
    expect(new Set(keys).size).toBe(1);
    expect(submit.mock.calls[0]![0].items).toEqual([]);
  });

  it("pre-fills a signed-in customer's details and silently drops bot submissions", async () => {
    const submit = vi.fn<QuoteSubmitter>();
    const user = {
      id: "e0000000-0000-4000-8000-000000000001",
      email: "test-customer@example.test",
      user_metadata: {
        full_name: "TEST ONLY Customer",
        company: "TEST ONLY Co",
      },
    } as unknown as User;
    await render(withAuth(<QuotePage submit={submit} />, user));
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Quote request form"]',
    )!;
    const value = (name: string) =>
      (form.elements.namedItem(name) as HTMLInputElement).value;
    expect(value("email")).toBe("test-customer@example.test");
    expect(value("name")).toBe("TEST ONLY Customer");
    expect(value("company")).toBe("TEST ONLY Co");
    filledForm();
    fill(form, "website", "http://spam.example");
    await submit_(form);
    expect(submit).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Request sent",
    );
  });

  it("explains when requests cannot be sent (no server configured)", async () => {
    await render(withAuth(<QuotePage />));
    await submit_(filledForm());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "can't be sent right now",
    );
  });
});
describe("Quotation cart", () => {
  afterEach(() => resetQuoteListCache());

  it("adds an out-of-stock product from its card with the Quote button", async () => {
    const degreaser = products.find((p) => p.id === "degreaser")!;
    await render(<ProductCard product={degreaser} />);
    const quote =
      container.querySelector<HTMLAnchorElement>('a[href="/quote"]');
    expect(quote?.textContent).toBe("Quote");
    quote!.addEventListener("click", (e) => e.preventDefault());
    await act(async () => quote!.click());
    expect(
      parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY)).map((l) => l.sku),
    ).toEqual(["MIS-0014"]);
  });

  it("lists the products, sends them without typed requirements, then empties the list", async () => {
    localStorage.setItem(
      QUOTE_LIST_KEY,
      JSON.stringify([
        {
          productId: "degreaser",
          sku: "MIS-0014",
          name: { en: "Industrial degreaser 5 L", ar: "مزيل شحوم صناعي 5 لتر" },
          quantity: 1,
        },
        {
          productId: "grease",
          sku: "MIS-0013",
          name: {
            en: "Multi-purpose grease 1 kg",
            ar: "شحم متعدد الأغراض 1 كغ",
          },
          quantity: 4,
        },
      ]),
    );
    const submit = vi.fn<QuoteSubmitter>(async () => ({
      ok: true as const,
      reference: "Q-000099",
    }));
    await render(withAuth(<QuotePage submit={submit} />));
    expect(container.textContent).toContain("Products in your request (2)");
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Quote request form"]',
    )!;
    fill(form, "quote-qty-MIS-0014", "12");
    await act(async () => {
      (
        container.querySelector(
          'button[aria-label="Remove Multi-purpose grease 1 kg"]',
        ) as HTMLButtonElement
      ).click();
    });
    fill(form, "name", "TEST ONLY Buyer");
    fill(form, "email", "delivered@resend.dev");
    fill(form, "city", "Tripoli");
    expect(form.checkValidity()).toBe(true);
    await submit_(form);
    expect(submit.mock.calls[0]![0]).toMatchObject({
      requirements: "Quote requested for the products listed.",
      items: [
        { sku: "MIS-0014", name: "Industrial degreaser 5 L", quantity: 12 },
      ],
    });
    expect(container.textContent).toContain("Q-000099");
    expect(parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY))).toEqual([]);
  });
});
describe("Help pages and shared navigation", () => {
  it.each(["delivery", "returns", "privacy", "terms"] as const)(
    "renders %s with related policy links",
    async (kind) => {
      await render(<InformationPage kind={kind} />);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      expect(
        container.querySelector(`main a[href="/${kind}"][aria-current="page"]`),
      ).not.toBeNull();
      expect(container.querySelector('a[href="#main-content"]')).not.toBeNull();
      expect(container.querySelector('main[id="main-content"]')).not.toBeNull();
      for (const path of [
        "/account",
        "/quote",
        "/privacy",
        "/terms",
        "/delivery",
        "/returns",
      ])
        expect(
          container.querySelector(`footer a[href="${path}"]`),
        ).not.toBeNull();
    },
  );
  it("has a native mobile menu with company and help links", async () => {
    await render(<SiteHeader />);
    const menu = container.querySelector("header details")!;
    expect(menu.querySelector("summary")?.textContent).toContain(
      "Company & help",
    );
    expect(menu.querySelector('a[href="/quote"]')).not.toBeNull();
    expect(menu.querySelector('a[href="/contact"]')).not.toBeNull();
  });
  it("supports Arabic support content", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(<InformationPage kind="privacy" />);
    expect(container.querySelector("h1")?.textContent).toBe("معلومات الخصوصية");
    expect(document.documentElement.dir).toBe("rtl");
  });
});

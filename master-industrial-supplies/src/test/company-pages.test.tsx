import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StoreProvider } from "@/features/store/state";
import {
  AboutPage,
  ServicesPage,
  FaqPage,
  ContactPage,
} from "@/features/company/CompanyPages";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
async function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  // The header search box loads suggestions through React Query, as in the app root.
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
}
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
});
async function fill(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  await act(async () => {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
      element,
      value,
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
describe("Company pages", () => {
  it.each([
    [AboutPage, "About us", "/about"],
    [ServicesPage, "Our services", "/services"],
    [ContactPage, "Contact us", "/contact"],
    [FaqPage, "Frequently asked questions", "/faq"],
  ] as const)(
    "renders company content with navigation and a single page heading",
    async (Page, heading, href) => {
      await render(<Page />);
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      expect(container.querySelector("h1")?.textContent).toBe(heading);
      expect(
        container.querySelector(`a[href="${href}"][aria-current="page"]`),
      ).not.toBeNull();
      expect(
        container.querySelector('nav[aria-label="Breadcrumb"]')?.textContent,
      ).not.toContain("/ /");
      for (const path of ["/about", "/services", "/faq", "/contact"])
        expect(container.querySelector(`a[href="${path}"]`)).not.toBeNull();
    },
  );
  it("renders linked service categories", async () => {
    await render(<ServicesPage />);
    expect(
      container.querySelector('a[href="/shop?category=7"]'),
    ).not.toBeNull();
    expect(container.textContent).toContain("What to include in an enquiry");
  });
  it("filters FAQ questions and resets an empty search", async () => {
    await render(<FaqPage />);
    expect(container.querySelectorAll("main details")).toHaveLength(10);
    const search = container.querySelector<HTMLInputElement>(
      'main input[type="search"]',
    )!;
    await fill(search, "return and warranty");
    expect(container.querySelectorAll("main details")).toHaveLength(1);
    await fill(search, "no-such-question");
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "No matching questions",
    );
    const clear = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Clear search",
    )!;
    await act(async () => clear.click());
    expect(container.querySelectorAll("main details")).toHaveLength(10);
  });
  it("validates and previews a contact enquiry without submitting or storing it", async () => {
    await render(<ContactPage />);
    const form =
      container.querySelector<HTMLFormElement>("form:has(textarea)")!;
    expect(form.checkValidity()).toBe(false);
    await fill(
      form.querySelector<HTMLInputElement>('[name="name"]')!,
      "Demo Customer",
    );
    await fill(
      form.querySelector<HTMLInputElement>('[name="email"]')!,
      "demo@example.com",
    );
    await fill(
      form.querySelector<HTMLTextAreaElement>('[name="message"]')!,
      "Please help me find workshop supplies.",
    );
    expect(form.checkValidity()).toBe(true);
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Enquiry preview — not sent",
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Demo Customer",
    );
    expect(localStorage.getItem("mis-enquiry")).toBeNull();
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((b) => b.textContent === "Edit enquiry")!
        .click(),
    );
    expect(form.hidden).toBe(false);
    expect(form.querySelector<HTMLInputElement>('[name="name"]')?.value).toBe(
      "Demo Customer",
    );
  });
  it("supports Arabic content and navigation", async () => {
    localStorage.setItem("mis-lang", "ar");
    await render(<AboutPage />);
    expect(container.querySelector("h1")?.textContent).toBe("من نحن");
    expect(document.documentElement.dir).toBe("rtl");
    expect(container.querySelector('a[href="/services"]')?.textContent).toBe(
      "خدماتنا",
    );
  });
});

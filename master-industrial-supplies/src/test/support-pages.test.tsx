import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, afterEach } from "vitest";
import { StoreProvider } from "@/features/store/state";
import { SiteHeader } from "@/features/store/ui";
import {
  AccountPage,
  QuotePage,
  InformationPage,
} from "@/features/company/SupportPages";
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
async function submit(form: HTMLFormElement) {
  await act(async () => {
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
}
function fill(form: HTMLFormElement, name: string, value: string) {
  const field = form.elements.namedItem(name) as HTMLInputElement;
  field.value = value;
}
describe("Account previews", () => {
  it("validates sign-in and clears demo credentials without saving them", async () => {
    await render(<AccountPage />);
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Demo account form"]',
    )!;
    expect(form.checkValidity()).toBe(false);
    fill(form, "email", "demo@example.com");
    fill(form, "password", "made-up-password");
    expect(form.checkValidity()).toBe(true);
    await submit(form);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Sign-in preview complete",
    );
    expect(container.querySelector('input[name="password"]')).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain("made-up-password");
    await click("Back to sign in");
    expect(
      container.querySelector<HTMLInputElement>('input[name="email"]')?.value,
    ).toBe("");
  });
  it("provides a validated registration preview", async () => {
    await render(<AccountPage />);
    await click("Create account");
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Demo account form"]',
    )!;
    fill(form, "name", "Demo User");
    fill(form, "company", "Demo Company");
    fill(form, "email", "demo@example.com");
    fill(form, "password", "made-up-password");
    expect(form.checkValidity()).toBe(false);
    await act(async () =>
      form.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(),
    );
    expect(form.checkValidity()).toBe(true);
    await submit(form);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Registration preview complete",
    );
  });
  it("previews password reset without implying an email was sent", async () => {
    await render(<AccountPage />);
    await click("Forgot password?");
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Demo account form"]',
    )!;
    expect(form.querySelector('input[name="password"]')).toBeNull();
    fill(form, "email", "demo@example.com");
    await submit(form);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Reset preview complete",
    );
    expect(container.textContent).toContain("Nothing was submitted or stored");
  });
});
describe("Quote requests", () => {
  it("copies cart references into a draft and preserves the draft when editing", async () => {
    localStorage.setItem(
      "mis-cart",
      '[{"productId":"safety-helmet","quantity":2}]',
    );
    await render(<QuotePage />);
    const form = container.querySelector<HTMLFormElement>(
      'form[aria-label="Quote request form"]',
    )!;
    expect(form.checkValidity()).toBe(false);
    await click("Append items from my cart");
    expect(
      (form.elements.namedItem("requirements") as HTMLTextAreaElement).value,
    ).toContain("MIS-0001");
    fill(form, "name", "Demo Customer");
    fill(form, "email", "demo@example.com");
    fill(form, "city", "Tripoli");
    expect(form.checkValidity()).toBe(true);
    await submit(form);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Quote request preview — not sent",
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "× 2",
    );
    expect(localStorage.getItem("mis-quote")).toBeNull();
    await click("Edit request");
    expect(form.hidden).toBe(false);
    expect((form.elements.namedItem("name") as HTMLInputElement).value).toBe(
      "Demo Customer",
    );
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

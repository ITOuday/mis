import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider } from "@/features/store/state";
import { AdminPage, type AdminApi } from "@/features/admin/AdminPage";
import type { CatalogAdminApi } from "@/features/admin/catalog/service";
import type { QuoteRow, QuotesApi } from "@/features/quotes/service";

// TEST ONLY quote requests; nothing here talks to Supabase.

let root: Root | undefined;
let container: HTMLDivElement;
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
});

const staff = { id: "aa000000-0000-4000-8000-0000000000aa" } as User;
const auth: AuthContextValue = {
  client: null,
  session: null,
  user: staff,
  loading: false,
  sessionError: "",
};

function quote(overrides: Partial<QuoteRow> = {}): QuoteRow {
  return {
    id: "a1000000-0000-4000-8000-000000000001",
    reference: "Q-000001",
    contact_name: "TEST ONLY Buyer",
    email: "delivered@resend.dev",
    phone: "+218 91 000 0000",
    company: "TEST ONLY Co",
    city: "Tripoli",
    requirements: "TEST ONLY: 10 pairs of gloves, size 9",
    timeline: "within 2 weeks",
    items: [{ sku: "TEST-ONLY-0004", name: "TEST ONLY gloves", quantity: 10 }],
    locale: "ar",
    status: "new",
    outcome: null,
    staff_note: null,
    submitted_at: "2026-12-15T10:00:00Z",
    reviewed_at: null,
    closed_at: null,
    has_account: false,
    email_status: null,
    email_error: null,
    ...overrides,
  };
}
const SECOND = "a2000000-0000-4000-8000-000000000002";

function quotesApi(
  rows: QuoteRow[],
  overrides: Partial<QuotesApi> = {},
): QuotesApi {
  return {
    list: vi.fn(async () => rows),
    review: vi.fn(async () => ({
      status: "in_review",
      changed: true,
      email: "sent",
    })),
    close: vi.fn(async () => {}),
    saveNote: vi.fn(async () => {}),
    ...overrides,
  };
}
function ordersApi(role: "admin" | "catalog_manager"): AdminApi {
  return {
    staffRole: vi.fn(async () => role),
    listOrders: vi.fn(async () => []),
    getOrder: vi.fn(async () => null),
    ship: vi.fn(),
    deliver: vi.fn(),
    cancel: vi.fn(),
    failDelivery: vi.fn(),
  } as unknown as AdminApi;
}
const catalogApi = {
  listCategories: vi.fn(async () => []),
  listProducts: vi.fn(async () => []),
} as unknown as CatalogAdminApi;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
async function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <StoreProvider>
          <AuthContext.Provider value={auth}>{node}</AuthContext.Provider>
        </StoreProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
}
const buttonNamed = (label: string) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label,
  );
async function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
  await settle();
}
async function setValue(name: string, value: string) {
  const element = container.querySelector<
    HTMLTextAreaElement | HTMLSelectElement
  >(`[name="${name}"]`)!;
  const proto =
    element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLTextAreaElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}

describe("admin quote requests", () => {
  it("shows a Quotes tab with the number of new requests to admins only", async () => {
    const api = quotesApi([
      quote(),
      quote({ id: SECOND, reference: "Q-000002", status: "in_review" }),
    ]);
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    const tabs = [
      ...container.querySelectorAll('[role="tablist"] [role="tab"]'),
    ].map((t) => t.textContent);
    expect(tabs).toContain("Quotes (1 new)");
    await act(async () => root?.unmount());
    container.remove();
    const managerApi = quotesApi([quote()]);
    await render(
      <AdminPage
        api={ordersApi("catalog_manager")}
        catalogApi={catalogApi}
        quotesApi={managerApi}
      />,
    );
    expect(container.textContent).not.toContain("Quotes");
    expect(managerApi.list).not.toHaveBeenCalled();
  });

  it("lists open requests and filters by status", async () => {
    const api = quotesApi([
      quote(),
      quote({
        id: SECOND,
        reference: "Q-000002",
        status: "closed",
        outcome: "won",
        closed_at: "2026-12-15T12:00:00Z",
      }),
    ]);
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    await click(buttonNamed("Quotes (1 new)"));
    expect(container.querySelector('[data-quote="Q-000001"]')).toBeTruthy();
    expect(container.querySelector('[data-quote="Q-000002"]')).toBeNull();
    await click(buttonNamed("Closed (1)"));
    expect(
      container.querySelector('[data-quote="Q-000002"]')?.textContent,
    ).toContain("Won");
  });

  it("reviews a new request after confirmation and reports the email", async () => {
    const api = quotesApi([quote()]);
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    await click(buttonNamed("Quotes (1 new)"));
    await click(buttonNamed("Q-000001"));
    expect(container.textContent).toContain(
      "TEST ONLY: 10 pairs of gloves, size 9",
    );
    expect(
      container.querySelector('a[href^="mailto:delivered@resend.dev"]'),
    ).toBeTruthy();
    expect(container.querySelector('a[href="tel:+218910000000"]')).toBeTruthy();
    expect(container.textContent).toContain("(in Arabic)");
    await click(buttonNamed("Mark in review & notify customer"));
    expect(api.review).not.toHaveBeenCalled();
    await click(buttonNamed("Confirm: mark in review & email customer"));
    expect(api.review).toHaveBeenCalledWith(quote().id);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "The customer has been emailed",
    );
  });

  it("explains an unsent email and offers a retry", async () => {
    const api = quotesApi(
      [
        quote({
          status: "in_review",
          reviewed_at: "2026-12-15T11:00:00Z",
          email_status: "failed",
          email_error: "resend 500: down",
        }),
      ],
      {
        review: vi.fn(async () => ({
          status: "in_review",
          changed: false,
          email: "failed",
        })),
      },
    );
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    await click(buttonNamed("Quotes"));
    await click(buttonNamed("Q-000001"));
    expect(container.textContent).toContain("resend 500: down");
    await click(buttonNamed("Retry the email"));
    expect(api.review).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "the email could not be sent",
    );
  });

  it("saves follow-up notes and closes with an outcome", async () => {
    const api = quotesApi([
      quote({
        status: "in_review",
        reviewed_at: "2026-12-15T11:00:00Z",
        email_status: "sent",
      }),
    ]);
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    await click(buttonNamed("Quotes"));
    await click(buttonNamed("Q-000001"));
    expect(container.textContent).toContain("Customer notified by email.");
    await setValue("staff_note", "Called, prices sent by email");
    await click(buttonNamed("Save note"));
    expect(api.saveNote).toHaveBeenCalledWith(
      quote().id,
      "Called, prices sent by email",
    );
    await click(buttonNamed("Close request…"));
    expect(buttonNamed("Confirm close")?.disabled).toBe(true);
    await setValue("outcome", "won");
    await setValue("close_note", "Order agreed by phone");
    await click(buttonNamed("Confirm close"));
    expect(api.close).toHaveBeenCalledWith(
      quote().id,
      "won",
      "Order agreed by phone",
    );
  });

  it("offers only 'spam' when closing a request that was never reviewed", async () => {
    const api = quotesApi([quote()]);
    await render(
      <AdminPage
        api={ordersApi("admin")}
        catalogApi={catalogApi}
        quotesApi={api}
      />,
    );
    await click(buttonNamed("Quotes (1 new)"));
    await click(buttonNamed("Q-000001"));
    await click(buttonNamed("Close request…"));
    const options = [
      ...container.querySelectorAll<HTMLOptionElement>(
        '[name="outcome"] option',
      ),
    ].map((o) => o.value);
    expect(options).toEqual(["", "spam"]);
  });
});

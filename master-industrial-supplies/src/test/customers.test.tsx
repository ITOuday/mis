import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider } from "@/features/store/state";
import {
  contactsToCsv,
  csvCell,
  parseContact,
  parseContactPage,
  parseOverview,
  parseTags,
  type Contact,
  type CustomersAdminApi,
  type MarketingApi,
  type UnsubscribeApi,
  type WinbackOverview,
} from "@/features/customers/service";
import { CustomersAdmin } from "@/features/customers/CustomersAdmin";
import { UnsubscribePage } from "@/features/customers/UnsubscribePage";
import { MarketingPreference } from "@/features/customers/MarketingPreference";

// TEST ONLY contacts; nothing here talks to Supabase.

const TOKEN = "cd".repeat(32);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // The unsubscribe page switches to the contact's language, which is remembered.
  localStorage.clear();
});

function renderWith(node: ReactNode, user: User | null = null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const auth: AuthContextValue = {
    client: null,
    session: null,
    user,
    loading: false,
    sessionError: "",
  };
  return render(
    <QueryClientProvider client={client}>
      <StoreProvider>
        <AuthContext.Provider value={auth}>{node}</AuthContext.Provider>
      </StoreProvider>
    </QueryClientProvider>,
  );
}

const contact = (overrides: Partial<Contact> = {}): Contact =>
  parseContact({
    id: "c1",
    email: "test-buyer@example.test",
    has_account: true,
    name: "TEST Buyer",
    phone: "0910000000",
    company: "TEST ONLY Co",
    city: "Tripoli",
    locale: "en",
    source: "order",
    tags: ["vip"],
    notes: null,
    subscribed: true,
    first_seen_at: "2026-06-01T10:00:00Z",
    last_activity_at: "2026-08-01T10:00:00Z",
    orders_count: 2,
    delivered_count: 2,
    open_orders: 0,
    total_spent_lyd: "15.000",
    first_order_at: "2026-06-01T10:00:00Z",
    last_order_at: "2026-08-01T10:00:00Z",
    quotes_count: 1,
    winback_ready: true,
    ...overrides,
  });

const overview: WinbackOverview = parseOverview({
  enabled: false,
  after_days: 90,
  repeat_months: 6,
  daily_cap: 50,
  ready_now: 3,
  sent_30_days: 1,
  sent_total: 4,
  waiting: 0,
  unsubscribed: 2,
  recent: [
    {
      id: "m1",
      contact_id: "c1",
      email: "test-buyer@example.test",
      name: "TEST Buyer",
      status: "skipped",
      skip_reason: "open_order",
      created_at: "2026-12-01T10:00:00Z",
    },
  ],
});

function adminApi(
  overrides: Partial<CustomersAdminApi> = {},
): CustomersAdminApi {
  return {
    list: vi.fn(async () => ({ total: 1, rows: [contact()] })),
    update: vi.fn(async () => {}),
    unsubscribe: vi.fn(async () => {}),
    overview: vi.fn(async () => overview),
    setEnabled: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("customer service helpers", () => {
  it("parses contact pages defensively", () => {
    expect(parseContactPage(null)).toEqual({ total: 0, rows: [] });
    const c = contact({});
    expect(c.total_spent_lyd).toBe(15);
    expect(c.review_rating).toBeNull();
    expect(parseContact({ source: "weird", locale: "fr" })).toMatchObject({
      source: "account",
      locale: "en",
      subscribed: true,
      tags: [],
    });
  });

  it("normalizes tags like the database", () => {
    expect(parseTags(" VIP, vip ,Contractor,, ")).toEqual([
      "vip",
      "contractor",
    ]);
  });

  it("escapes CSV cells and neutralizes spreadsheet formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+218 91")).toBe("'+218 91");
    expect(csvCell(null)).toBe("");
    const csv = contactsToCsv([
      contact({ name: "=cmd", notes: "line1\nline2", tags: ["a", "b"] }),
    ]);
    expect(csv.startsWith("\uFEFFemail,name,phone")).toBe(true);
    const row = csv.split("\r\n")[1]!;
    expect(row).toContain("test-buyer@example.test,'=cmd,0910000000");
    expect(row).toContain(",15.000,");
    expect(row).toContain("a; b");
    expect(row).toContain('"line1\nline2"');
  });
});

describe("CustomersAdmin", () => {
  it("lists contacts with live figures, searches and filters", async () => {
    const api = adminApi();
    renderWith(<CustomersAdmin api={api} />);
    expect(await screen.findByText("TEST Buyer")).toBeTruthy();
    expect(screen.getByText("1 contacts")).toBeTruthy();
    expect(screen.getByText("TEST ONLY Co · Tripoli")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search contacts"), {
      target: { value: " tripoli " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith({
        search: "tripoli",
        filter: "all",
        limit: 50,
        offset: 0,
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Inactive (win-back ready)" }),
    );
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ filter: "winback_ready" }),
      ),
    );
  });

  it("exports the whole filtered list as CSV", async () => {
    const api = adminApi();
    const createObjectURL = vi.fn(() => "blob:test");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    renderWith(<CustomersAdmin api={api} />);
    await screen.findByText("TEST Buyer");
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
    expect(api.list).toHaveBeenLastCalledWith({
      search: "",
      filter: "all",
      limit: 5000,
      offset: 0,
    });
    expect(createObjectURL).toHaveBeenCalled();
  });

  it("saves notes and tags, and records an unsubscribe request", async () => {
    const api = adminApi();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWith(<CustomersAdmin api={api} />);
    fireEvent.click(await screen.findByText("TEST Buyer"));
    expect(screen.getByText("2 (2 delivered, 0 open)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Staff notes/), {
      target: { value: "Prefers phone" },
    });
    fireEvent.change(screen.getByLabelText(/Tags, separated/), {
      target: { value: "VIP, contractor" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save notes and tags" }),
    );
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith("c1", "Prefers phone", [
        "vip",
        "contractor",
      ]),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Record unsubscribe request" }),
    );
    await waitFor(() => expect(api.unsubscribe).toHaveBeenCalledWith("c1"));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Record unsubscribe request" }),
      ).toBeNull(),
    );
  });

  it("shows the win-back rules and log, and switches only after confirmation", async () => {
    const api = adminApi();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
    renderWith(<CustomersAdmin api={api} />);
    fireEvent.click(screen.getByRole("button", { name: "Win-back email" }));
    expect(
      await screen.findByText("Status: OFF — nothing is sent."),
    ).toBeTruthy();
    expect(screen.getByText(/more than 90 days ago/)).toBeTruthy();
    expect(screen.getByText(/once every 6 months/)).toBeTruthy();
    expect(screen.getByText("Not sent — has an open order")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch on" }));
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("3 customer(s) are ready"),
    );
    expect(api.setEnabled).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Switch on" }));
    await waitFor(() => expect(api.setEnabled).toHaveBeenCalledWith(true));
  });
});

describe("UnsubscribePage", () => {
  const unsubscribeApi = (
    overrides: Partial<UnsubscribeApi> = {},
  ): UnsubscribeApi => ({
    unsubscribe: vi.fn(async () => ({
      state: "unsubscribed" as const,
      email: "t***@example.test",
      locale: "en" as const,
    })),
    resubscribe: vi.fn(async () => true),
    ...overrides,
  });

  it("refuses a malformed link without calling the server", async () => {
    const api = unsubscribeApi();
    renderWith(<UnsubscribePage token="nope" api={api} />);
    expect(await screen.findByText("This link is not valid")).toBeTruthy();
    expect(api.unsubscribe).not.toHaveBeenCalled();
  });

  it("unsubscribes on opening the link (one click), once, and can undo", async () => {
    const api = unsubscribeApi();
    renderWith(<UnsubscribePage token={TOKEN} api={api} />);
    expect(await screen.findByText("You're unsubscribed")).toBeTruthy();
    expect(
      screen.getByText(/t\*\*\*@example\.test will no longer/),
    ).toBeTruthy();
    expect(api.unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.unsubscribe).toHaveBeenCalledWith(TOKEN);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(await screen.findByText("You're subscribed again")).toBeTruthy();
    expect(api.resubscribe).toHaveBeenCalledWith(TOKEN);
  });

  it("shows the page in the contact's language", async () => {
    const api = unsubscribeApi({
      unsubscribe: vi.fn(async () => ({
        state: "already_unsubscribed" as const,
        email: "t***@example.test",
        locale: "ar" as const,
      })),
    });
    renderWith(<UnsubscribePage token={TOKEN} api={api} />);
    expect(await screen.findByText("تم إلغاء اشتراكك")).toBeTruthy();
  });

  it("reports unknown links and errors with a retry", async () => {
    renderWith(
      <UnsubscribePage
        token={TOKEN}
        api={unsubscribeApi({
          unsubscribe: vi.fn(async () => ({ state: "not_found" as const })),
        })}
      />,
    );
    expect(await screen.findByText("This link is not valid")).toBeTruthy();
    cleanup();
    const failing = unsubscribeApi({
      unsubscribe: vi
        .fn<UnsubscribeApi["unsubscribe"]>()
        .mockRejectedValueOnce(new Error("network"))
        .mockResolvedValue({
          state: "unsubscribed",
          email: "t***@example.test",
          locale: "en",
        }),
    });
    renderWith(<UnsubscribePage token={TOKEN} api={failing} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You're unsubscribed")).toBeTruthy();
  });
});

describe("MarketingPreference", () => {
  const user = { id: "u1" } as User;

  it("is hidden for visitors", () => {
    const api: MarketingApi = { get: vi.fn(async () => true), set: vi.fn() };
    const { container } = renderWith(
      <MarketingPreference source="account" api={api} />,
    );
    expect(container.querySelector("input")).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("shows the saved choice and saves a change with its source", async () => {
    const api: MarketingApi = {
      get: vi.fn(async () => true),
      set: vi.fn(async () => {}),
    };
    renderWith(<MarketingPreference source="checkout" api={api} />, user);
    const box = (await screen.findByRole("checkbox")) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() =>
      expect(api.set).toHaveBeenCalledWith(false, "checkout"),
    );
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(
      false,
    );
  });
});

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
import type { SupabaseClient } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { StoreProvider } from "@/features/store/state";
import { CatalogPage } from "@/features/store/CatalogPage";
import {
  change,
  parseReport,
  presetRange,
  winRate,
  type ReportsApi,
} from "@/features/reports/service";
import { ReportsAdmin, SalesChart } from "@/features/reports/ReportsAdmin";

// TEST ONLY report data; nothing here talks to Supabase.

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWith(node: ReactNode, client: SupabaseClient | null = null) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const auth: AuthContextValue = {
    client,
    session: null,
    user: null,
    loading: false,
    sessionError: "",
  };
  return render(
    <QueryClientProvider client={queryClient}>
      <StoreProvider>
        <AuthContext.Provider value={auth}>{node}</AuthContext.Provider>
      </StoreProvider>
    </QueryClientProvider>,
  );
}

const raw = {
  period: {
    from: "2020-03-01",
    to: "2020-03-07",
    days: 7,
    previous_from: "2020-02-23",
    previous_to: "2020-02-29",
  },
  sales: {
    orders: 3,
    orders_prev: 1,
    value: "50.000",
    value_prev: "5.000",
    collected: "10.000",
    collected_prev: "5.000",
    average: "16.667",
    average_prev: "5.000",
    items: 4,
    delivered: 1,
    cancelled: 1,
    cancel_reasons: { customer_request: 1 },
    failed_deliveries: 0,
    open_now: { placed: 2, shipped: 0 },
    bucket: "day",
    series: [
      { day: "2020-03-01", orders: 0, value: 0, collected: 0 },
      { day: "2020-03-02", orders: 1, value: "10.000", collected: 0 },
      { day: "2020-03-04", orders: 1, value: "20.000", collected: 0 },
    ],
    cities: [{ city: "Benghazi", orders: 2, value: "30.000" }],
  },
  products: {
    top_quantity: [
      {
        product_id: "p2",
        name_en: "TEST ONLY two",
        name_ar: "اختبار اثنان",
        skus: "TEST-2",
        quantity: 2,
        value: "40.000",
      },
    ],
    top_value: [],
    products_sold: 2,
    active_products: 3,
    not_sold_count: 1,
    not_sold: [
      { name_en: "TEST ONLY unsold", name_ar: "غير مباع", slug: "test-unsold" },
    ],
    out_of_stock: 1,
    low_stock: 1,
    stock_alerts: [
      {
        sku: "TEST-3",
        name_en: "TEST ONLY three",
        name_ar: "ثلاثة",
        available: 0,
        threshold: null,
        status: "out_of_stock",
      },
    ],
  },
  customers: {
    buyers: 2,
    new_buyers: 1,
    returning_buyers: 1,
    new_contacts: { account: 2, quote: 1 },
    top_customers: [
      {
        name: "TEST Buyer",
        company: "TEST Co",
        email: "test@example.test",
        orders: 2,
        value: "30.000",
      },
    ],
    quotes: {
      received: 4,
      open: 1,
      won: 2,
      lost: 1,
      no_response: 0,
      spam: 0,
      avg_hours_to_review: "2.0",
      waiting_now: 1,
    },
    survey: { answers: 1, average: "5.00" },
    reviews: { received: 0, average: null, waiting_now: 0 },
  },
  searches: {
    total: 3,
    unique_terms: 2,
    no_results: 1,
    top: [{ query: "drill bits", searches: 2, last_results: 2 }],
    top_no_results: [
      { query: "unobtainium", searches: 1, last_searched: "2020-03-04" },
    ],
  },
};

describe("report helpers", () => {
  it("parses numbers that arrive as strings and tolerates missing parts", () => {
    const report = parseReport(raw);
    expect(report.sales.value).toBe(50);
    expect(report.sales.average).toBeCloseTo(16.667);
    expect(report.sales.series[1]).toEqual({
      day: "2020-03-02",
      orders: 1,
      value: 10,
      collected: 0,
    });
    expect(report.customers.reviews.average).toBeNull();
    const empty = parseReport(null);
    expect(empty.sales.series).toEqual([]);
    expect(empty.sales.average).toBeNull();
    expect(empty.searches.top).toEqual([]);
  });

  it("computes changes and win rates", () => {
    expect(change(50, 5)).toBe(900);
    expect(change(5, 10)).toBe(-50);
    expect(change(3, 0)).toBeNull();
    expect(change(3, null)).toBeNull();
    expect(winRate({ won: 2, lost: 1 })).toBe(67);
    expect(winRate({ won: 0, lost: 0 })).toBeNull();
  });

  it("turns presets into inclusive date ranges", () => {
    const today = new Date(2026, 11, 18);
    expect(presetRange("7d", today)).toEqual({
      from: "2026-12-12",
      to: "2026-12-18",
    });
    expect(presetRange("30d", today).from).toBe("2026-11-19");
    expect(presetRange("year", today)).toEqual({
      from: "2026-01-01",
      to: "2026-12-18",
    });
    expect(presetRange("last_year", today)).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
  });
});

describe("ReportsAdmin", () => {
  it("shows the four sections and reloads for another period", async () => {
    const api: ReportsApi = { get: vi.fn(async () => parseReport(raw)) };
    renderWith(<ReportsAdmin api={api} today={new Date(2026, 11, 18)} />);
    expect(await screen.findByText("Sales")).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("2026-11-19", "2026-12-18");
    expect(screen.getByText("▲ +200% vs previous period")).toBeTruthy();
    expect(screen.getByText("Cancelled: 1 (customer request: 1)")).toBeTruthy();
    expect(
      screen.getByText("To do now: 2 to ship, 0 out for delivery"),
    ).toBeTruthy();
    expect(screen.getByText("Products & stock")).toBeTruthy();
    expect(screen.getByText("⛔ Out of stock")).toBeTruthy();
    expect(screen.getByText("Win rate: 67%")).toBeTruthy();
    expect(screen.getByText("unobtainium")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith("2026-12-12", "2026-12-18"),
    );
  });

  it("reports a failure with a retry", async () => {
    const api: ReportsApi = {
      get: vi
        .fn<ReportsApi["get"]>()
        .mockRejectedValueOnce(new Error("not_authorized"))
        .mockResolvedValue(parseReport(raw)),
    };
    renderWith(<ReportsAdmin api={api} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Sales")).toBeTruthy();
  });
});

describe("SalesChart", () => {
  it("draws one bar per non-empty point and shows the numbers on hover", () => {
    const { container } = renderWith(
      <SalesChart series={parseReport(raw).sales.series} bucket="day" />,
    );
    expect(container.querySelectorAll("path")).toHaveLength(2);
    const targets = container.querySelectorAll("rect");
    fireEvent.mouseEnter(targets[1]!);
    expect(screen.getByText(/10\.000 LYD · 1 orders/)).toBeTruthy();
    expect(screen.getByText("Show as table")).toBeTruthy();
  });

  it("says when there were no sales", () => {
    renderWith(
      <SalesChart
        series={[{ day: "2020-03-01", orders: 0, value: 0, collected: 0 }]}
        bucket="month"
      />,
    );
    expect(screen.getByText("No sales in this period.")).toBeTruthy();
    expect(screen.getByText("Order value per month (LYD)")).toBeTruthy();
  });
});

describe("search logging", () => {
  it("logs a storefront search once, with the number of results", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const client = { rpc } as unknown as SupabaseClient;
    const { rerender } = renderWith(
      <CatalogPage query={{ q: "gloves" }} />,
      client,
    );
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    const [fn, args] = rpc.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(fn).toBe("log_search");
    expect(args).toMatchObject({ p_query: "gloves", p_locale: "en" });
    expect(typeof args["p_results"]).toBe("number");
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <StoreProvider>
          <AuthContext.Provider
            value={{
              client,
              session: null,
              user: null,
              loading: false,
              sessionError: "",
            }}
          >
            <CatalogPage query={{ q: "gloves" }} />
          </AuthContext.Provider>
        </StoreProvider>
      </QueryClientProvider>,
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not log browsing without a search", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    renderWith(<CatalogPage query={{}} />, {
      rpc,
    } as unknown as SupabaseClient);
    await new Promise((r) => setTimeout(r, 50));
    expect(rpc).not.toHaveBeenCalled();
  });
});

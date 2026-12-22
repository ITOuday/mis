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
import { StoreShell } from "@/features/store/ui";
import {
  LaunchRestrictedContext,
  isOpenBeforeLaunch,
} from "@/features/launch/gate";
import { LaunchGate } from "@/features/launch/LaunchGate";
import {
  PrelaunchPage,
  type SignupSubmitter,
} from "@/features/prelaunch/PrelaunchPage";
import { PrelaunchAdmin } from "@/features/prelaunch/PrelaunchAdmin";
import {
  signupsToCsv,
  summarize,
  type PrelaunchAdminApi,
  type SignupRow,
} from "@/features/prelaunch/service";

// TEST ONLY sign-ups; nothing here talks to Supabase.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function renderWith(
  node: ReactNode,
  options: { user?: User | null; loading?: boolean } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const auth: AuthContextValue = {
    client: null,
    session: null,
    user: options.user ?? null,
    loading: options.loading ?? false,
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

const user = { id: "u1", email: "test-staff@example.test" } as User;

const row = (overrides: Partial<SignupRow> = {}): SignupRow => ({
  id: "s1",
  customer_type: "business",
  contact_name: "TEST Buyer",
  email: "test-buyer@example.test",
  phone: "+218 91 000 0001",
  company: "TEST ONLY Co",
  city: "Tripoli",
  sector: "construction",
  categories: ["safety-ppe", "tooling"],
  needs: "Gloves and helmets",
  purchase_frequency: "monthly",
  order_size: "5k_20k",
  current_channel: "local_shops",
  contact_method: "whatsapp",
  wish: "=fast delivery",
  locale: "ar",
  status: "new",
  staff_note: null,
  email_status: "sent",
  submitted_at: "2026-12-20T10:00:00Z",
  ...overrides,
});

// ---------------------------------------------------------------- launch gate

describe("launch gate", () => {
  it("opens only the pre-launch, legal, email-link and staff pages", () => {
    for (const p of [
      "/join",
      "/privacy",
      "/terms",
      "/unsubscribe",
      "/survey",
      "/account",
      "/admin",
      "/join/",
    ])
      expect(isOpenBeforeLaunch(p)).toBe(true);
    for (const p of ["/", "/shop", "/product/abc", "/cart", "/quote", "/joinx"])
      expect(isOpenBeforeLaunch(p)).toBe(false);
  });

  it("sends visitors from closed pages to /join and shows nothing", async () => {
    const redirect = vi.fn();
    renderWith(
      <LaunchGate pathname="/shop" launched={false} redirect={redirect}>
        <p>Shop content</p>
      </LaunchGate>,
    );
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("/join"));
    expect(screen.queryByText("Shop content")).toBeNull();
  });

  it("waits for the session before deciding", () => {
    const redirect = vi.fn();
    renderWith(
      <LaunchGate pathname="/" launched={false} redirect={redirect}>
        <p>Home</p>
      </LaunchGate>,
      { loading: true },
    );
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.queryByText("Home")).toBeNull();
  });

  it("shows open pages to everyone", () => {
    renderWith(
      <LaunchGate pathname="/privacy" launched={false} redirect={vi.fn()}>
        <p>Privacy text</p>
      </LaunchGate>,
    );
    expect(screen.getByText("Privacy text")).toBeTruthy();
  });

  it("lets signed-in staff see the whole shop", async () => {
    const redirect = vi.fn();
    renderWith(
      <LaunchGate
        pathname="/shop"
        launched={false}
        redirect={redirect}
        staffRoleOf={async () => "catalog_manager"}
      >
        <p>Shop content</p>
      </LaunchGate>,
      { user },
    );
    expect(await screen.findByText("Shop content")).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends signed-in customers (not staff) to /join", async () => {
    const redirect = vi.fn();
    renderWith(
      <LaunchGate
        pathname="/cart"
        launched={false}
        redirect={redirect}
        staffRoleOf={async () => null}
      >
        <p>Cart</p>
      </LaunchGate>,
      { user },
    );
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("/join"));
    expect(screen.queryByText("Cart")).toBeNull();
  });

  it("does nothing once the shop is launched", () => {
    const redirect = vi.fn();
    renderWith(
      <LaunchGate pathname="/shop" launched redirect={redirect}>
        <p>Shop content</p>
      </LaunchGate>,
    );
    expect(screen.getByText("Shop content")).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("shows a reduced header and footer to the public before launch", () => {
    renderWith(
      <LaunchRestrictedContext.Provider value={true}>
        <StoreShell title="Privacy">
          <p>Body</p>
        </StoreShell>
      </LaunchRestrictedContext.Provider>,
    );
    expect(
      screen.getAllByRole("link", { name: "Join the early list" }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /cart/i })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Shop all products" }),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------- sign-up page

function fill(label: RegExp | string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillRequired() {
  fireEvent.click(screen.getByLabelText("A business or organization"));
  fill(/your name/i, "TEST Buyer");
  fill(/^email$/i, "test-buyer@example.test");
  fill(/city/i, "Tripoli");
  fireEvent.click(screen.getByLabelText("Safety & PPE"));
  fireEvent.click(screen.getByLabelText("Tooling"));
  fill(/what do you need most/i, "Gloves and helmets for 40 workers");
  fireEvent.click(screen.getByLabelText(/may contact me/i));
}

const submitButton = () =>
  screen.getByRole("button", { name: "Join the list" });

describe("pre-launch page", () => {
  it("sends the answers with consent, then thanks the visitor", async () => {
    const submit = vi.fn<SignupSubmitter>(async () => ({
      ok: true,
      id: "s1",
      created: true,
      emailQueued: true,
    }));
    const onCreated = vi.fn();
    renderWith(<PrelaunchPage submit={submit} onCreated={onCreated} />);
    fillRequired();
    fireEvent.change(screen.getByLabelText("Sector (if any)"), {
      target: { value: "construction" },
    });
    fireEvent.click(submitButton());
    expect(
      await screen.findByText("Thank you — you're on the list"),
    ).toBeTruthy();
    const [input, key] = submit.mock.calls[0]!;
    expect(input).toMatchObject({
      name: "TEST Buyer",
      email: "test-buyer@example.test",
      city: "Tripoli",
      customer_type: "business",
      sector: "construction",
      categories: ["safety-ppe", "tooling"],
      consent: true,
      locale: "en",
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(onCreated).toHaveBeenCalledWith("s1");
    expect(screen.getByText(/sent a short confirmation/)).toBeTruthy();
  });

  it("asks who they are buying for (businesses and individuals)", async () => {
    const submit = vi.fn<SignupSubmitter>(async () => ({
      ok: true as const,
      id: "s1",
      created: true,
      emailQueued: false,
    }));
    renderWith(<PrelaunchPage submit={submit} />);
    expect(
      screen.getByText(
        "Industrial & workplace supplies in Libya, for businesses and individuals",
      ),
    ).toBeTruthy();
    fillRequired();
    fireEvent.click(screen.getByLabelText("Myself (personal use)"));
    fireEvent.click(submitButton());
    await screen.findByText("Thank you — you're on the list");
    expect(submit.mock.calls[0]![0]).toMatchObject({
      customer_type: "personal",
      company: "",
    });
  });

  it("never pre-ticks the consent box", () => {
    renderWith(<PrelaunchPage submit={vi.fn()} />);
    expect(
      (screen.getByLabelText(/may contact me/i) as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("needs an email or a phone number", async () => {
    const submit = vi.fn<SignupSubmitter>();
    renderWith(<PrelaunchPage submit={submit} />);
    fillRequired();
    fill(/^email$/i, "");
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /email address or a phone number/,
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it("needs at least one product category", async () => {
    const submit = vi.fn<SignupSubmitter>();
    renderWith(<PrelaunchPage submit={submit} />);
    fillRequired();
    fireEvent.click(screen.getByLabelText("Safety & PPE"));
    fireEvent.click(screen.getByLabelText("Tooling"));
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /at least one product category/,
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it("asks for a phone number when WhatsApp is chosen", async () => {
    const submit = vi.fn<SignupSubmitter>();
    renderWith(<PrelaunchPage submit={submit} />);
    fillRequired();
    fireEvent.change(screen.getByLabelText("Best way to reach you"), {
      target: { value: "whatsapp" },
    });
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /add your phone number/,
    );
    expect(submit).not.toHaveBeenCalled();
  });

  it("drops bot submissions caught by the spam trap", async () => {
    const submit = vi.fn<SignupSubmitter>();
    const { container } = renderWith(<PrelaunchPage submit={submit} />);
    fillRequired();
    fireEvent.change(container.querySelector('input[name="website"]')!, {
      target: { value: "http://spam.example" },
    });
    fireEvent.click(submitButton());
    expect(
      await screen.findByText("Thank you — you're on the list"),
    ).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("names the field the server rejected", async () => {
    const submit = vi.fn<SignupSubmitter>(async () => ({
      ok: false,
      error: "invalid_request",
      field: "city",
    }));
    renderWith(<PrelaunchPage submit={submit} />);
    fillRequired();
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Please check your city.",
    );
  });

  it("does not send a second email for someone already on the list", async () => {
    const submit = vi.fn<SignupSubmitter>(async () => ({
      ok: true,
      id: null,
      created: false,
      emailQueued: false,
    }));
    const onCreated = vi.fn();
    renderWith(<PrelaunchPage submit={submit} onCreated={onCreated} />);
    fillRequired();
    fireEvent.click(submitButton());
    expect(
      await screen.findByText("Thank you — you're on the list"),
    ).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.queryByText(/sent a short confirmation/)).toBeNull();
  });
});

// ---------------------------------------------------------------- admin

describe("pre-launch admin", () => {
  it("summarizes answers without spam", () => {
    const s = summarize(
      [
        row(),
        row({
          id: "s2",
          city: " tripoli ",
          categories: ["tooling"],
          email: null,
          customer_type: "personal",
        }),
        row({ id: "s3", status: "spam", categories: ["tooling"] }),
        row({
          id: "s4",
          submitted_at: "2026-11-01T10:00:00Z",
          city: "Benghazi",
        }),
      ],
      new Date("2026-12-22T10:00:00Z"),
    );
    expect(s.total).toBe(3);
    expect(s.last7days).toBe(2);
    expect(s.withEmail).toBe(2);
    expect(s.byCategory).toEqual([
      { key: "tooling", count: 3 },
      { key: "safety-ppe", count: 2 },
    ]);
    expect(s.byCustomerType).toEqual([
      { key: "business", count: 2 },
      { key: "personal", count: 1 },
    ]);
    expect(s.byCity).toEqual([
      { key: "Tripoli", count: 2 },
      { key: "Benghazi", count: 1 },
    ]);
  });

  it("exports a CSV with a BOM and neutralized formulas", () => {
    const csv = signupsToCsv([row()]);
    expect(csv.startsWith("\uFEFFsigned_up,buying_for,name,email")).toBe(true);
    expect(csv).toContain("safety-ppe; tooling");
    expect(csv).toContain("'=fast delivery");
  });

  function api(rows: SignupRow[]): PrelaunchAdminApi {
    return {
      list: vi.fn(async () => rows),
      update: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    };
  }

  it("lists, filters and opens a sign-up; saves status and note", async () => {
    const a = api([
      row(),
      row({
        id: "s2",
        contact_name: "TEST Second",
        categories: ["fluid-transmission"],
        sector: "oil_gas",
      }),
    ]);
    renderWith(<PrelaunchAdmin api={a} />);
    expect(await screen.findByText("2 sign-ups")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "fluid-transmission" },
    });
    expect(screen.getByText("1 sign-ups")).toBeTruthy();
    fireEvent.click(screen.getByText("TEST Second"));
    expect(await screen.findByText("What they need most")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Status"), {
      target: { value: "contacted" },
    });
    fireEvent.change(screen.getByLabelText("Staff note"), {
      target: { value: "Called" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(a.update).toHaveBeenCalledWith("s2", "contacted", "Called"),
    );
  });

  it("deletes only after confirmation", async () => {
    const a = api([row()]);
    renderWith(<PrelaunchAdmin api={a} />);
    fireEvent.click(await screen.findByText("TEST Buyer"));
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    expect(a.remove).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Yes, delete this sign-up" }),
    );
    await waitFor(() => expect(a.remove).toHaveBeenCalledWith("s1"));
  });
});

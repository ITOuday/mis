import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "@/features/auth/context";
import { parseCart, StoreProvider } from "@/features/store/state";
import type { Product } from "@/features/store/catalog";
import { mapProductRow } from "@/features/store/supabaseCatalog";
import {
  OrderError,
  toOrderError,
  type PlacedOrder,
  type SurveyApi,
} from "@/features/orders/service";
import { SurveyPage } from "@/features/survey/SurveyPage";
import { CartPage } from "@/features/store/CartPage";
import { CheckoutPage, type CheckoutApi } from "@/features/store/CheckoutPage";
import { AdminPage, type AdminApi } from "@/features/admin/AdminPage";

const VARIANT = "f0000000-0000-4000-8000-000000000001";
const ORDER_ID = "0a000000-0000-4000-8000-00000000000a";

// A live-catalog product (as mapped from Supabase) for the cart.
const liveProduct: Product = {
  id: "test-only-do-not-purchase",
  variantId: VARIANT,
  source: "live",
  sku: "TEST-ONLY-0001",
  name: { en: "TEST ONLY — DO NOT PURCHASE", ar: "اختبار فقط — لا تشترِ" },
  category: 7,
  subcategory: 0,
  price: 1,
  availability: "low_stock",
  stockCount: null,
  minQuantity: 1,
  maxQuantity: 999,
  brand: "",
  brandSlug: null,
  brandParentSlug: null,
  specs: [],
  images: [],
  references: [{ sku: "TEST-ONLY-0001", price: 1, availability: "low_stock" }],
};
vi.mock("@/features/store/catalog", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/store/catalog")>();
  return {
    ...actual,
    catalogSource: "live",
    catalogService: {
      list: async () => [liveProduct],
      get: async (id: string) => (id === liveProduct.id ? liveProduct : null),
    },
  };
});

let root: Root | undefined;
let container: HTMLDivElement;
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  localStorage.clear();
  sessionStorage.clear();
});

const verifiedUser = {
  id: "a0000000-0000-4000-8000-00000000000a",
  email: "delivered@resend.dev",
  email_confirmed_at: "2026-12-15T00:00:00Z",
  user_metadata: { full_name: "Test Buyer", company: "" },
} as unknown as User;

function authValue(user: User | null): AuthContextValue {
  // A non-null client marks Supabase as configured; tests inject the API, so it is never called.
  return {
    client: {} as AuthContextValue["client"],
    session: null,
    user,
    loading: false,
    sessionError: "",
  };
}

async function render(node: ReactNode, user: User | null) {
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
          <AuthContext.Provider value={authValue(user)}>
            {node}
          </AuthContext.Provider>
        </StoreProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}
const buttonNamed = (label: string) =>
  [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(label),
  );
async function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
  await settle();
}
async function type(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function fillAndReview() {
  const form = container.querySelector<HTMLFormElement>("form:has(textarea)")!;
  const inputs = [...form.querySelectorAll("input")];
  await type(inputs[2]!, "0910000000");
  await type(form.querySelector("textarea")!, "Test street 1, Tripoli");
  expect(form.checkValidity()).toBe(true);
  await act(async () => {
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await click(container.querySelector('input[type="checkbox"]'));
}

const placed: PlacedOrder = {
  order_id: ORDER_ID,
  order_number: "MIS-000001",
  status: "placed",
  total_lyd: 2,
  created: true,
};

describe("live checkout", () => {
  it("requires sign-in and links back to checkout", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 2 }]),
    );
    const api: CheckoutApi = {
      placeOrder: vi.fn(),
      requestConfirmationEmail: vi.fn(),
    };
    await render(<CheckoutPage api={api} />, null);
    expect(container.textContent).toContain("Sign in to place your order");
    expect(
      container.querySelector(
        'a[href="/account?mode=signin&redirect=/checkout"]',
      ),
    ).toBeTruthy();
    expect(container.querySelector("form:has(textarea)")).toBeNull();
    expect(api.placeOrder).not.toHaveBeenCalled();
  });

  it("asks unverified accounts to verify their email", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    const user = {
      ...verifiedUser,
      email_confirmed_at: undefined,
    } as unknown as User;
    await render(
      <CheckoutPage
        api={{ placeOrder: vi.fn(), requestConfirmationEmail: vi.fn() }}
      />,
      user,
    );
    expect(container.textContent).toContain("verify your email");
  });

  it("places the order, clears the cart and reports the confirmation email", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 2 }]),
    );
    const api: CheckoutApi = {
      placeOrder: vi.fn(async () => placed),
      requestConfirmationEmail: vi.fn(async () => "sent" as const),
    };
    await render(<CheckoutPage api={api} />, verifiedUser);
    expect(container.textContent).toContain("Pay on delivery");
    expect(
      container.querySelector<HTMLInputElement>('input[name="payment_method"]')
        ?.checked,
    ).toBe(true);
    await fillAndReview();
    await click(buttonNamed("Place order"));

    expect(api.placeOrder).toHaveBeenCalledTimes(1);
    const input = vi.mocked(api.placeOrder).mock.calls[0]![0];
    // Only variant IDs and quantities are sent; prices come from the server.
    expect(input.items).toEqual([{ variantId: VARIANT, quantity: 2 }]);
    expect(input.contact).toMatchObject({
      name: "Test Buyer",
      email: "delivered@resend.dev",
      phone: "0910000000",
      locale: "en",
      payment_method: "cash_on_delivery",
    });
    expect(
      container.querySelector('[data-testid="amount-due"]')?.textContent,
    ).toContain("2 LYD");
    expect(container.textContent).not.toContain("Prices were updated");
    expect(input.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(
      container.querySelector('[data-testid="order-number"]')?.textContent,
    ).toBe("MIS-000001");
    expect(api.requestConfirmationEmail).toHaveBeenCalledWith(ORDER_ID);
    expect(container.textContent).toContain(
      "A confirmation email was sent to delivered@resend.dev",
    );
    expect(parseCart(localStorage.getItem("mis-cart"))).toHaveLength(0);
    expect(sessionStorage.getItem("mis-checkout-attempt")).toBeNull();
  });

  it("retries a failed submission with the same idempotency key", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    const placeOrder = vi
      .fn<CheckoutApi["placeOrder"]>()
      .mockRejectedValueOnce(new OrderError("network"))
      .mockResolvedValueOnce({ ...placed, created: false });
    const api: CheckoutApi = {
      placeOrder,
      requestConfirmationEmail: vi.fn(async () => "already_sent" as const),
    };
    await render(<CheckoutPage api={api} />, verifiedUser);
    await fillAndReview();
    await click(buttonNamed("Place order"));
    expect(container.textContent).toContain("retrying is safe");
    expect(parseCart(localStorage.getItem("mis-cart"))).toHaveLength(1);
    await click(buttonNamed("Retry placing order"));
    expect(placeOrder).toHaveBeenCalledTimes(2);
    expect(placeOrder.mock.calls[0]![0].idempotencyKey).toBe(
      placeOrder.mock.calls[1]![0].idempotencyKey,
    );
    expect(container.textContent).toContain("MIS-000001");
  });

  it("explains stock failures and keeps the cart", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 5 }]),
    );
    const api: CheckoutApi = {
      placeOrder: vi.fn(async () => {
        throw new OrderError("insufficient_stock", "TEST-ONLY-0001");
      }),
      requestConfirmationEmail: vi.fn(),
    };
    await render(<CheckoutPage api={api} />, verifiedUser);
    await fillAndReview();
    await click(buttonNamed("Place order"));
    expect(container.textContent).toContain(
      "Not enough stock for TEST-ONLY-0001",
    );
    expect(
      container.querySelector('[role="alert"] a[href="/cart"]'),
    ).toBeTruthy();
    expect(parseCart(localStorage.getItem("mis-cart"))).toHaveLength(1);
    expect(api.requestConfirmationEmail).not.toHaveBeenCalled();
  });

  it("shows an email failure and lets the customer retry it", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    const requestConfirmationEmail = vi
      .fn<CheckoutApi["requestConfirmationEmail"]>()
      .mockResolvedValueOnce("failed")
      .mockResolvedValueOnce("sent");
    await render(
      <CheckoutPage
        api={{
          placeOrder: vi.fn(async () => placed),
          requestConfirmationEmail,
        }}
      />,
      verifiedUser,
    );
    await fillAndReview();
    await click(buttonNamed("Place order"));
    expect(container.textContent).toContain(
      "couldn't send the confirmation email",
    );
    await click(buttonNamed("Retry confirmation email"));
    expect(requestConfirmationEmail).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("A confirmation email was sent");
  });

  it("says so when email is not configured, without failing the order", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    await render(
      <CheckoutPage
        api={{
          placeOrder: vi.fn(async () => placed),
          requestConfirmationEmail: vi.fn(
            async () => "not_configured" as const,
          ),
        }}
      />,
      verifiedUser,
    );
    await fillAndReview();
    await click(buttonNamed("Place order"));
    expect(container.textContent).toContain("Order received");
    expect(container.textContent).toContain(
      "Email confirmations are not enabled yet",
    );
  });
});

describe("checkout safeguards", () => {
  it("tells the customer when the server confirmed a different amount", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 2 }]),
    );
    await render(
      <CheckoutPage
        api={{
          placeOrder: vi.fn(async () => ({ ...placed, total_lyd: 2.5 })),
          requestConfirmationEmail: vi.fn(async () => "sent" as const),
        }}
      />,
      verifiedUser,
    );
    await fillAndReview();
    expect(container.textContent).toContain("Amount to pay on delivery");
    await click(buttonNamed("Place order"));
    expect(
      container.querySelector('[data-testid="amount-due"]')?.textContent,
    ).toContain("2.5 LYD");
    expect(container.textContent).toContain("Prices were updated");
  });

  it("blocks placing an order when the cart changed in another tab after review", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    const api: CheckoutApi = {
      placeOrder: vi.fn(async () => placed),
      requestConfirmationEmail: vi.fn(),
    };
    await render(<CheckoutPage api={api} />, verifiedUser);
    await fillAndReview();
    const changed = JSON.stringify([
      { productId: liveProduct.id, quantity: 3 },
    ]);
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: "mis-cart", newValue: changed }),
      );
    });
    await settle();
    expect(container.textContent).toContain("Your cart changed");
    expect(buttonNamed("Place order")!.disabled).toBe(true);
    expect(api.placeOrder).not.toHaveBeenCalled();
    await click(buttonNamed("Review again"));
    expect(container.querySelector("form:has(textarea)")).toBeTruthy();
  });

  it("explains that order emails go to the account email", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 1 }]),
    );
    await render(
      <CheckoutPage
        api={{ placeOrder: vi.fn(), requestConfirmationEmail: vi.fn() }}
      />,
      verifiedUser,
    );
    expect(container.textContent).toContain(
      "sent to your account email: delivered@resend.dev",
    );
  });
});

describe("cart quantity", () => {
  it("can be cleared while typing and snaps to the minimum when left empty", async () => {
    localStorage.setItem(
      "mis-cart",
      JSON.stringify([{ productId: liveProduct.id, quantity: 12 }]),
    );
    await render(<CartPage />, null);
    const box = container.querySelector<HTMLInputElement>(
      'input[type="number"]',
    )!;
    await type(box, "");
    expect(box.value).toBe("");
    await type(box, "5");
    await settle();
    expect(parseCart(localStorage.getItem("mis-cart"))[0]?.quantity).toBe(5);
    await type(box, "");
    await act(async () => {
      box.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    await settle();
    expect(box.value).toBe("1");
    expect(parseCart(localStorage.getItem("mis-cart"))[0]?.quantity).toBe(1);
  });
});

// ------------------------------------------------------------------ admin

const detail = {
  id: ORDER_ID,
  order_number: "MIS-000001",
  status: "placed" as "placed" | "shipped" | "delivered" | "cancelled",
  placed_at: "2026-12-15T10:00:00Z",
  total_lyd: 2,
  subtotal_lyd: 2,
  payment_method: "cash_on_delivery" as const,
  payment_status: "pending" as "pending" | "paid",
  paid_at: null as string | null,
  amount_collected_lyd: null as number | null,
  delivered_at: null as string | null,
  delivery_attempts: 0,
  last_delivery_attempt_at: null as string | null,
  cancelled_at: null as string | null,
  cancel_reason: null as
    "customer_request" | "delivery_failed" | "out_of_stock" | "other" | null,
  restocked: null as boolean | null,
  events: [] as {
    kind: "delivery_failed" | "cancelled";
    note: string | null;
    created_at: string;
  }[],
  item_count: 2,
  customer_id: verifiedUser.id,
  contact_name: "Test Buyer",
  contact_email: "delivered@resend.dev",
  contact_phone: "0910000000",
  company: null,
  delivery_city: "Tripoli",
  delivery_address: "Test street 1, Tripoli",
  notes: null,
  locale: "en" as const,
  shipped_at: null,
  shipping_carrier: null,
  tracking_number: null,
  tracking_url: null,
  items: [
    {
      line_no: 1,
      sku: "TEST-ONLY-0001",
      product_name_en: "TEST ONLY — DO NOT PURCHASE",
      product_name_ar: "اختبار فقط — لا تشترِ",
      unit_price_lyd: 1,
      quantity: 2,
      line_total_lyd: 2,
    },
  ],
  emails: [
    {
      kind: "confirmation" as
        | "confirmation"
        | "shipped"
        | "delivered"
        | "survey"
        | "delivery_failed"
        | "cancelled",
      status: "sent",
      recipient: "delivered@resend.dev",
      attempts: 1,
      last_error: null as string | null,
      sent_at: "2026-12-15T10:00:05Z" as string | null,
      send_after: "2026-12-15T10:00:00Z",
    },
  ],
};

function adminApi(overrides: Partial<AdminApi> = {}): AdminApi {
  return {
    staffRole: vi.fn(async () => "admin" as const),
    listOrders: vi.fn(async () => [detail]),
    getOrder: vi.fn(async () => detail),
    ship: vi.fn(async () => ({
      status: "shipped",
      changed: true,
      email: "sent" as const,
    })),
    deliver: vi.fn(async () => ({
      status: "delivered",
      changed: true,
      email: "sent" as const,
    })),
    cancel: vi.fn(async () => ({
      status: "cancelled",
      changed: true,
      email: "sent" as const,
    })),
    failDelivery: vi.fn(async () => ({
      status: "delivery_failed",
      changed: true,
      email: "sent" as const,
    })),
    ...overrides,
  };
}

describe("admin area", () => {
  it("asks signed-out visitors to sign in and loads no orders", async () => {
    const api = adminApi();
    await render(<AdminPage api={api} />, null);
    expect(container.textContent).toContain("Staff sign-in required");
    expect(api.listOrders).not.toHaveBeenCalled();
  });

  it("denies non-admins and loads no orders", async () => {
    const api = adminApi({ staffRole: vi.fn(async () => null) });
    await render(<AdminPage api={api} />, verifiedUser);
    expect(container.textContent).toContain("Access denied");
    expect(api.listOrders).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("MIS-000001");
  });

  it("lists orders and shows the customer details needed to fulfil one", async () => {
    await render(<AdminPage api={adminApi()} />, verifiedUser);
    expect(container.textContent).toContain("MIS-000001");
    await click(buttonNamed("MIS-000001"));
    expect(container.textContent).toContain("0910000000");
    expect(container.textContent).toContain("Test street 1, Tripoli");
    expect(container.textContent).toContain("TEST-ONLY-0001");
  });

  it("requires confirming the dispatch before marking shipped", async () => {
    const api = adminApi();
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    await type(
      container.querySelectorAll<HTMLInputElement>("section input")[1]!,
      "TRK-1",
    );
    await click(buttonNamed("Mark as shipped & notify customer"));
    const confirm = buttonNamed("Confirm and notify")!;
    expect(confirm.disabled).toBe(true);
    expect(api.ship).not.toHaveBeenCalled();
    await click(
      container.querySelector('[role="dialog"] input[type="checkbox"]'),
    );
    expect(buttonNamed("Confirm and notify")!.disabled).toBe(false);
    await click(buttonNamed("Confirm and notify"));
    expect(api.ship).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      carrier: "",
      trackingNumber: "TRK-1",
      trackingUrl: "",
    });
    expect(container.textContent).toContain("The customer was notified");
  });

  it("shows a failed notification clearly and retries it safely", async () => {
    const shipped = {
      ...detail,
      status: "shipped" as const,
      shipped_at: "2026-12-16T09:00:00Z",
      tracking_number: "TRK-1",
      emails: [
        ...detail.emails,
        {
          kind: "shipped" as const,
          status: "failed",
          recipient: "delivered@resend.dev",
          attempts: 1,
          last_error: "resend 500: down",
          sent_at: null,
          send_after: "2026-12-16T09:00:00Z",
        },
      ],
    };
    const ship = vi
      .fn<AdminApi["ship"]>()
      .mockResolvedValueOnce({
        status: "shipped",
        changed: true,
        email: "failed",
      })
      .mockResolvedValueOnce({
        status: "shipped",
        changed: false,
        email: "sent",
      });
    const getOrder = vi
      .fn<AdminApi["getOrder"]>()
      .mockResolvedValueOnce(detail)
      .mockResolvedValue(shipped);
    await render(
      <AdminPage api={adminApi({ ship, getOrder })} />,
      verifiedUser,
    );
    await click(buttonNamed("MIS-000001"));
    await click(buttonNamed("Mark as shipped & notify customer"));
    await click(
      container.querySelector('[role="dialog"] input[type="checkbox"]'),
    );
    await click(buttonNamed("Confirm and notify"));
    expect(container.textContent).toContain("customer notification FAILED");
    expect(container.textContent).toContain("resend 500: down");
    await click(buttonNamed("Retry customer notification"));
    expect(ship).toHaveBeenCalledTimes(2);
    expect(ship.mock.calls[1]![0]).toMatchObject({
      orderId: ORDER_ID,
      trackingNumber: "TRK-1",
    });
    expect(container.textContent).toContain("The customer was notified");
  });
});

describe("admin delivery and payment", () => {
  const shippedOrder = {
    ...detail,
    status: "shipped" as const,
    shipped_at: "2026-12-16T09:00:00Z",
    emails: [
      ...detail.emails,
      {
        kind: "shipped" as const,
        status: "sent",
        recipient: "delivered@resend.dev",
        attempts: 1,
        last_error: null,
        sent_at: "2026-12-16T09:00:05Z",
        send_after: "2026-12-16T09:00:00Z",
      },
    ],
  };
  const deliveredOrder = {
    ...shippedOrder,
    status: "delivered" as const,
    payment_status: "paid" as const,
    paid_at: "2026-12-17T12:00:00Z",
    amount_collected_lyd: 2,
    delivered_at: "2026-12-17T12:00:00Z",
    emails: [
      ...shippedOrder.emails,
      {
        kind: "delivered" as const,
        status: "sent",
        recipient: "delivered@resend.dev",
        attempts: 1,
        last_error: null,
        sent_at: "2026-12-17T12:00:05Z",
        send_after: "2026-12-17T12:00:00Z",
      },
      {
        kind: "survey" as const,
        status: "pending",
        recipient: "delivered@resend.dev",
        attempts: 0,
        last_error: null,
        sent_at: null,
        send_after: "2999-01-01T00:00:00Z",
      },
    ],
  };

  it("offers no delivery action before the order is shipped", async () => {
    await render(<AdminPage api={adminApi()} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    expect(buttonNamed("Mark as delivered")).toBeUndefined();
    expect(container.textContent).toContain("Order confirmation");
  });

  it("requires both confirmations, then records delivery and payment", async () => {
    const getOrder = vi
      .fn<AdminApi["getOrder"]>()
      .mockResolvedValueOnce(shippedOrder)
      .mockResolvedValue(deliveredOrder);
    const api = adminApi({ getOrder });
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    expect(buttonNamed("Mark as shipped & notify customer")).toBeUndefined();
    await click(buttonNamed("Mark as delivered & payment collected"));
    const boxes = container.querySelectorAll<HTMLInputElement>(
      '[role="dialog"] input[type="checkbox"]',
    );
    expect(boxes).toHaveLength(2);
    await click(boxes[0]);
    expect(buttonNamed("Confirm delivery")!.disabled).toBe(true);
    await click(boxes[1]);
    await click(buttonNamed("Confirm delivery"));
    expect(api.deliver).toHaveBeenCalledWith(ORDER_ID);
    expect(container.textContent).toContain(
      "Delivery and payment recorded. The customer received a receipt",
    );
    expect(container.textContent).toContain("Cash collected");
    expect(container.textContent).toContain("Scheduled for");
    expect(buttonNamed("Mark as delivered")).toBeUndefined();
  });

  it("shows a failed receipt email and retries it", async () => {
    const failedReceipt = {
      ...deliveredOrder,
      emails: deliveredOrder.emails.map((e) =>
        e.kind === "delivered"
          ? { ...e, status: "failed", sent_at: null, last_error: "resend 500" }
          : e,
      ),
    };
    const api = adminApi({ getOrder: vi.fn(async () => failedReceipt) });
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    expect(container.textContent).toContain("resend 500");
    await click(buttonNamed("Retry delivery receipt email"));
    expect(api.deliver).toHaveBeenCalledWith(ORDER_ID);
  });
});

describe("admin cancel and failed delivery", () => {
  const shipped = {
    ...detail,
    status: "shipped" as const,
    shipped_at: "2026-12-16T09:00:00Z",
  };

  it("cancels an unshipped order only with a confirmation and a note for 'other'", async () => {
    const api = adminApi();
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    await click(buttonNamed("Cancel order…"));
    const dialog = () =>
      container.querySelector('[role="dialog"][aria-label="Cancel order"]')!;
    expect(dialog().textContent).toContain("reserved stock becomes available");
    expect(dialog().querySelector('input[name="restock"]')).toBeNull();
    const confirmButton = () => buttonNamed("Confirm cancellation")!;
    expect(confirmButton().disabled).toBe(true);
    await click(dialog().querySelector('input[type="checkbox"]'));
    expect(confirmButton().disabled).toBe(false);
    const select = dialog().querySelector("select")!;
    await act(async () => {
      select.value = "other";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(confirmButton().disabled).toBe(true);
    await type(dialog().querySelector("textarea")!, "Duplicate order");
    await click(confirmButton());
    expect(api.cancel).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      reason: "other",
      restock: null,
      note: "Duplicate order",
    });
    expect(container.textContent).toContain(
      "Order cancelled. The customer was notified.",
    );
  });

  it("asks whether shipped goods came back before cancelling", async () => {
    const api = adminApi({ getOrder: vi.fn(async () => shipped) });
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    await click(buttonNamed("Cancel order…"));
    await click(
      container.querySelector(
        '[aria-label="Cancel order"] input[type="checkbox"]',
      ),
    );
    expect(buttonNamed("Confirm cancellation")!.disabled).toBe(true);
    await click(container.querySelectorAll('input[name="restock"]')[0]);
    await click(buttonNamed("Confirm cancellation"));
    expect(api.cancel).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "customer_request", restock: true }),
    );
  });

  it("records a failed delivery attempt with the expected count", async () => {
    const api = adminApi({
      getOrder: vi.fn(async () => ({
        ...shipped,
        delivery_attempts: 1,
        last_delivery_attempt_at: "2026-12-16T12:00:00Z",
      })),
    });
    await render(<AdminPage api={api} />, verifiedUser);
    await click(buttonNamed("MIS-000001"));
    expect(container.textContent).toContain("Failed delivery attempts: 1");
    await click(buttonNamed("Record failed delivery attempt"));
    await type(
      container.querySelector<HTMLTextAreaElement>(
        '[aria-label="Failed delivery"] textarea',
      )!,
      "Phone off",
    );
    await click(buttonNamed("Record attempt"));
    expect(api.failDelivery).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      expectedAttempts: 1,
      note: "Phone off",
    });
    expect(container.textContent).toContain("Failed attempt recorded");
  });

  it("shows a cancelled order without ship, deliver or cancel actions", async () => {
    const cancelled = {
      ...detail,
      status: "cancelled" as const,
      cancelled_at: "2026-12-16T10:00:00Z",
      cancel_reason: "out_of_stock" as const,
      restocked: true,
      events: [
        {
          kind: "cancelled" as const,
          note: "Supplier delay",
          created_at: "2026-12-16T10:00:00Z",
        },
      ],
    };
    await render(
      <AdminPage api={adminApi({ getOrder: vi.fn(async () => cancelled) })} />,
      verifiedUser,
    );
    await click(buttonNamed("MIS-000001"));
    expect(container.textContent).toContain(
      "Not shipped: the order was cancelled.",
    );
    expect(container.textContent).toContain("Out of stock");
    expect(container.textContent).toContain("Supplier delay");
    expect(buttonNamed("Mark as shipped & notify customer")).toBeUndefined();
    expect(buttonNamed("Cancel order…")).toBeUndefined();
    expect(buttonNamed("Mark as delivered")).toBeUndefined();
  });

  it("offers no cancellation for a delivered order", async () => {
    const delivered = {
      ...shipped,
      status: "delivered" as const,
      payment_status: "paid" as const,
      paid_at: "2026-12-17T12:00:00Z",
      amount_collected_lyd: 2,
      delivered_at: "2026-12-17T12:00:00Z",
    };
    await render(
      <AdminPage api={adminApi({ getOrder: vi.fn(async () => delivered) })} />,
      verifiedUser,
    );
    await click(buttonNamed("MIS-000001"));
    expect(buttonNamed("Cancel order…")).toBeUndefined();
    expect(buttonNamed("Record failed delivery attempt")).toBeUndefined();
  });
});

// ------------------------------------------------------------------ survey page

const TOKEN = "c".repeat(64);

function surveyApi(overrides: Partial<SurveyApi> = {}): SurveyApi {
  return {
    get: vi.fn(async () => ({
      state: "open" as const,
      orderNumber: "MIS-000001",
      locale: "en" as const,
    })),
    submit: vi.fn(async () => "submitted" as const),
    ...overrides,
  };
}

describe("satisfaction survey page", () => {
  it("rejects malformed links without calling the server", async () => {
    const api = surveyApi();
    await render(<SurveyPage token="nope" api={api} />, null);
    expect(container.textContent).toContain("This survey link is not valid");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("collects a rating and comment once", async () => {
    const api = surveyApi();
    await render(<SurveyPage token={TOKEN} api={api} />, null);
    expect(container.textContent).toContain("MIS-000001");
    const send = buttonNamed("Send my answer")!;
    expect(send.disabled).toBe(true);
    await click(container.querySelector('input[name="rating"][value="4"]'));
    await type(container.querySelector("textarea")!, "Quick delivery");
    await act(async () => {
      container
        .querySelector("form:has(textarea)")!
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    await settle();
    expect(api.submit).toHaveBeenCalledWith(TOKEN, 4, "Quick delivery");
    expect(container.textContent).toContain("Thank you for your feedback");
  });

  it("switches to the order language and reports an answered survey", async () => {
    const api = surveyApi({
      get: vi.fn(async () => ({
        state: "open" as const,
        orderNumber: "MIS-000002",
        locale: "ar" as const,
      })),
    });
    await render(<SurveyPage token={TOKEN} api={api} />, null);
    expect(document.documentElement.dir).toBe("rtl");
    expect(container.textContent).toContain("ما مدى رضاك");
    const answered = surveyApi({
      get: vi.fn(async () => ({
        state: "submitted" as const,
        orderNumber: "MIS-000002",
        locale: "en" as const,
      })),
    });
    await act(async () => root?.unmount());
    localStorage.clear();
    await render(<SurveyPage token={TOKEN} api={answered} />, null);
    expect(container.textContent).toContain("already been answered");
    expect(container.querySelector("form:has(textarea)")).toBeNull();
  });
});

// ------------------------------------------------------------------ mapping helpers

describe("Supabase catalog mapping", () => {
  const row = {
    id: "e0000000-0000-4000-8000-000000000001",
    slug: "test-only-do-not-purchase",
    name_en: "TEST ONLY — DO NOT PURCHASE",
    name_ar: "اختبار فقط — لا تشترِ",
    specs: [{ label_en: "Purpose", value_en: "Checkout test" }, { bad: true }],
    is_public: true,
    brand: null,
    category: { legacy_index: "7.0" },
    variants: [
      {
        id: VARIANT,
        sku: "TEST-ONLY-0001",
        price_lyd: "1.000",
        stock_status: "low_stock",
        min_order_qty: 1,
        is_default: true,
        is_public: true,
      },
      {
        id: "f0000000-0000-4000-8000-000000000002",
        sku: "HIDDEN",
        price_lyd: "9.000",
        stock_status: "in_stock",
        min_order_qty: 1,
        is_default: false,
        is_public: false,
      },
    ],
  };

  it("maps a public product to its default public variant", () => {
    expect(mapProductRow(row)).toMatchObject({
      id: "test-only-do-not-purchase",
      variantId: VARIANT,
      source: "live",
      sku: "TEST-ONLY-0001",
      price: 1,
      category: 7,
      subcategory: 0,
      availability: "low_stock",
      stockCount: null,
      specs: [
        {
          label: { en: "Purpose", ar: "Purpose" },
          value: { en: "Checkout test", ar: "Checkout test" },
        },
      ],
    });
  });

  it("drops products that cannot be sold and caps sold-out ones at zero", () => {
    expect(mapProductRow({ ...row, is_public: false })).toBeNull();
    expect(
      mapProductRow({ ...row, category: { legacy_index: null } }),
    ).toBeNull();
    expect(mapProductRow({ ...row, variants: [row.variants[1]] })).toBeNull();
    expect(
      mapProductRow({
        ...row,
        variants: [{ ...row.variants[0]!, stock_status: "out_of_stock" }],
      })?.maxQuantity,
    ).toBe(0);
    expect(mapProductRow({ nonsense: true })).toBeNull();
  });
});

describe("order error mapping", () => {
  it("keeps server error codes and details", () => {
    const error = toOrderError({
      message: "insufficient_stock",
      details: "TEST-ONLY-0001",
      code: "P0001",
    });
    expect(error.code).toBe("insufficient_stock");
    expect(error.detail).toBe("TEST-ONLY-0001");
    expect(toOrderError({ message: "TypeError: Failed to fetch" }).code).toBe(
      "network",
    );
    expect(toOrderError({ message: "relation does not exist" }).code).toBe(
      "unknown",
    );
  });
});

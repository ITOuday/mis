// @vitest-environment node
// Live end-to-end checkout test against a Supabase project. Never runs in `npm test`.
// Run: E2E_SUPABASE_URL=… E2E_SUPABASE_ANON_KEY=… E2E_EMAIL=… E2E_PASSWORD=… \
//      npx vitest run --config e2e/vitest.config.ts
// Preconditions: the TEST ONLY product (SKU TEST-ONLY-0001) exists with 1 unit of stock and the
// test account (E2E_EMAIL, a test inbox) exists with a verified email. It places exactly one order.
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseCatalog } from "@/features/store/supabaseCatalog";
import { filterProducts } from "@/features/store/catalog";
import {
  listMyOrders,
  OrderError,
  placeOrder,
  requestConfirmationEmail,
  shipOrder,
} from "@/features/orders/service";

const url = process.env["E2E_SUPABASE_URL"] ?? "";
// Placeholders keep client construction valid when the suite is skipped.
const clientUrl = url || "http://localhost:54321";
const anonKey = process.env["E2E_SUPABASE_ANON_KEY"] ?? "";
const email = process.env["E2E_EMAIL"] ?? "";
const password = process.env["E2E_PASSWORD"] ?? "";
const configured = !!(url && anonKey && email && password);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const contact = {
  name: "E2E Test Buyer",
  email,
  phone: "0910000000",
  company: "",
  city: "Tripoli",
  address: "TEST ONLY — not a real delivery address",
  notes: "Automated checkout test. Do not fulfil.",
  locale: "en" as const,
};

describe.skipIf(!configured)("live checkout end to end", () => {
  const anon = createClient(clientUrl, anonKey || "unset", options);
  const customer = createClient(clientUrl, anonKey || "unset", options);
  const catalog = createSupabaseCatalog(anon, filterProducts);
  let variantId = "";
  let orderId = "";

  it("anonymous visitors browse active products from Supabase", async () => {
    const product = await catalog.get("test-only-do-not-purchase");
    expect(product).toMatchObject({
      source: "live",
      sku: "TEST-ONLY-0001",
      price: 1,
      stockCount: null,
    });
    expect(product?.availability).not.toBe("out_of_stock");
    expect(
      (await catalog.list({ q: "TEST ONLY" })).map((p) => p.sku),
    ).toContain("TEST-ONLY-0001");
    variantId = product!.variantId!;
  });

  it("anonymous visitors cannot read orders or place them", async () => {
    expect((await anon.from("orders").select("id")).error?.code).toBe("42501");
    await expect(
      placeOrder(anon, {
        items: [{ variantId, quantity: 1 }],
        contact,
        idempotencyKey: crypto.randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "unknown" });
  });

  it("the test customer signs in with Supabase Auth", async () => {
    const { data, error } = await customer.auth.signInWithPassword({
      email,
      password,
    });
    expect(error).toBeNull();
    expect(data.user?.email).toBe(email);
    expect(data.user?.email_confirmed_at).toBeTruthy();
  });

  it("places the order once; a retry with the same key returns the same order", async () => {
    const key = crypto.randomUUID();
    const first = await placeOrder(customer, {
      items: [{ variantId, quantity: 1 }],
      contact,
      idempotencyKey: key,
    });
    expect(first).toMatchObject({
      created: true,
      status: "placed",
      total_lyd: 1,
    });
    orderId = first.order_id;
    const retry = await placeOrder(customer, {
      items: [{ variantId, quantity: 1 }],
      contact,
      idempotencyKey: key,
    });
    expect(retry).toMatchObject({
      created: false,
      order_id: orderId,
      order_number: first.order_number,
    });
    await expect(
      placeOrder(customer, {
        items: [{ variantId, quantity: 2 }],
        contact,
        idempotencyKey: key,
      }),
    ).rejects.toMatchObject({ code: "idempotency_key_reused" });
  });

  it("stock is reserved atomically: the sold-out item cannot be ordered again", async () => {
    const error = await placeOrder(customer, {
      items: [{ variantId, quantity: 1 }],
      contact,
      idempotencyKey: crypto.randomUUID(),
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OrderError);
    expect((error as OrderError).code).toBe("insufficient_stock");
    expect((await catalog.get("test-only-do-not-purchase"))?.availability).toBe(
      "out_of_stock",
    );
  });

  it("persists the order with price, SKU and name snapshots, visible only to its owner", async () => {
    const { data: user } = await customer.auth.getUser();
    const mine = await listMyOrders(customer, user.user!.id);
    expect(mine.map((o) => o.id)).toContain(orderId);
    const { data: items } = await customer
      .from("order_items")
      .select("sku, product_name_en, unit_price_lyd, quantity")
      .eq("order_id", orderId);
    expect(items).toEqual([
      {
        sku: "TEST-ONLY-0001",
        product_name_en: "TEST ONLY — DO NOT PURCHASE",
        unit_price_lyd: 1,
        quantity: 1,
      },
    ]);
    const { data: all } = await customer.from("orders").select("customer_id");
    expect(new Set(all?.map((o) => o.customer_id))).toEqual(
      new Set([user.user!.id]),
    );
    expect(
      (await customer.from("inventory_levels").select("variant_id")).data,
    ).toEqual([]);
  });

  it("customers cannot change orders or use the admin action", async () => {
    const update = await customer
      .from("orders")
      .update({ status: "shipped" })
      .eq("id", orderId);
    expect(update.error?.code).toBe("42501");
    const rpc = await customer.rpc("mark_order_shipped", {
      p_order_id: orderId,
      p_dispatched: true,
    });
    expect(rpc.error?.message).toBe("not_authorized");
    const viaFunction = await shipOrder(customer, {
      orderId,
      carrier: "",
      trackingNumber: "",
      trackingUrl: "",
    });
    expect(viaFunction.status).toBe("not_authorized");
    const { data } = await customer
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .single();
    expect(data?.status).toBe("placed");
  });

  it("requests the confirmation email (sent once, or not_configured without Resend secrets)", async () => {
    const first = await requestConfirmationEmail(customer, orderId);
    expect(["sent", "already_sent", "not_configured"]).toContain(first);
    const retry = await requestConfirmationEmail(customer, orderId);
    expect(retry).toBe(
      first === "not_configured" ? "not_configured" : "already_sent",
    );
    const { data } = await customer
      .from("order_emails")
      .select("kind, status, recipient, attempts")
      .eq("order_id", orderId);
    expect(data?.[0]).toMatchObject({ kind: "confirmation", recipient: email });
    if (first === "not_configured")
      expect(data?.[0]).toMatchObject({ status: "pending", attempts: 0 });
    else expect(data?.[0]).toMatchObject({ status: "sent", attempts: 1 });
    expect(await requestConfirmationEmail(customer, crypto.randomUUID())).toBe(
      "not_found",
    );
  });
});

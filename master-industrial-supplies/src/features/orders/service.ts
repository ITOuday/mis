import type { SupabaseClient } from "@supabase/supabase-js";

// Browser-side access to orders. Every rule (prices, stock, ownership, admin role, email
// de-duplication) is enforced by the database and Edge Functions; this module only calls them.

export type OrderErrorCode =
  | "not_authenticated"
  | "email_not_verified"
  | "invalid_request"
  | "invalid_items"
  | "invalid_contact"
  | "product_unavailable"
  | "below_min_order_qty"
  | "insufficient_stock"
  | "idempotency_key_reused"
  | "network"
  | "unknown";

const knownCodes = new Set<string>([
  "not_authenticated",
  "email_not_verified",
  "invalid_request",
  "invalid_items",
  "invalid_contact",
  "product_unavailable",
  "below_min_order_qty",
  "insufficient_stock",
  "idempotency_key_reused",
]);

export class OrderError extends Error {
  constructor(
    readonly code: OrderErrorCode,
    readonly detail: string | null = null,
  ) {
    super(code);
    this.name = "OrderError";
  }
}

export function toOrderError(error: unknown): OrderError {
  if (error instanceof OrderError) return error;
  const record =
    error && typeof error === "object"
      ? (error as Record<string, unknown>)
      : {};
  const message =
    typeof record["message"] === "string" ? record["message"] : "";
  const detail =
    typeof record["details"] === "string" ? record["details"] : null;
  if (knownCodes.has(message))
    return new OrderError(message as OrderErrorCode, detail);
  if (/fetch|network|Failed to fetch/i.test(message))
    return new OrderError("network");
  return new OrderError("unknown");
}

export type OrderContact = {
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  address: string;
  notes: string;
  locale: "en" | "ar";
  /** Cash on delivery is the only method the database accepts. */
  payment_method: PaymentMethod;
};

export type PaymentMethod = "cash_on_delivery";
export type PaymentStatus = "pending" | "paid";
export type OrderStatus = "placed" | "shipped" | "delivered" | "cancelled";
export type CancelReason =
  "customer_request" | "delivery_failed" | "out_of_stock" | "other";

export type PlacedOrder = {
  order_id: string;
  order_number: string;
  status: string;
  total_lyd: number;
  created: boolean;
  payment_method?: PaymentMethod;
};

export async function placeOrder(
  client: SupabaseClient,
  input: {
    items: { variantId: string; quantity: number }[];
    contact: OrderContact;
    idempotencyKey: string;
  },
): Promise<PlacedOrder> {
  let response;
  try {
    response = await client.rpc("place_order", {
      p_items: input.items.map((i) => ({
        variant_id: i.variantId,
        quantity: i.quantity,
      })),
      p_contact: input.contact,
      p_idempotency_key: input.idempotencyKey,
    });
  } catch (error) {
    throw toOrderError(error);
  }
  if (response.error) throw toOrderError(response.error);
  const data = response.data as PlacedOrder | null;
  if (!data?.order_id) throw new OrderError("unknown");
  return { ...data, total_lyd: Number(data.total_lyd) };
}

export type EmailRequestStatus =
  | "sent"
  | "already_sent"
  | "in_progress"
  | "failed"
  | "not_configured"
  | "gave_up"
  | "not_found"
  | "not_due"
  | "error";

async function invoke(
  client: SupabaseClient,
  name: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    const { data, error } = await client.functions.invoke(name, { body });
    if (!error) return (data ?? {}) as Record<string, unknown>;
    // Non-2xx responses still carry a JSON status from our functions.
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        return (await context.json()) as Record<string, unknown>;
      } catch {
        return { status: "error" };
      }
    }
    return { status: "error" };
  } catch {
    return { status: "error" };
  }
}

const emailStatuses = new Set<string>([
  "sent",
  "already_sent",
  "in_progress",
  "failed",
  "not_configured",
  "gave_up",
  "not_found",
  "not_due",
]);
const asEmailStatus = (value: unknown): EmailRequestStatus =>
  typeof value === "string" && emailStatuses.has(value)
    ? (value as EmailRequestStatus)
    : "error";

/** Asks the server to send the confirmation. Safe to call repeatedly: it is sent at most once. */
export async function requestConfirmationEmail(
  client: SupabaseClient,
  orderId: string,
): Promise<EmailRequestStatus> {
  const result = await invoke(client, "send-order-confirmation", {
    order_id: orderId,
  });
  return asEmailStatus(result["status"]);
}

export type OrderSummaryRow = {
  id: string;
  order_number: string;
  status: OrderStatus;
  placed_at: string;
  total_lyd: number;
  item_count: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
};

export async function listMyOrders(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from("orders")
    .select(
      "id, order_number, status, placed_at, total_lyd, item_count, payment_method, payment_status",
    )
    .eq("customer_id", userId)
    .order("placed_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    ...row,
    total_lyd: Number(row.total_lyd),
  })) as OrderSummaryRow[];
}

// ------------------------------------------------------------------ admin

export type AdminOrderRow = OrderSummaryRow & {
  contact_name: string;
  company: string | null;
  delivery_city: string;
};

export async function listAllOrders(
  client: SupabaseClient,
): Promise<AdminOrderRow[]> {
  const { data, error } = await client
    .from("orders")
    .select(
      "id, order_number, status, placed_at, total_lyd, item_count, payment_method, payment_status, contact_name, company, delivery_city",
    )
    .order("placed_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    ...row,
    total_lyd: Number(row.total_lyd),
  })) as AdminOrderRow[];
}

export type OrderEmailKind =
  | "confirmation"
  | "shipped"
  | "delivered"
  | "survey"
  | "delivery_failed"
  | "cancelled";
const emailKindOrder: OrderEmailKind[] = [
  "confirmation",
  "shipped",
  "delivery_failed",
  "delivered",
  "survey",
  "cancelled",
];

export type AdminOrderDetail = AdminOrderRow & {
  customer_id: string;
  contact_email: string;
  contact_phone: string;
  delivery_address: string;
  notes: string | null;
  locale: "en" | "ar";
  subtotal_lyd: number;
  shipped_at: string | null;
  shipping_carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  paid_at: string | null;
  amount_collected_lyd: number | null;
  delivered_at: string | null;
  delivery_attempts: number;
  last_delivery_attempt_at: string | null;
  cancelled_at: string | null;
  cancel_reason: CancelReason | null;
  restocked: boolean | null;
  /** Staff notes (admin only, from public.order_events). */
  events: {
    kind: "delivery_failed" | "cancelled";
    note: string | null;
    created_at: string;
  }[];
  items: {
    line_no: number;
    sku: string;
    product_name_en: string;
    product_name_ar: string;
    unit_price_lyd: number;
    quantity: number;
    line_total_lyd: number;
  }[];
  emails: {
    kind: OrderEmailKind;
    status: string;
    send_after: string;
    recipient: string;
    attempts: number;
    last_error: string | null;
    sent_at: string | null;
  }[];
};

export async function getOrderDetail(
  client: SupabaseClient,
  id: string,
): Promise<AdminOrderDetail | null> {
  const { data, error } = await client
    .from("orders")
    .select(
      "id, order_number, status, placed_at, total_lyd, subtotal_lyd, item_count, payment_method, payment_status, paid_at, amount_collected_lyd, delivered_at, delivery_attempts, last_delivery_attempt_at, cancelled_at, cancel_reason, restocked, customer_id, contact_name, contact_email, contact_phone, company, delivery_city, delivery_address, notes, locale, shipped_at, shipping_carrier, tracking_number, tracking_url, items:order_items(line_no, sku, product_name_en, product_name_ar, unit_price_lyd, quantity, line_total_lyd), emails:order_emails(kind, status, recipient, attempts, last_error, sent_at, send_after), events:order_events(kind, note, created_at)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as unknown as AdminOrderDetail;
  return {
    ...row,
    total_lyd: Number(row.total_lyd),
    subtotal_lyd: Number(row.subtotal_lyd),
    amount_collected_lyd:
      row.amount_collected_lyd === null
        ? null
        : Number(row.amount_collected_lyd),
    events: [...(row.events ?? [])].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    ),
    emails: [...row.emails].sort(
      (a, b) => emailKindOrder.indexOf(a.kind) - emailKindOrder.indexOf(b.kind),
    ),
    items: [...row.items]
      .sort((a, b) => a.line_no - b.line_no)
      .map((i) => ({
        ...i,
        unit_price_lyd: Number(i.unit_price_lyd),
        line_total_lyd: Number(i.line_total_lyd),
      })),
  };
}

export type ShipResult = {
  status: string;
  changed?: boolean;
  email?: EmailRequestStatus;
};

/** Marks an order shipped (admin only, enforced in the database) and sends the notice once. */
export async function shipOrder(
  client: SupabaseClient,
  input: {
    orderId: string;
    carrier: string;
    trackingNumber: string;
    trackingUrl: string;
  },
): Promise<ShipResult> {
  const result = await invoke(client, "ship-order", {
    order_id: input.orderId,
    dispatched: true,
    carrier: input.carrier,
    tracking_number: input.trackingNumber,
    tracking_url: input.trackingUrl,
  });
  return {
    status: typeof result["status"] === "string" ? result["status"] : "error",
    ...(typeof result["changed"] === "boolean"
      ? { changed: result["changed"] }
      : {}),
    ...(result["email"] !== undefined
      ? { email: asEmailStatus(result["email"]) }
      : {}),
  };
}

/**
 * Records delivery and the cash collected (admin only, enforced in the database), sends the
 * delivered receipt once and schedules the satisfaction survey. Both confirmations are required.
 */
export async function deliverOrder(
  client: SupabaseClient,
  orderId: string,
): Promise<ShipResult> {
  const result = await invoke(client, "deliver-order", {
    order_id: orderId,
    delivered: true,
    payment_collected: true,
  });
  return {
    status: typeof result["status"] === "string" ? result["status"] : "error",
    ...(typeof result["changed"] === "boolean"
      ? { changed: result["changed"] }
      : {}),
    ...(result["email"] !== undefined
      ? { email: asEmailStatus(result["email"]) }
      : {}),
  };
}

function actionResult(result: Record<string, unknown>): ShipResult {
  return {
    status: typeof result["status"] === "string" ? result["status"] : "error",
    ...(typeof result["changed"] === "boolean"
      ? { changed: result["changed"] }
      : {}),
    ...(result["email"] !== undefined
      ? { email: asEmailStatus(result["email"]) }
      : {}),
  };
}

/**
 * Cancels an order (admin only, enforced in the database): releases the reservation, or for a
 * shipped order returns the goods to stock when restock is true, and emails the customer once.
 */
export async function cancelOrder(
  client: SupabaseClient,
  input: {
    orderId: string;
    reason: CancelReason;
    restock: boolean | null;
    note: string;
  },
): Promise<ShipResult> {
  return actionResult(
    await invoke(client, "cancel-order", {
      order_id: input.orderId,
      reason: input.reason,
      confirmed: true,
      ...(input.restock === null ? {} : { restock: input.restock }),
      note: input.note,
    }),
  );
}

/** Records a failed delivery attempt (admin only); the customer is emailed after the first one. */
export async function recordFailedDelivery(
  client: SupabaseClient,
  input: { orderId: string; expectedAttempts: number; note: string },
): Promise<ShipResult> {
  return actionResult(
    await invoke(client, "record-failed-delivery", {
      order_id: input.orderId,
      expected_attempts: input.expectedAttempts,
      note: input.note,
    }),
  );
}

// ------------------------------------------------------------------ satisfaction survey

export type SurveyInfo =
  | { state: "open" | "submitted"; orderNumber: string; locale: "en" | "ar" }
  | { state: "not_found" };

export type SurveyApi = {
  get: (token: string) => Promise<SurveyInfo>;
  submit: (
    token: string,
    rating: number,
    comment: string,
  ) => Promise<"submitted" | "already_submitted" | "not_found">;
};

export function createSurveyApi(client: SupabaseClient): SurveyApi {
  return {
    get: async (token) => {
      const { data, error } = await client.rpc("get_order_survey", {
        p_token: token,
      });
      if (error) throw new Error(error.message);
      const row = (data ?? {}) as Record<string, unknown>;
      if (row["state"] !== "open" && row["state"] !== "submitted")
        return { state: "not_found" };
      return {
        state: row["state"],
        orderNumber: String(row["order_number"] ?? ""),
        locale: row["locale"] === "ar" ? "ar" : "en",
      };
    },
    submit: async (token, rating, comment) => {
      const { data, error } = await client.rpc("submit_order_survey", {
        p_token: token,
        p_rating: rating,
        p_comment: comment.trim() ? comment.trim() : null,
      });
      if (error) throw new Error(error.message);
      const state = (data as Record<string, unknown> | null)?.["state"];
      return state === "submitted" || state === "already_submitted"
        ? state
        : "not_found";
    },
  };
}

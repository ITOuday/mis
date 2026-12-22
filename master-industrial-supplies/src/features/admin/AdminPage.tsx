import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Banknote,
  LockKeyhole,
  Mail,
  PackageCheck,
  Truck,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/features/auth/useAuth";
import {
  cancelOrder,
  deliverOrder,
  recordFailedDelivery,
  getOrderDetail,
  listAllOrders,
  shipOrder,
  type AdminOrderDetail,
  type AdminOrderRow,
  type CancelReason,
  type OrderEmailKind,
  type OrderStatus,
  type ShipResult,
} from "@/features/orders/service";
import { useStore } from "@/features/store/state";
import { CatalogAdmin } from "@/features/admin/catalog/CatalogAdmin";
import { QuotesAdmin } from "@/features/quotes/QuotesAdmin";
import { useQuoteCount } from "@/features/quotes/useQuoteCount";
import { supabaseQuotesApi, type QuotesApi } from "@/features/quotes/service";
import { ReviewsAdmin } from "@/features/reviews/ReviewsAdmin";
import { CustomersAdmin } from "@/features/customers/CustomersAdmin";
import { ReportsAdmin } from "@/features/reports/ReportsAdmin";
import { PrelaunchAdmin } from "@/features/prelaunch/PrelaunchAdmin";
import { usePrelaunchSignups } from "@/features/prelaunch/useSignups";
import {
  supabasePrelaunchAdminApi,
  type PrelaunchAdminApi,
} from "@/features/prelaunch/service";
import {
  supabaseReportEmailApi,
  supabaseReportsApi,
  type ReportsApi,
} from "@/features/reports/service";
import {
  supabaseCustomersAdminApi,
  type CustomersAdminApi,
} from "@/features/customers/service";
import {
  supabaseReviewsAdminApi,
  type ReviewsAdminApi,
} from "@/features/reviews/service";
import {
  fetchStaffRole,
  supabaseCatalogAdminApi,
  type CatalogAdminApi,
  type StaffRole,
} from "@/features/admin/catalog/service";
import {
  Money,
  StoreShell,
  button,
  input,
  panel,
  useText,
} from "@/features/store/ui";

// Staff area. Access is enforced on the server: row level security returns other customers'
// orders only to active `admin` staff, public.mark_order_shipped() and mark_order_delivered()
// re-check the role, and
// catalog writes are limited to active `admin` / `catalog_manager` staff by RLS, grants,
// adjust_stock() and Storage policies. The checks below only decide what to render.

/** Server calls used by the admin area; injectable for tests. */
export type AdminApi = {
  staffRole: (userId: string) => Promise<StaffRole | null>;
  listOrders: () => Promise<AdminOrderRow[]>;
  getOrder: (id: string) => Promise<AdminOrderDetail | null>;
  ship: (input: Parameters<typeof shipOrder>[1]) => Promise<ShipResult>;
  deliver: (orderId: string) => Promise<ShipResult>;
  cancel: (input: Parameters<typeof cancelOrder>[1]) => Promise<ShipResult>;
  failDelivery: (
    input: Parameters<typeof recordFailedDelivery>[1],
  ) => Promise<ShipResult>;
};
const supabaseAdminApi = (client: SupabaseClient): AdminApi => ({
  staffRole: (userId) => fetchStaffRole(client, userId),
  listOrders: () => listAllOrders(client),
  getOrder: (id) => getOrderDetail(client, id),
  ship: (input) => shipOrder(client, input),
  deliver: (orderId) => deliverOrder(client, orderId),
  cancel: (input) => cancelOrder(client, input),
  failDelivery: (input) => recordFailedDelivery(client, input),
});

export function AdminPage({
  api,
  catalogApi,
  quotesApi,
  reviewsApi,
  customersApi,
  reportsApi,
  prelaunchApi,
}: {
  api?: AdminApi;
  catalogApi?: CatalogAdminApi;
  quotesApi?: QuotesApi;
  reviewsApi?: ReviewsAdminApi;
  customersApi?: CustomersAdminApi;
  reportsApi?: ReportsApi;
  prelaunchApi?: PrelaunchAdminApi;
} = {}) {
  const { client, user, loading } = useAuth();
  const text = useText();
  const adminApi = api ?? (client ? supabaseAdminApi(client) : null);
  const catalog =
    catalogApi ?? (client ? supabaseCatalogAdminApi(client) : null);
  const quotes = quotesApi ?? (client ? supabaseQuotesApi(client) : null);
  const reviews =
    reviewsApi ?? (client ? supabaseReviewsAdminApi(client) : null);
  const customers =
    customersApi ?? (client ? supabaseCustomersAdminApi(client) : null);
  const reports = reportsApi ?? (client ? supabaseReportsApi(client) : null);
  const prelaunch =
    prelaunchApi ?? (client ? supabasePrelaunchAdminApi(client) : null);
  const access = useQuery({
    queryKey: ["admin", "access", user?.id],
    queryFn: () => adminApi!.staffRole(user!.id),
    enabled: !!adminApi && !!user,
  });
  const title = text("Administration", "الإدارة");

  let body: React.ReactNode;
  if (loading) {
    body = (
      <p role="status">
        {text("Checking your session…", "جارٍ التحقق من جلستك…")}
      </p>
    );
  } else if (!adminApi || !catalog) {
    body = (
      <p role="alert">
        {text("Administration is unavailable.", "الإدارة غير متاحة حالياً.")}
      </p>
    );
  } else if (!user) {
    body = (
      <div className={`${panel} mx-auto max-w-xl text-center`}>
        <LockKeyhole size={40} className="mx-auto text-primary" />
        <h2 className="mt-4 font-display text-2xl font-bold">
          {text("Staff sign-in required", "يلزم تسجيل دخول الموظفين")}
        </h2>
        <a className={`${button} mt-5`} href="/account?mode=signin">
          {text("Sign in", "تسجيل الدخول")}
        </a>
      </div>
    );
  } else if (access.isPending) {
    body = (
      <p role="status">
        {text("Checking access…", "جارٍ التحقق من الصلاحيات…")}
      </p>
    );
  } else if (access.isError || !access.data) {
    body = (
      <div role="alert" className={`${panel} mx-auto max-w-xl text-center`}>
        <LockKeyhole size={40} className="mx-auto text-destructive" />
        <h2 className="mt-4 font-display text-2xl font-bold">
          {text("Access denied", "تم رفض الوصول")}
        </h2>
        <p className="mt-3 text-muted-foreground">
          {text(
            "This area is limited to authorized staff.",
            "هذه المنطقة مخصصة للموظفين المخولين فقط.",
          )}
        </p>
      </div>
    );
  } else {
    body = (
      <StaffArea
        role={access.data}
        api={adminApi}
        catalog={catalog}
        quotes={quotes}
        reviews={reviews}
        customers={customers}
        reports={reports}
        prelaunch={prelaunch}
      />
    );
  }
  return (
    <StoreShell title={title} trail={text("Admin", "الإدارة")}>
      {body}
    </StoreShell>
  );
}

/**
 * Admins see Orders, Quotes, Reviews, Customers, Reports and Catalog; catalog managers see Catalog only (orders and quote
 * requests hold customer details and are admin-only in RLS).
 */
function StaffArea({
  role,
  api,
  catalog,
  quotes,
  reviews,
  customers,
  reports,
  prelaunch,
}: {
  role: StaffRole;
  api: AdminApi;
  catalog: CatalogAdminApi;
  quotes: QuotesApi | null;
  reviews: ReviewsAdminApi | null;
  customers: CustomersAdminApi | null;
  reports: ReportsApi | null;
  prelaunch: PrelaunchAdminApi | null;
}) {
  const { client } = useAuth();
  const text = useText();
  const [tab, setTab] = useState<
    | "orders"
    | "quotes"
    | "reviews"
    | "customers"
    | "prelaunch"
    | "reports"
    | "catalog"
  >(role === "admin" ? "orders" : "catalog");
  const newQuotes = useQuoteCount(role === "admin" ? quotes : null);
  const signups = usePrelaunchSignups(role === "admin" ? prelaunch : null);
  const newSignups = (signups.data ?? []).filter(
    (s) => s.status === "new",
  ).length;
  const tabs =
    role === "admin"
      ? ([
          ["orders", text("Orders", "الطلبات")],
          ...(quotes
            ? ([
                [
                  "quotes",
                  newQuotes
                    ? text(
                        `Quotes (${newQuotes} new)`,
                        `عروض الأسعار (${newQuotes} جديدة)`,
                      )
                    : text("Quotes", "عروض الأسعار"),
                ],
              ] as const)
            : []),
          ...(reviews
            ? ([["reviews", text("Reviews", "التقييمات")]] as const)
            : []),
          ...(customers
            ? ([["customers", text("Customers", "العملاء")]] as const)
            : []),
          ...(prelaunch
            ? ([
                [
                  "prelaunch",
                  newSignups
                    ? text(
                        `Pre-launch (${newSignups} new)`,
                        `ما قبل الافتتاح (${newSignups} جديد)`,
                      )
                    : text("Pre-launch", "ما قبل الافتتاح"),
                ],
              ] as const)
            : []),
          ...(reports
            ? ([["reports", text("Reports", "التقارير")]] as const)
            : []),
          ["catalog", text("Catalog", "الكتالوج")],
        ] as const)
      : ([["catalog", text("Catalog", "الكتالوج")]] as const);
  const active = role === "admin" ? tab : "catalog";
  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={text("Administration sections", "أقسام الإدارة")}
        className="flex gap-2 overflow-x-auto border-b"
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={active === id}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${active === id ? "border-primary text-primary" : "border-transparent"}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {active === "orders" ? (
          <AdminOrders api={api} />
        ) : active === "quotes" && quotes ? (
          <QuotesAdmin api={quotes} />
        ) : active === "reviews" && reviews ? (
          <ReviewsAdmin api={reviews} />
        ) : active === "customers" && customers ? (
          <CustomersAdmin api={customers} />
        ) : active === "prelaunch" && prelaunch ? (
          <PrelaunchAdmin api={prelaunch} />
        ) : active === "reports" && reports ? (
          <ReportsAdmin
            api={reports}
            emailApi={client ? supabaseReportEmailApi(client) : undefined}
            prelaunchApi={prelaunch ?? undefined}
          />
        ) : (
          <CatalogAdmin api={catalog} />
        )}
      </div>
    </div>
  );
}

function AdminOrders({ api }: { api: AdminApi }) {
  const text = useText();
  const [selected, setSelected] = useState<string | null>(null);
  const orders = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => api.listOrders(),
  });
  if (selected)
    return (
      <AdminOrderView
        api={api}
        id={selected}
        onBack={() => setSelected(null)}
      />
    );
  if (orders.isPending)
    return (
      <p role="status">{text("Loading orders…", "جارٍ تحميل الطلبات…")}</p>
    );
  if (orders.isError)
    return (
      <div role="alert">
        <p>{text("Couldn't load orders.", "تعذر تحميل الطلبات.")}</p>
        <button className={button} onClick={() => void orders.refetch()}>
          {text("Try again", "حاول مجدداً")}
        </button>
      </div>
    );
  if (!orders.data.length)
    return <p>{text("No orders yet.", "لا توجد طلبات بعد.")}</p>;
  return (
    <div className="overflow-x-auto border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted text-start">
          <tr>
            <th className="p-3 text-start">{text("Order", "الطلب")}</th>
            <th className="p-3 text-start">{text("Placed", "التاريخ")}</th>
            <th className="p-3 text-start">{text("Customer", "العميل")}</th>
            <th className="p-3 text-start">{text("City", "المدينة")}</th>
            <th className="p-3 text-start">{text("Status", "الحالة")}</th>
            <th className="p-3 text-start">{text("Payment", "الدفع")}</th>
            <th className="p-3 text-end">{text("Total", "الإجمالي")}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {orders.data.map((order) => (
            <tr key={order.id}>
              <td className="p-3">
                <button
                  className="font-semibold underline"
                  onClick={() => setSelected(order.id)}
                >
                  {order.order_number}
                </button>
              </td>
              <td className="p-3">
                {new Date(order.placed_at).toLocaleString()}
              </td>
              <td className="p-3">
                {order.contact_name}
                {order.company ? ` · ${order.company}` : ""}
              </td>
              <td className="p-3">{order.delivery_city}</td>
              <td className="p-3">
                <StatusBadge status={order.status} />
              </td>
              <td className="p-3">
                {order.status === "cancelled"
                  ? text("Not collected", "لم يُحصّل")
                  : order.payment_status === "paid"
                    ? text("Paid (cash)", "مدفوع (نقداً)")
                    : text("Cash on delivery", "عند الاستلام")}
              </td>
              <td className="p-3 text-end">
                <Money value={order.total_lyd} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const text = useText();
  return (
    <span
      className={`border px-2 py-1 text-xs font-bold ${status === "delivered" ? "border-primary bg-primary text-primary-foreground" : status === "shipped" ? "border-primary text-primary" : status === "cancelled" ? "border-destructive text-destructive" : ""}`}
    >
      {status === "cancelled"
        ? text("Cancelled", "ملغى")
        : status === "delivered"
          ? text("Delivered", "تم التسليم")
          : status === "shipped"
            ? text("Shipped", "تم الشحن")
            : text("Placed", "جديد")}
    </span>
  );
}

function AdminOrderView({
  api,
  id,
  onBack,
}: {
  api: AdminApi;
  id: string;
  onBack: () => void;
}) {
  const { lang } = useStore();
  const text = useText();
  const queryClient = useQueryClient();
  const order = useQuery({
    queryKey: ["admin", "order", id],
    queryFn: () => api.getOrder(id),
  });
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [dispatched, setDispatched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ShipResult | null>(null);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [handedOver, setHandedOver] = useState(false);
  const [cashCollected, setCashCollected] = useState(false);
  const [deliverResult, setDeliverResult] = useState<ShipResult | null>(null);

  async function deliver() {
    setBusy(true);
    try {
      setDeliverResult(await api.deliver(id));
    } catch {
      setDeliverResult({ status: "error" });
    } finally {
      setBusy(false);
      setConfirmingDelivery(false);
      setHandedOver(false);
      setCashCollected(false);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    }
  }

  async function ship(values: {
    carrier: string;
    trackingNumber: string;
    trackingUrl: string;
  }) {
    setBusy(true);
    try {
      setResult(await api.ship({ orderId: id, ...values }));
    } catch {
      setResult({ status: "error" });
    } finally {
      setBusy(false);
      setConfirming(false);
      setDispatched(false);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    }
  }

  if (order.isPending)
    return <p role="status">{text("Loading order…", "جارٍ تحميل الطلب…")}</p>;
  if (order.isError || !order.data)
    return (
      <div role="alert">
        <p>
          {text(
            "Order not found or not accessible.",
            "الطلب غير موجود أو غير متاح.",
          )}
        </p>
        <button className={button} onClick={onBack}>
          {text("Back to orders", "العودة للطلبات")}
        </button>
      </div>
    );
  const o = order.data;
  const shippedEmail = o.emails.find((e) => e.kind === "shipped");
  const isShipped = o.status === "shipped" || o.status === "delivered";
  const notificationPending = isShipped && shippedEmail?.status !== "sent";
  const deliveredEmail = o.emails.find((e) => e.kind === "delivered");
  const receiptPending =
    o.status === "delivered" && deliveredEmail?.status !== "sent";

  return (
    <div className="space-y-6">
      <button
        className="inline-flex items-center gap-2 text-sm underline"
        onClick={onBack}
      >
        <ArrowLeft size={16} />
        {text("Back to orders", "العودة للطلبات")}
      </button>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className={`${panel} space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold">
              {o.order_number}
            </h2>
            <StatusBadge status={o.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {text("Placed", "تاريخ الطلب")}:{" "}
            {new Date(o.placed_at).toLocaleString()} ·{" "}
            {text("Customer language", "لغة العميل")}:{" "}
            {o.locale === "ar" ? "العربية" : "English"}
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 text-start">{text("Item", "المنتج")}</th>
                <th className="py-2 text-start">SKU</th>
                <th className="py-2 text-center">{text("Qty", "الكمية")}</th>
                <th className="py-2 text-end">{text("Unit", "الوحدة")}</th>
                <th className="py-2 text-end">{text("Total", "الإجمالي")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {o.items.map((item) => (
                <tr key={item.line_no}>
                  <td className="py-2">
                    {lang === "ar"
                      ? item.product_name_ar
                      : item.product_name_en}
                  </td>
                  <td className="py-2">{item.sku}</td>
                  <td className="py-2 text-center">{item.quantity}</td>
                  <td className="py-2 text-end">
                    <Money value={item.unit_price_lyd} />
                  </td>
                  <td className="py-2 text-end">
                    <Money value={item.line_total_lyd} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-end">
            {text("Products subtotal", "إجمالي المنتجات")}:{" "}
            <Money value={o.subtotal_lyd} />
          </p>
        </section>
        <aside className={`${panel} h-fit space-y-2 text-sm`}>
          <h3 className="mb-3 font-display text-xl font-bold">
            {text("Customer & delivery", "العميل والتوصيل")}
          </h3>
          <p className="font-semibold">{o.contact_name}</p>
          {o.company && <p>{o.company}</p>}
          <p>{o.contact_phone}</p>
          <p>{o.contact_email}</p>
          <p className="whitespace-pre-wrap">
            {o.delivery_city}
            {"\n"}
            {o.delivery_address}
          </p>
          {o.notes && (
            <p className="whitespace-pre-wrap border-t pt-2">{o.notes}</p>
          )}
        </aside>
      </div>

      <section className={`${panel} space-y-4`}>
        <h3 className="flex items-center gap-2 font-display text-xl font-bold">
          <Truck size={20} />
          {text("Shipping", "الشحن")}
        </h3>
        {result && <ShipFeedback result={result} />}
        {o.shipped_at ? (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <PackageCheck size={18} className="text-primary" />
              {text("Marked as shipped", "تم تحديده كمشحون")}:{" "}
              {o.shipped_at ? new Date(o.shipped_at).toLocaleString() : ""}
            </p>
            {o.shipping_carrier && (
              <p>
                {text("Carrier", "شركة الشحن")}: {o.shipping_carrier}
              </p>
            )}
            {o.tracking_number && (
              <p>
                {text("Tracking number", "رقم التتبع")}: {o.tracking_number}
              </p>
            )}
            <p>
              {text("Customer notification", "إشعار العميل")}:{" "}
              <strong>{emailStatusText(shippedEmail?.status, text)}</strong>
              {shippedEmail?.last_error && shippedEmail.status !== "sent"
                ? ` (${shippedEmail.last_error})`
                : ""}
            </p>
            {notificationPending && (
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  void ship({
                    carrier: o.shipping_carrier ?? "",
                    trackingNumber: o.tracking_number ?? "",
                    trackingUrl: o.tracking_url ?? "",
                  })
                }
              >
                {busy
                  ? text("Sending…", "جارٍ الإرسال…")
                  : text(
                      "Retry customer notification",
                      "إعادة إرسال إشعار العميل",
                    )}
              </button>
            )}
          </div>
        ) : o.status !== "placed" ? (
          <p className="text-sm text-muted-foreground">
            {text(
              "Not shipped: the order was cancelled.",
              "لم يُشحن: تم إلغاء الطلب.",
            )}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span>
                  {text("Carrier (optional)", "شركة الشحن (اختياري)")}
                </span>
                <input
                  className={input}
                  maxLength={80}
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>
                  {text("Tracking number (optional)", "رقم التتبع (اختياري)")}
                </span>
                <input
                  className={input}
                  maxLength={120}
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>
                  {text(
                    "Tracking link (optional, https)",
                    "رابط التتبع (اختياري، https)",
                  )}
                </span>
                <input
                  className={input}
                  type="url"
                  pattern="https://.*"
                  maxLength={500}
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                />
              </label>
            </div>
            {!confirming ? (
              <button
                className={button}
                disabled={
                  !!trackingUrl && !/^https:\/\/\S+$/.test(trackingUrl.trim())
                }
                onClick={() => setConfirming(true)}
              >
                {text(
                  "Mark as shipped & notify customer",
                  "تحديد كمشحون وإشعار العميل",
                )}
              </button>
            ) : (
              <div
                role="dialog"
                aria-modal="false"
                aria-label={text("Confirm shipment", "تأكيد الشحن")}
                className="space-y-3 border border-primary p-4"
              >
                <p className="font-semibold">
                  {text(
                    `Mark ${o.order_number} as shipped and email the customer that it is on its way?`,
                    `تحديد الطلب ${o.order_number} كمشحون وإرسال بريد للعميل بأنه في الطريق؟`,
                  )}
                </p>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={dispatched}
                    onChange={(e) => setDispatched(e.target.checked)}
                  />
                  {text(
                    "I confirm this order has physically left our premises.",
                    "أؤكد أن هذا الطلب غادر مستودعاتنا فعلياً.",
                  )}
                </label>
                <div className="flex gap-3">
                  <button
                    className={button}
                    disabled={!dispatched || busy}
                    onClick={() =>
                      void ship({
                        carrier,
                        trackingNumber: tracking,
                        trackingUrl: trackingUrl.trim(),
                      })
                    }
                  >
                    {busy
                      ? text("Saving…", "جارٍ الحفظ…")
                      : text("Confirm and notify", "تأكيد وإشعار")}
                  </button>
                  <button
                    className="underline"
                    disabled={busy}
                    onClick={() => {
                      setConfirming(false);
                      setDispatched(false);
                    }}
                  >
                    {text("Cancel", "إلغاء")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {isShipped && (
        <section className={`${panel} space-y-4`}>
          <h3 className="flex items-center gap-2 font-display text-xl font-bold">
            <Banknote size={20} />
            {text("Delivery & payment", "التسليم والدفع")}
          </h3>
          {deliverResult && <DeliverFeedback result={deliverResult} />}
          {o.status === "delivered" ? (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <PackageCheck size={18} className="text-primary" />
                {text("Delivered", "تم التسليم")}:{" "}
                {o.delivered_at
                  ? new Date(o.delivered_at).toLocaleString()
                  : ""}
              </p>
              <p>
                {text("Cash collected", "المبلغ المحصّل")}:{" "}
                <strong>
                  <Money value={o.amount_collected_lyd ?? o.total_lyd} />
                </strong>
                {o.paid_at ? ` · ${new Date(o.paid_at).toLocaleString()}` : ""}
              </p>
              {receiptPending && (
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => void deliver()}
                >
                  {busy
                    ? text("Sending…", "جارٍ الإرسال…")
                    : text(
                        "Retry delivery receipt email",
                        "إعادة إرسال بريد التسليم",
                      )}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <p>
                {text("Payment", "الدفع")}:{" "}
                {text(
                  "cash on delivery, amount to collect",
                  "نقداً عند الاستلام، المبلغ المطلوب",
                )}
                :{" "}
                <strong>
                  <Money value={o.total_lyd} />
                </strong>
              </p>
              {!confirmingDelivery ? (
                <button
                  className={button}
                  onClick={() => setConfirmingDelivery(true)}
                >
                  {text(
                    "Mark as delivered & payment collected",
                    "تحديد كمسلَّم وتم تحصيل الدفع",
                  )}
                </button>
              ) : (
                <div
                  role="dialog"
                  aria-modal="false"
                  aria-label={text("Confirm delivery", "تأكيد التسليم")}
                  className="space-y-3 border border-primary p-4"
                >
                  <p className="font-semibold">
                    {text(
                      `Record ${o.order_number} as delivered and paid? The customer receives a delivery receipt now and a satisfaction survey later.`,
                      `تسجيل الطلب ${o.order_number} كمسلَّم ومدفوع؟ سيتلقى العميل إيصال التسليم الآن واستبيان الرضا لاحقاً.`,
                    )}
                  </p>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={handedOver}
                      onChange={(e) => setHandedOver(e.target.checked)}
                    />
                    {text(
                      "I confirm the order was handed to the customer.",
                      "أؤكد أن الطلب سُلّم للعميل.",
                    )}
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={cashCollected}
                      onChange={(e) => setCashCollected(e.target.checked)}
                    />
                    <span>
                      {text(
                        "I confirm the full amount was collected in cash:",
                        "أؤكد تحصيل المبلغ كاملاً نقداً:",
                      )}{" "}
                      <Money value={o.total_lyd} />
                    </span>
                  </label>
                  <div className="flex gap-3">
                    <button
                      className={button}
                      disabled={!handedOver || !cashCollected || busy}
                      onClick={() => void deliver()}
                    >
                      {busy
                        ? text("Saving…", "جارٍ الحفظ…")
                        : text("Confirm delivery", "تأكيد التسليم")}
                    </button>
                    <button
                      className="underline"
                      disabled={busy}
                      onClick={() => {
                        setConfirmingDelivery(false);
                        setHandedOver(false);
                        setCashCollected(false);
                      }}
                    >
                      {text("Cancel", "إلغاء")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {o.status === "shipped" && <FailedDeliverySection api={api} order={o} />}
      {o.status !== "delivered" && <CancelSection api={api} order={o} />}
      {o.events.length > 0 && (
        <section className={`${panel} space-y-3`}>
          <h3 className="font-display text-xl font-bold">
            {text("Staff notes", "ملاحظات الفريق")}
          </h3>
          <ul className="divide-y text-sm">
            {o.events.map((event, index) => (
              <li key={index} className="py-2">
                <strong>
                  {event.kind === "cancelled"
                    ? text("Cancelled", "إلغاء")
                    : text("Failed delivery attempt", "محاولة تسليم فاشلة")}
                </strong>{" "}
                · {new Date(event.created_at).toLocaleString()}
                {event.note ? ` — ${event.note}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${panel} space-y-3`}>
        <h3 className="flex items-center gap-2 font-display text-xl font-bold">
          <Mail size={20} />
          {text("Customer emails", "رسائل العميل")}
        </h3>
        <ul
          className="divide-y text-sm"
          aria-label={text("Customer emails", "رسائل العميل")}
        >
          {(
            [
              "confirmation",
              "shipped",
              "delivery_failed",
              "delivered",
              "survey",
              "cancelled",
            ] as const
          )
            .filter(
              (kind) =>
                (kind !== "delivery_failed" && kind !== "cancelled") ||
                o.emails.some((e) => e.kind === kind),
            )
            .map((kind) => {
              const email = o.emails.find((e) => e.kind === kind);
              return (
                <li
                  key={kind}
                  className="flex flex-wrap justify-between gap-2 py-2"
                >
                  <span>{emailKindText(kind, text)}</span>
                  <span>
                    <strong>
                      {email
                        ? emailStatusText(email.status, text, email.send_after)
                        : text("Not scheduled", "غير مجدول")}
                    </strong>
                    {email?.last_error && email.status !== "sent"
                      ? ` (${email.last_error})`
                      : ""}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>
    </div>
  );
}

function emailKindText(
  kind: OrderEmailKind,
  text: (en: string, ar: string) => string,
) {
  switch (kind) {
    case "confirmation":
      return text("Order confirmation", "تأكيد الطلب");
    case "shipped":
      return text("Shipping notice", "إشعار الشحن");
    case "delivered":
      return text("Delivery receipt", "إيصال التسليم");
    case "survey":
      return text("Satisfaction survey", "استبيان الرضا");
    case "delivery_failed":
      return text("Failed delivery notice", "إشعار تعذّر التسليم");
    case "cancelled":
      return text("Cancellation notice", "إشعار الإلغاء");
  }
}

function emailStatusText(
  status: string | undefined,
  text: (en: string, ar: string) => string,
  sendAfter?: string,
) {
  if (
    status === "pending" &&
    sendAfter &&
    new Date(sendAfter).getTime() > Date.now()
  ) {
    const when = new Date(sendAfter).toLocaleString();
    return text(`Scheduled for ${when}`, `مجدول في ${when}`);
  }
  switch (status) {
    case "sent":
      return text("Sent", "تم الإرسال");
    case "failed":
      return text("Failed", "فشل");
    case "sending":
      return text("Sending", "قيد الإرسال");
    case "pending":
      return text("Not sent yet", "لم يُرسل بعد");
    default:
      return text("Unknown", "غير معروف");
  }
}

function ShipFeedback({ result }: { result: ShipResult }) {
  const text = useText();
  if (result.status !== "shipped") {
    const message =
      result.status === "not_authorized" ||
      result.status === "not_authenticated"
        ? text(
            "You are not authorized to ship orders.",
            "ليست لديك صلاحية شحن الطلبات.",
          )
        : result.status === "invalid_shipping"
          ? text(
              "Check the tracking details (links must start with https://).",
              "تحقق من بيانات التتبع (يجب أن يبدأ الرابط بـ https://).",
            )
          : text(
              "The order could not be updated. Nothing was changed; you can retry.",
              "تعذر تحديث الطلب. لم يتم تغيير شيء؛ يمكنك إعادة المحاولة.",
            );
    return (
      <p
        role="alert"
        className="border border-destructive p-3 text-sm text-destructive"
      >
        {message}
      </p>
    );
  }
  if (result.email === "sent" || result.email === "already_sent")
    return (
      <p
        role="status"
        className="border-s-4 border-primary bg-accent p-3 text-sm"
      >
        {text(
          "Order marked as shipped. The customer was notified.",
          "تم تحديد الطلب كمشحون وإشعار العميل.",
        )}
      </p>
    );
  return (
    <p
      role="alert"
      className="border border-destructive p-3 text-sm text-destructive"
    >
      {result.email === "not_configured"
        ? text(
            "Order marked as shipped, but email is not configured, so the customer was NOT notified.",
            "تم تحديد الطلب كمشحون، لكن البريد غير مُعد، لذلك لم يتم إشعار العميل.",
          )
        : text(
            "Order marked as shipped, but the customer notification FAILED. Retrying is safe: it will not change the order again or send duplicates.",
            "تم تحديد الطلب كمشحون، لكن فشل إشعار العميل. إعادة المحاولة آمنة ولن تكرر التغيير أو الرسالة.",
          )}
    </p>
  );
}

function DeliverFeedback({ result }: { result: ShipResult }) {
  const text = useText();
  if (result.status !== "delivered") {
    const message =
      result.status === "not_authorized" ||
      result.status === "not_authenticated"
        ? text(
            "You are not authorized to record deliveries.",
            "ليست لديك صلاحية تسجيل التسليم.",
          )
        : result.status === "order_not_shipped"
          ? text(
              "The order must be marked as shipped first.",
              "يجب تحديد الطلب كمشحون أولاً.",
            )
          : text(
              "The order could not be updated. Nothing was changed; you can retry.",
              "تعذر تحديث الطلب. لم يتم تغيير شيء؛ يمكنك إعادة المحاولة.",
            );
    return (
      <p
        role="alert"
        className="border border-destructive p-3 text-sm text-destructive"
      >
        {message}
      </p>
    );
  }
  if (result.email === "sent" || result.email === "already_sent")
    return (
      <p
        role="status"
        className="border-s-4 border-primary bg-accent p-3 text-sm"
      >
        {text(
          "Delivery and payment recorded. The customer received a receipt; the satisfaction survey is scheduled.",
          "تم تسجيل التسليم والدفع. تلقى العميل الإيصال، واستبيان الرضا مجدول.",
        )}
      </p>
    );
  return (
    <p
      role="alert"
      className="border border-destructive p-3 text-sm text-destructive"
    >
      {text(
        "Delivery and payment recorded, but the receipt email was NOT sent. Retrying is safe: it will not change the order again or send duplicates.",
        "تم تسجيل التسليم والدفع، لكن لم يُرسل بريد الإيصال. إعادة المحاولة آمنة ولن تكرر التغيير أو الرسالة.",
      )}
    </p>
  );
}

type OrderDetail = AdminOrderDetail;

function useOrderRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["admin"] });
}

function ActionFeedback({
  result,
  okStatus,
  okText,
}: {
  result: ShipResult;
  okStatus: string;
  okText: string;
}) {
  const text = useText();
  if (result.status !== okStatus) {
    const message =
      result.status === "not_authorized" ||
      result.status === "not_authenticated"
        ? text(
            "You are not authorized to change orders.",
            "ليست لديك صلاحية تعديل الطلبات.",
          )
        : result.status === "order_already_delivered"
          ? text(
              "A delivered order cannot be cancelled.",
              "لا يمكن إلغاء طلب تم تسليمه.",
            )
          : result.status === "note_required"
            ? text(
                "Please add a note explaining the reason.",
                "يرجى إضافة ملاحظة توضح السبب.",
              )
            : text(
                "The order could not be updated. Nothing was changed; you can retry.",
                "تعذر تحديث الطلب. لم يتم تغيير شيء؛ يمكنك إعادة المحاولة.",
              );
    return (
      <p
        role="alert"
        className="border border-destructive p-3 text-sm text-destructive"
      >
        {message}
      </p>
    );
  }
  if (result.email === "sent" || result.email === "already_sent")
    return (
      <p
        role="status"
        className="border-s-4 border-primary bg-accent p-3 text-sm"
      >
        {okText}
      </p>
    );
  return (
    <p
      role="alert"
      className="border border-destructive p-3 text-sm text-destructive"
    >
      {text(
        "Saved, but the customer email was NOT sent. Retrying is safe: it will not change the order again or send duplicates.",
        "تم الحفظ، لكن لم يُرسل بريد العميل. إعادة المحاولة آمنة ولن تكرر التغيير أو الرسالة.",
      )}
    </p>
  );
}

function FailedDeliverySection({
  api,
  order,
}: {
  api: AdminApi;
  order: OrderDetail;
}) {
  const text = useText();
  const refresh = useOrderRefresh();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ShipResult | null>(null);
  const noticeEmail = order.emails.find((e) => e.kind === "delivery_failed");

  async function submit(expectedAttempts: number, attemptNote: string) {
    setBusy(true);
    try {
      setResult(
        await api.failDelivery({
          orderId: order.id,
          expectedAttempts,
          note: attemptNote,
        }),
      );
    } catch {
      setResult({ status: "error" });
    } finally {
      setBusy(false);
      setOpen(false);
      setNote("");
      await refresh();
    }
  }

  return (
    <section className={`${panel} space-y-4 text-sm`}>
      <h3 className="font-display text-xl font-bold">
        {text("Failed delivery", "تعذّر التسليم")}
      </h3>
      {result && (
        <ActionFeedback
          result={result}
          okStatus="delivery_failed"
          okText={text(
            "Failed attempt recorded. The customer was told we will contact them to arrange a new delivery.",
            "تم تسجيل المحاولة الفاشلة. تم إبلاغ العميل بأننا سنتواصل معه لترتيب تسليم جديد.",
          )}
        />
      )}
      <p>
        {text("Failed delivery attempts", "محاولات التسليم الفاشلة")}:{" "}
        <strong>{order.delivery_attempts}</strong>
        {order.last_delivery_attempt_at
          ? ` · ${text("last", "آخرها")} ${new Date(order.last_delivery_attempt_at).toLocaleString()}`
          : ""}
      </p>
      {noticeEmail &&
        noticeEmail.status !== "sent" &&
        noticeEmail.attempts < 8 && (
          <button
            className={button}
            disabled={busy}
            onClick={() => void submit(order.delivery_attempts - 1, "")}
          >
            {text(
              "Retry failed delivery email",
              "إعادة إرسال بريد تعذّر التسليم",
            )}
          </button>
        )}
      {!open ? (
        <button className={button} onClick={() => setOpen(true)}>
          {text("Record failed delivery attempt", "تسجيل محاولة تسليم فاشلة")}
        </button>
      ) : (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={text("Failed delivery", "تعذّر التسليم")}
          className="space-y-3 border border-primary p-4"
        >
          <p className="font-semibold">
            {order.delivery_attempts === 0
              ? text(
                  `Record that ${order.order_number} could not be delivered? The customer is emailed that we will contact them to arrange a new delivery. The order stays shipped.`,
                  `تسجيل تعذّر تسليم الطلب ${order.order_number}؟ سيتلقى العميل بريداً بأننا سنتواصل معه لترتيب تسليم جديد. يبقى الطلب مشحوناً.`,
                )
              : text(
                  `Record another failed attempt for ${order.order_number}? The customer was already emailed after the first one.`,
                  `تسجيل محاولة فاشلة أخرى للطلب ${order.order_number}؟ تم إبلاغ العميل بعد المحاولة الأولى.`,
                )}
          </p>
          <label className="block space-y-1">
            <span>
              {text(
                "Staff note (optional, not shown to the customer)",
                "ملاحظة للفريق (اختيارية، لا تظهر للعميل)",
              )}
            </span>
            <textarea
              className={input}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="flex gap-3">
            <button
              className={button}
              disabled={busy}
              onClick={() => void submit(order.delivery_attempts, note)}
            >
              {busy
                ? text("Saving…", "جارٍ الحفظ…")
                : text("Record attempt", "تسجيل المحاولة")}
            </button>
            <button
              className="underline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {text("Cancel", "إلغاء")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function CancelSection({ api, order }: { api: AdminApi; order: OrderDetail }) {
  const text = useText();
  const refresh = useOrderRefresh();
  const shipped = order.status === "shipped";
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CancelReason>(
    order.delivery_attempts > 0 ? "delivery_failed" : "customer_request",
  );
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState<boolean | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ShipResult | null>(null);
  const cancelEmail = order.emails.find((e) => e.kind === "cancelled");
  const reasons: [CancelReason, string][] = [
    ["customer_request", text("Customer request", "طلب العميل")],
    ["delivery_failed", text("Delivery failed", "تعذّر التسليم")],
    ["out_of_stock", text("Out of stock", "نفاد المخزون")],
    ["other", text("Other (note required)", "أخرى (تلزم ملاحظة)")],
  ];
  const reasonText = (value: CancelReason | null) =>
    reasons.find(([key]) => key === value)?.[1] ?? "";

  async function submit(input: Parameters<AdminApi["cancel"]>[0]) {
    setBusy(true);
    try {
      setResult(await api.cancel(input));
    } catch {
      setResult({ status: "error" });
    } finally {
      setBusy(false);
      setOpen(false);
      setConfirmed(false);
      await refresh();
    }
  }

  if (order.status === "cancelled")
    return (
      <section className={`${panel} space-y-3 text-sm`}>
        <h3 className="flex items-center gap-2 font-display text-xl font-bold">
          <Ban size={20} />
          {text("Cancelled", "تم الإلغاء")}
        </h3>
        {result && (
          <ActionFeedback
            result={result}
            okStatus="cancelled"
            okText={text(
              "Order cancelled. The customer was notified.",
              "تم إلغاء الطلب وإشعار العميل.",
            )}
          />
        )}
        <p>
          {order.cancelled_at
            ? new Date(order.cancelled_at).toLocaleString()
            : ""}{" "}
          · {reasonText(order.cancel_reason)}
        </p>
        <p>
          {order.restocked
            ? text("Stock was put back.", "تمت إعادة المخزون.")
            : text(
                "Stock was not put back (goods not returned).",
                "لم تتم إعادة المخزون (لم تُرجع البضاعة).",
              )}
        </p>
        {cancelEmail &&
          cancelEmail.status !== "sent" &&
          cancelEmail.attempts < 8 && (
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                void submit({
                  orderId: order.id,
                  reason: order.cancel_reason ?? "other",
                  restock: order.restocked,
                  note: "",
                })
              }
            >
              {text("Retry cancellation email", "إعادة إرسال بريد الإلغاء")}
            </button>
          )}
      </section>
    );

  const valid =
    confirmed &&
    (!shipped || restock !== null) &&
    (reason !== "other" || note.trim().length > 0);
  return (
    <section className={`${panel} space-y-4 text-sm`}>
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <Ban size={20} />
        {text("Cancel order", "إلغاء الطلب")}
      </h3>
      {result && (
        <ActionFeedback
          result={result}
          okStatus="cancelled"
          okText={text(
            "Order cancelled. The customer was notified.",
            "تم إلغاء الطلب وإشعار العميل.",
          )}
        />
      )}
      {!open ? (
        <button
          className="border border-destructive px-4 py-2 font-semibold text-destructive"
          onClick={() => setOpen(true)}
        >
          {text("Cancel order…", "إلغاء الطلب…")}
        </button>
      ) : (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={text("Cancel order", "إلغاء الطلب")}
          className="space-y-3 border border-destructive p-4"
        >
          <p className="font-semibold">
            {shipped
              ? text(
                  `Cancel ${order.order_number}? It has already been shipped. The customer is emailed that the order is cancelled and that nothing was charged.`,
                  `إلغاء الطلب ${order.order_number}؟ تم شحنه بالفعل. سيتلقى العميل بريداً بالإلغاء وبأنه لم يتم تحصيل أي مبلغ.`,
                )
              : text(
                  `Cancel ${order.order_number}? Its reserved stock becomes available again and the customer is emailed.`,
                  `إلغاء الطلب ${order.order_number}؟ سيعود المخزون المحجوز متاحاً وسيتلقى العميل بريداً.`,
                )}
          </p>
          <label className="block space-y-1">
            <span>{text("Reason", "السبب")}</span>
            <select
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value as CancelReason)}
            >
              {reasons.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span>
              {reason === "other"
                ? text(
                    "Staff note (required, not shown to the customer)",
                    "ملاحظة للفريق (مطلوبة، لا تظهر للعميل)",
                  )
                : text(
                    "Staff note (optional, not shown to the customer)",
                    "ملاحظة للفريق (اختيارية، لا تظهر للعميل)",
                  )}
            </span>
            <textarea
              className={input}
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {shipped && (
            <fieldset className="space-y-1">
              <legend className="font-semibold">
                {text(
                  "Did the goods come back to the warehouse?",
                  "هل عادت البضاعة إلى المستودع؟",
                )}
              </legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="restock"
                  checked={restock === true}
                  onChange={() => setRestock(true)}
                />
                {text(
                  "Yes, put the items back in stock",
                  "نعم، أعد المنتجات إلى المخزون",
                )}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="restock"
                  checked={restock === false}
                  onChange={() => setRestock(false)}
                />
                {text("No, they are lost or damaged", "لا، فُقدت أو تلفت")}
              </label>
            </fieldset>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {text(
              "I confirm this order is cancelled. This cannot be undone.",
              "أؤكد إلغاء هذا الطلب. لا يمكن التراجع عن ذلك.",
            )}
          </label>
          <div className="flex gap-3">
            <button
              className="bg-destructive px-4 py-2 font-semibold text-destructive-foreground disabled:opacity-50"
              disabled={!valid || busy}
              onClick={() =>
                void submit({
                  orderId: order.id,
                  reason,
                  restock: shipped ? restock : null,
                  note,
                })
              }
            >
              {busy
                ? text("Saving…", "جارٍ الحفظ…")
                : text("Confirm cancellation", "تأكيد الإلغاء")}
            </button>
            <button
              className="underline"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setConfirmed(false);
              }}
            >
              {text("Keep order", "الإبقاء على الطلب")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

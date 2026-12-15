import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LockKeyhole, PackageCheck, Truck } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/features/auth/useAuth";
import {
  getOrderDetail,
  listAllOrders,
  shipOrder,
  type AdminOrderDetail,
  type AdminOrderRow,
  type ShipResult,
} from "@/features/orders/service";
import { useStore } from "@/features/store/state";
import { CatalogAdmin } from "@/features/admin/catalog/CatalogAdmin";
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
// orders only to active `admin` staff, public.mark_order_shipped() re-checks the role, and
// catalog writes are limited to active `admin` / `catalog_manager` staff by RLS, grants,
// adjust_stock() and Storage policies. The checks below only decide what to render.

/** Server calls used by the admin area; injectable for tests. */
export type AdminApi = {
  staffRole: (userId: string) => Promise<StaffRole | null>;
  listOrders: () => Promise<AdminOrderRow[]>;
  getOrder: (id: string) => Promise<AdminOrderDetail | null>;
  ship: (input: Parameters<typeof shipOrder>[1]) => Promise<ShipResult>;
};
const supabaseAdminApi = (client: SupabaseClient): AdminApi => ({
  staffRole: (userId) => fetchStaffRole(client, userId),
  listOrders: () => listAllOrders(client),
  getOrder: (id) => getOrderDetail(client, id),
  ship: (input) => shipOrder(client, input),
});

export function AdminPage({
  api,
  catalogApi,
}: { api?: AdminApi; catalogApi?: CatalogAdminApi } = {}) {
  const { client, user, loading } = useAuth();
  const text = useText();
  const adminApi = api ?? (client ? supabaseAdminApi(client) : null);
  const catalog =
    catalogApi ?? (client ? supabaseCatalogAdminApi(client) : null);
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
    body = <StaffArea role={access.data} api={adminApi} catalog={catalog} />;
  }
  return (
    <StoreShell title={title} trail={text("Admin", "الإدارة")}>
      {body}
    </StoreShell>
  );
}

/** Admins see Orders and Catalog; catalog managers see Catalog only (orders are admin-only in RLS). */
function StaffArea({
  role,
  api,
  catalog,
}: {
  role: StaffRole;
  api: AdminApi;
  catalog: CatalogAdminApi;
}) {
  const text = useText();
  const [tab, setTab] = useState<"orders" | "catalog">(
    role === "admin" ? "orders" : "catalog",
  );
  const tabs =
    role === "admin"
      ? ([
          ["orders", text("Orders", "الطلبات")],
          ["catalog", text("Catalog", "الكتالوج")],
        ] as const)
      : ([["catalog", text("Catalog", "الكتالوج")]] as const);
  const active = role === "admin" ? tab : "catalog";
  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={text("Administration sections", "أقسام الإدارة")}
        className="flex gap-2 border-b"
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

function StatusBadge({ status }: { status: "placed" | "shipped" }) {
  const text = useText();
  return (
    <span
      className={`border px-2 py-1 text-xs font-bold ${status === "shipped" ? "border-primary text-primary" : ""}`}
    >
      {status === "shipped"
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
  const notificationPending =
    o.status === "shipped" && shippedEmail?.status !== "sent";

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
        {o.status === "shipped" ? (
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
    </div>
  );
}

function emailStatusText(
  status: string | undefined,
  text: (en: string, ar: string) => string,
) {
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

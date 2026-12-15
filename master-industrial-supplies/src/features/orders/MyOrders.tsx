import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/useAuth";
import { Money, useText } from "@/features/store/ui";
import { listMyOrders } from "./service";

/** The signed-in customer's own orders (row level security returns only theirs). */
export function MyOrders() {
  const { client, user } = useAuth();
  const text = useText();
  const orders = useQuery({
    queryKey: ["my-orders", user?.id],
    queryFn: () => listMyOrders(client!, user!.id),
    enabled: !!client && !!user,
  });
  if (!client || !user) return null;
  return (
    <section aria-labelledby="my-orders" className="border-t pt-5">
      <h3 id="my-orders" className="mb-3 font-display text-xl font-bold">
        {text("My orders", "طلباتي")}
      </h3>
      {orders.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {text("Loading orders…", "جارٍ تحميل الطلبات…")}
        </p>
      ) : orders.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {text("Couldn't load your orders.", "تعذر تحميل طلباتك.")}
        </p>
      ) : !orders.data.length ? (
        <p className="text-sm text-muted-foreground">
          {text("You have no orders yet.", "لا توجد طلبات بعد.")}
        </p>
      ) : (
        <ul className="divide-y border text-sm">
          {orders.data.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap justify-between gap-3 p-3"
            >
              <span className="font-semibold">{order.order_number}</span>
              <span>{new Date(order.placed_at).toLocaleDateString()}</span>
              <span>
                {order.status === "cancelled"
                  ? text("Cancelled", "ملغى")
                  : order.status === "delivered"
                    ? text("Delivered", "تم التسليم")
                    : order.status === "shipped"
                      ? text("Shipped", "تم الشحن")
                      : text("Received", "تم الاستلام")}
              </span>
              <span>
                {order.status === "cancelled"
                  ? text("Nothing charged", "لم يُحصّل أي مبلغ")
                  : order.payment_status === "paid"
                    ? text("Paid", "مدفوع")
                    : text("Pay on delivery", "الدفع عند الاستلام")}
              </span>
              <Money value={order.total_lyd} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

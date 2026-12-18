import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useContext } from "react";
import { AuthContext } from "@/features/auth/context";
import { useText } from "@/features/store/ui";
import { supabaseMarketingApi, type MarketingApi } from "./service";

/**
 * "Send me occasional emails about new products" for a signed-in customer (account page and
 * checkout). Saved as soon as it changes. Order and delivery emails are never affected.
 */
export function MarketingPreference({
  source,
  api,
}: {
  source: "account" | "checkout";
  api?: MarketingApi;
}) {
  const auth = useContext(AuthContext);
  const client = auth?.client ?? null;
  const user = auth?.user ?? null;
  const text = useText();
  const queryClient = useQueryClient();
  const marketing = api ?? (client ? supabaseMarketingApi(client) : null);
  const key = ["marketing-preference", user?.id];
  const preference = useQuery({
    queryKey: key,
    queryFn: () => marketing!.get(),
    enabled: !!marketing && !!user,
  });
  const save = useMutation({
    mutationFn: (subscribed: boolean) => marketing!.set(subscribed, source),
    onSuccess: (_data, subscribed) => queryClient.setQueryData(key, subscribed),
  });
  if (!marketing || !user || preference.isPending || preference.isError)
    return null;
  const checked = save.isPending ? save.variables : preference.data;
  return (
    <div className="space-y-1 text-sm">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4"
          checked={checked}
          disabled={save.isPending}
          onChange={(event) => save.mutate(event.target.checked)}
        />
        <span>
          {text(
            "Send me occasional emails about new products and services. You can unsubscribe at any time.",
            "أرسلوا لي من حين لآخر رسائل عن المنتجات والخدمات الجديدة. يمكنني إلغاء الاشتراك في أي وقت.",
          )}
          {source === "account" && (
            <span className="block text-xs text-muted-foreground">
              {text(
                "Order and delivery emails are always sent.",
                "رسائل الطلبات والتوصيل تُرسل دائماً.",
              )}
            </span>
          )}
        </span>
      </label>
      {save.isError && (
        <p role="alert" className="text-xs text-destructive">
          {text(
            "Your choice was not saved. Please try again.",
            "لم يتم حفظ اختيارك. يرجى المحاولة مجدداً.",
          )}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-xs text-muted-foreground">
          {text("Saved.", "تم الحفظ.")}
        </p>
      )}
    </div>
  );
}

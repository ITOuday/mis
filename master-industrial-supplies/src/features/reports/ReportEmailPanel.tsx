import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { button, input, panel, useText } from "@/features/store/ui";
import { parseRecipients, type ReportEmailApi } from "./service";

/**
 * Monthly report email: on the 1st of each month (after 08:00 Libya time) last month's report is
 * emailed to these addresses. Saved in the database; "Send last month's report now" sends one
 * within the hour.
 */
export function ReportEmailPanel({ api }: { api: ReportEmailApi }) {
  const text = useText();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["admin", "report-email"],
    queryFn: () => api.settings(),
  });
  const [draft, setDraft] = useState<{
    enabled: boolean;
    recipients: string;
  } | null>(null);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "report-email"] });
  const save = useMutation({
    mutationFn: (d: { enabled: boolean; recipients: string }) =>
      api.save(d.enabled, parseRecipients(d.recipients)),
    onSuccess: () => {
      setDraft(null);
      void refresh();
    },
  });
  const sendNow = useMutation({
    mutationFn: () => api.sendNow(),
    onSettled: refresh,
  });
  if (settings.isPending || settings.isError) return null;
  const current = draft ?? {
    enabled: settings.data.enabled,
    recipients: settings.data.recipients.join(", "),
  };
  const errorText = (e: unknown) => {
    const m = e instanceof Error ? e.message : "";
    if (m === "recipients_required")
      return text(
        "Add at least one email address.",
        "أضف عنوان بريد واحداً على الأقل.",
      );
    if (m === "invalid_recipients")
      return text(
        "Check the addresses (up to 5).",
        "تحقق من العناوين (حتى 5).",
      );
    if (m === "too_many_requests")
      return text(
        "Already sent 3 times this hour. Try later.",
        "أُرسل 3 مرات خلال هذه الساعة. حاول لاحقاً.",
      );
    return text(
      "Not saved. Please try again.",
      "لم يتم الحفظ. يرجى المحاولة مجدداً.",
    );
  };
  const statusLabel = {
    pending: text(
      "Waiting (goes out within the hour)",
      "بالانتظار (يُرسل خلال ساعة)",
    ),
    sending: text("Sending", "قيد الإرسال"),
    sent: text("Sent", "أُرسل"),
    failed: text("Failed (will retry)", "فشل (ستُعاد المحاولة)"),
  };
  return (
    <details className={`${panel} text-sm`}>
      <summary className="cursor-pointer font-semibold">
        {text("Monthly report email", "التقرير الشهري بالبريد")}:{" "}
        {settings.data.enabled
          ? text(
              `ON — to ${settings.data.recipients.join(", ")}`,
              `مفعّل — إلى ${settings.data.recipients.join(", ")}`,
            )
          : text("OFF", "متوقف")}
      </summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(current);
        }}
      >
        <p className="text-muted-foreground">
          {text(
            "On the 1st of each month (after 08:00 Libya time), last month's report is emailed to these addresses.",
            "في اليوم الأول من كل شهر (بعد الساعة 08:00 بتوقيت ليبيا) يُرسل تقرير الشهر الماضي إلى هذه العناوين.",
          )}
        </p>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={current.enabled}
            onChange={(e) =>
              setDraft({ ...current, enabled: e.target.checked })
            }
          />
          {text("Send the monthly report", "إرسال التقرير الشهري")}
        </label>
        <label className="block space-y-2">
          <span>
            {text(
              "Email addresses (up to 5, separated by commas)",
              "عناوين البريد (حتى 5، مفصولة بفواصل)",
            )}
          </span>
          <input
            className={input}
            value={current.recipients}
            maxLength={1300}
            onChange={(e) =>
              setDraft({ ...current, recipients: e.target.value })
            }
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className={button}
            disabled={save.isPending || !draft}
          >
            {text("Save", "حفظ")}
          </button>
          <button
            type="button"
            className="border px-4 py-2 font-semibold disabled:opacity-50"
            disabled={
              sendNow.isPending ||
              !!draft ||
              settings.data.recipients.length === 0
            }
            onClick={() => sendNow.mutate()}
          >
            {text(
              "Send last month's report now",
              "أرسل تقرير الشهر الماضي الآن",
            )}
          </button>
        </div>
        {save.isError && (
          <p role="alert" className="text-destructive">
            {errorText(save.error)}
          </p>
        )}
        {sendNow.isError && (
          <p role="alert" className="text-destructive">
            {errorText(sendNow.error)}
          </p>
        )}
        {sendNow.isSuccess && (
          <p role="status">
            {text(
              "Queued: it will arrive within the hour.",
              "تمت الجدولة: سيصل خلال ساعة.",
            )}
          </p>
        )}
      </form>
      {settings.data.recent.length > 0 && (
        <ul className="mt-4 divide-y border">
          {settings.data.recent.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 p-2">
              <span>
                {r.period_start.slice(0, 7)}
                {r.manual ? text(" (sent on request)", " (عند الطلب)") : ""}
              </span>
              <span className="text-end">
                {statusLabel[r.status]}
                <span className="block text-xs text-muted-foreground">
                  {new Date(r.sent_at ?? r.created_at).toLocaleString()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

import { useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { AuthContext } from "@/features/auth/context";
import { useStore } from "@/features/store/state";
import { StoreShell, button, panel, useText } from "@/features/store/ui";
import {
  supabaseUnsubscribeApi,
  type UnsubscribeApi,
  type UnsubscribeState,
} from "./service";

// One-click unsubscribe from marketing emails (the win-back email). Opening the link from the
// email is enough: no sign-in, the unguessable token in the link is the proof. Order and delivery
// emails are not affected. An "undo" button re-subscribes with the same token.

const tokenPattern = /^[0-9a-f]{64}$/;

export function UnsubscribePage({
  token,
  api,
}: {
  token: string | undefined;
  api?: UnsubscribeApi;
}) {
  const auth = useContext(AuthContext);
  const { setLang } = useStore();
  const text = useText();
  const unsubscribeApi =
    api ?? (auth?.client ? supabaseUnsubscribeApi(auth.client) : null);
  const valid = !!token && tokenPattern.test(token);
  const [result, setResult] = useState<UnsubscribeState | "error" | null>(null);
  const [undo, setUndo] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !valid || !unsubscribeApi) return;
    started.current = true;
    unsubscribeApi
      .unsubscribe(token!)
      .then((state) => {
        setResult(state);
        if (state.state !== "not_found") setLang(state.locale);
      })
      .catch(() => setResult("error"));
  }, [valid, unsubscribeApi, token, setLang, attempt]);

  async function resubscribe() {
    if (!unsubscribeApi || !token) return;
    setUndo("busy");
    try {
      setUndo((await unsubscribeApi.resubscribe(token)) ? "done" : "error");
    } catch {
      setUndo("error");
    }
  }

  const title = text("Email preferences", "تفضيلات البريد");
  let body: React.ReactNode;
  if (
    !valid ||
    (result !== null && result !== "error" && result.state === "not_found")
  ) {
    body = (
      <div role="alert" className={`${panel} mx-auto max-w-xl text-center`}>
        <h2 className="font-display text-2xl font-bold">
          {text("This link is not valid", "هذا الرابط غير صالح")}
        </h2>
        <p className="mt-3 text-muted-foreground">
          {text(
            "Please use the unsubscribe link from our email, or reply to that email and we will remove you.",
            "يرجى استخدام رابط إلغاء الاشتراك من رسالتنا، أو الرد على تلك الرسالة وسنقوم بإزالتك.",
          )}
        </p>
      </div>
    );
  } else if (!unsubscribeApi || result === "error") {
    body = (
      <div role="alert" className={`${panel} mx-auto max-w-xl text-center`}>
        <p>
          {text(
            "Something went wrong. Please try again, or reply to our email and we will remove you.",
            "حدث خطأ. يرجى المحاولة مجدداً، أو الرد على رسالتنا وسنقوم بإزالتك.",
          )}
        </p>
        {unsubscribeApi && (
          <button
            className={`${button} mt-4`}
            onClick={() => {
              started.current = false;
              setResult(null);
              setAttempt((n) => n + 1);
            }}
          >
            {text("Try again", "حاول مجدداً")}
          </button>
        )}
      </div>
    );
  } else if (result === null) {
    body = (
      <p role="status">{text("Unsubscribing…", "جارٍ إلغاء الاشتراك…")}</p>
    );
  } else if (undo === "done") {
    body = (
      <div role="status" className={`${panel} mx-auto max-w-xl text-center`}>
        <CheckCircle2 size={48} className="mx-auto text-primary" />
        <h2 className="mt-4 font-display text-2xl font-bold">
          {text("You're subscribed again", "تمت إعادة اشتراكك")}
        </h2>
      </div>
    );
  } else {
    body = (
      <div role="status" className={`${panel} mx-auto max-w-xl text-center`}>
        <CheckCircle2 size={48} className="mx-auto text-primary" />
        <h2 className="mt-4 font-display text-2xl font-bold">
          {text("You're unsubscribed", "تم إلغاء اشتراكك")}
        </h2>
        <p className="mt-3 text-muted-foreground">
          {text(
            `${result.email} will no longer receive news emails from Master Industrial Supplies. Order and delivery emails are not affected.`,
            `لن يتلقى ${result.email} بعد الآن رسائل الأخبار من Master Industrial Supplies. لا يؤثر ذلك على رسائل الطلبات والتوصيل.`,
          )}
        </p>
        <button
          className="mt-5 text-sm font-semibold text-primary underline disabled:opacity-50"
          disabled={undo === "busy"}
          onClick={() => void resubscribe()}
        >
          {text("Undo — keep me subscribed", "تراجع — أبقني مشتركاً")}
        </button>
        {undo === "error" && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {text("Please try again.", "يرجى المحاولة مجدداً.")}
          </p>
        )}
      </div>
    );
  }
  return (
    <StoreShell title={title} trail={title}>
      {body}
    </StoreShell>
  );
}

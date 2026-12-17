import { useContext, useEffect, useRef } from "react";
import { AuthContext } from "@/features/auth/context";
import { accountLang } from "./lang";
import { useStore } from "./state";

/**
 * Keeps a signed-in customer's preferred language in their account (Supabase user metadata
 * `preferred_lang`), so it follows them to other devices. On sign-in the saved choice is applied;
 * with none saved yet, the current language is saved. Later changes are saved too.
 */
export function LanguageAccountSync() {
  const auth = useContext(AuthContext);
  const { lang, setLang } = useStore();
  const user = auth?.user ?? null;
  const client = auth?.client ?? null;
  const syncedUser = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !client) {
      syncedUser.current = null;
      return;
    }
    const saved = accountLang(user.user_metadata);
    if (syncedUser.current !== user.id) {
      syncedUser.current = user.id;
      if (saved) {
        if (saved !== lang) setLang(saved);
        return;
      }
    }
    if (saved === lang) return;
    void client.auth
      .updateUser({ data: { preferred_lang: lang } })
      .catch(() => undefined);
    // Runs when the user or the language changes; the saved value is read from `user`.
  }, [user, client, lang, setLang]);

  return null;
}

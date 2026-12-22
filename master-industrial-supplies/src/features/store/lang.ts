import type { Lang } from "./catalog";

// The visitor's preferred language. It lives in a cookie so the server renders the page in the
// right language from the first byte (no English flash, no hydration mismatch). The older
// localStorage copy is still read once to migrate earlier visitors.

export const LANG_COOKIE = "mis-lang";
/** Language for visitors who have not chosen one yet. */
export const DEFAULT_LANG: Lang = "ar";
const ONE_YEAR = 60 * 60 * 24 * 365;

export function parseLang(value: unknown): Lang | null {
  return value === "ar" || value === "en" ? value : null;
}

/** The language stored in a `document.cookie` style string, if any. */
export function readLangCookie(cookies: string): Lang | null {
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LANG_COOKIE) return parseLang(rest.join("="));
  }
  return null;
}

/** The cookie string that remembers a language for a year on this site. */
export function langCookie(lang: Lang) {
  return `${LANG_COOKIE}=${lang}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax`;
}

/** Saves the choice in the cookie (read by the server) and localStorage. */
export function rememberLang(lang: Lang) {
  try {
    document.cookie = langCookie(lang);
  } catch {
    /* Cookies blocked: the choice lasts for this visit only. */
  }
  try {
    localStorage.setItem(LANG_COOKIE, lang);
  } catch {
    /* Storage is optional. */
  }
}

/** The language a signed-in customer saved in their account, if any. */
export function accountLang(metadata: unknown): Lang | null {
  if (!metadata || typeof metadata !== "object") return null;
  return parseLang((metadata as Record<string, unknown>)["preferred_lang"]);
}

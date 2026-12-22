import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { DEFAULT_LANG, LANG_COOKIE, parseLang, readLangCookie } from "./lang";

/**
 * The language to render: the visitor's cookie, read on the server for the first page and in
 * the browser on later navigations. Arabic when none was chosen yet (owner, 2026-12-22: most
 * customers are in Libya).
 */
export const getPreferredLang = createIsomorphicFn()
  .server(() => parseLang(getCookie(LANG_COOKIE)) ?? DEFAULT_LANG)
  .client(() => readLangCookie(document.cookie) ?? DEFAULT_LANG);

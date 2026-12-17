import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { LANG_COOKIE, parseLang, readLangCookie } from "./lang";

/**
 * The language to render: the visitor's cookie, read on the server for the first page and in
 * the browser on later navigations. English when none was chosen yet.
 */
export const getPreferredLang = createIsomorphicFn()
  .server(() => parseLang(getCookie(LANG_COOKIE)) ?? "en")
  .client(() => readLangCookie(document.cookie) ?? "en");

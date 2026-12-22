import { createContext, useContext } from "react";

// Launch gate. Until the shop opens, the public sees only the pre-launch page (/join) and the
// pages it needs (privacy, terms, email links, staff sign-in); signed-in staff see everything.
// This only decides what the website shows: data stays protected by the database rules.
//
// Open the shop: set the Vercel environment variable VITE_SITE_LAUNCHED=true (Production) and
// redeploy. Without it (or with any other value) the gate is on.

export const SITE_LAUNCHED = import.meta.env["VITE_SITE_LAUNCHED"] === "true";

/** Where the public is sent before launch. */
export const PRELAUNCH_PATH = "/join";

/** Pages anyone may open before launch. */
const openPaths = [
  PRELAUNCH_PATH,
  "/privacy",
  "/terms",
  "/unsubscribe", // link in marketing emails
  "/survey", // link in order emails
  "/account", // staff sign-in, email confirmation and password reset
  "/admin", // shows its own staff sign-in
];

export function isOpenBeforeLaunch(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return openPaths.some((p) => path === p || path.startsWith(`${p}/`));
}

/** True while the visitor should see the reduced pre-launch header and footer. */
export const LaunchRestrictedContext = createContext(false);

export function useLaunchRestricted() {
  return useContext(LaunchRestrictedContext);
}

// Vercel Web Analytics: cookie-free, aggregated page views (pages, referrers, countries, devices).
// Before an event leaves the browser:
//   * staff pages (/admin) are not counted;
//   * private tokens (the survey and unsubscribe links) are removed from the address.

type AnalyticsEvent = { url: string };

const PRIVATE_PARAMS = ["token"];

export function analyticsBeforeSend<T extends AnalyticsEvent>(
  event: T,
): T | null {
  let url: URL;
  try {
    url = new URL(event.url);
  } catch {
    return null;
  }
  if (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))
    return null;
  for (const name of PRIVATE_PARAMS) url.searchParams.delete(name);
  return { ...event, url: url.toString() };
}

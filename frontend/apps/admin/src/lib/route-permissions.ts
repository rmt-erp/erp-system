/**
 * Maps route prefixes to the permission required to open them.
 * Shared by the edge proxy (src/proxy.ts) and the client-side RouteGuard so the
 * two can never drift apart. Uses startsWith — '/settings' covers
 * '/settings/fiscal-years', etc.
 */
export const ROUTE_PERMISSIONS: Record<string, string> = {
  "/settings": "settings.view",
  "/finance": "finance.view",
  "/reports": "reports.view",
  "/vendors": "vendors.view",
  "/crm": "crm.leads.view",
  "/sales": "crm.leads.view",
  "/bookings": "bookings.view",
  "/guides": "guides.view",
  "/documents": "documents.view",
  "/operations": "operations.view",
};

export function requiredPermissionForPath(pathname: string): string | null {
  const match = Object.entries(ROUTE_PERMISSIONS).find(([route]) =>
    pathname.startsWith(route),
  );
  return match ? match[1] : null;
}

/**
 * Only allow same-site relative paths as post-login redirect targets.
 * `callbackUrl` comes from the query string, so without this a link such as
 * /login?callbackUrl=https://evil.example (or //evil.example) would send a user
 * to an attacker's site right after they typed their real password (open
 * redirect / phishing).
 */
export function safeCallbackUrl(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw) return fallback;
  let value = raw;
  try {
    // callbackUrl was historically encoded twice (encodeURI + searchParams.set)
    value = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.startsWith("/login")) return fallback;
  return value;
}

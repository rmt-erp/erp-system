/**
 * Maps route prefixes to the permission required to open them.
 * Shared by the edge proxy (src/proxy.ts) and the client-side RouteGuard so the
 * two can never drift apart. Uses startsWith — '/settings' covers
 * '/settings/fiscal-years', etc.
 */
export const ROUTE_PERMISSIONS: Record<string, string> = {
  "/dashboard": "dashboard.view",
  "/settings": "settings.view",
  "/finance": "finance.view",
  "/reports": "reports.view",
  "/vendors": "vendors.view",
  "/itinerary": "itinerary.view",
  "/crm": "crm.leads.view",
  "/sales": "crm.leads.view",
  "/bookings": "bookings.view",
  "/extra-sales": "bookings.view",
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

// ── Landing page after login ────────────────────────────────────────────────
export const MAIN_DASHBOARD_PATH = "/dashboard";
export const DEPARTMENT_DASHBOARD_PATH = "/department-dashboard";
export const MAIN_DASHBOARD_PERMISSION = "dashboard.view";

export const ACCOUNTS_DASHBOARD_PATH = "/accounts-dashboard";

type DepartmentLike = { code?: string | null; name?: string | null } | null | undefined;
const looseKey = (v: string | null | undefined) => (v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isAdminRole = (roles: string[] | null | undefined) =>
  (roles ?? []).some((r) => ["superadmin", "superadministrator", "admin", "administrator"].includes(looseKey(r)));
/** "Account" / "Accounts" / "Accounting" / "Finance & Accounts". Mirrors accounts-dashboard.controller.ts. */
const isAccountsDepartment = (d: DepartmentLike) => [d?.code, d?.name].some((v) => looseKey(v).includes("account"));

/** Super Admin, Admin and the Accounts department. */
export function canViewAccountsDashboard(roles: string[] | null | undefined, department: DepartmentLike): boolean {
  return isAdminRole(roles) || isAccountsDepartment(department);
}

/** True for /dashboard and /dashboard/... (NOT /department-dashboard). */
export function isMainDashboardPath(pathname: string): boolean {
  return pathname === MAIN_DASHBOARD_PATH || pathname.startsWith(MAIN_DASHBOARD_PATH + "/");
}

/**
 * Where a user should land by default: the main dashboard if they hold
 * `dashboard.view` (super admins always do), otherwise the department
 * dashboard. Pure function so it works in the edge proxy, server components
 * and client components alike.
 */
export function defaultLandingPath(
  roles: string[] | null | undefined,
  permissions: string[] | null | undefined,
  department?: DepartmentLike,
): string {
  // Accounts staff start on their own dashboard. Admins keep the main one.
  if (!isAdminRole(roles) && isAccountsDepartment(department)) return ACCOUNTS_DASHBOARD_PATH;
  const isSuperAdmin = (roles ?? []).some(
    (r) => (r ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === "superadmin",
  );
  if (isSuperAdmin || (permissions ?? []).includes(MAIN_DASHBOARD_PERMISSION)) {
    return MAIN_DASHBOARD_PATH;
  }
  return DEPARTMENT_DASHBOARD_PATH;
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
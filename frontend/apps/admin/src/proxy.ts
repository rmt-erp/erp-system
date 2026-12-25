import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { defaultLandingPath, isMainDashboardPath, ACCOUNTS_DASHBOARD_PATH, canViewAccountsDashboard } from "@/lib/route-permissions";

/**
 * Maps route prefixes to the permission required to access them.
 * Uses startsWith — so '/settings' covers '/settings/fiscal-years', etc.
 */
const ROUTE_PERMISSIONS: Record<string, string> = {
  "/dashboard": "dashboard.view",
  "/settings": "settings.view",
  "/finance": "finance.view",
  "/reports": "reports.view",
  "/vendors": "vendors.view",
  "/itinerary": "itinerary.view",
  "/crm": "crm.leads.view",
  "/sales": "crm.leads.view",
  "/bookings": "bookings.view",
  "/guides": "guides.view",
  "/documents": "documents.view",
  "/operations": "operations.view",
};

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/reset-password", "/register"];

// Role names can come back from the API as "super_admin", "Super Admin",
// "super-admin", "SuperAdmin", etc. depending on how the role was created/
// displayed. Normalising (lower-case, strip everything but a-z0-9) before
// comparing means the bypass below can't silently miss a real super admin
// just because their role name isn't spelled exactly "super_admin".
// Mirrors backend/libs/auth/src/utils/role-access.ts#normalizeRoleName.
function normalizeRoleName(name: string | null | undefined): string {
  return (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isSuperAdminRole(roles: string[]): boolean {
  return roles.some((r) => normalizeRoleName(r) === "superadmin");
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublic = PUBLIC_ROUTES.some((r) => pathname.startsWith(r));
  const token = request.cookies.get("token")?.value;

  // ── No token → redirect to login ──────────────────────────────
  if (!isPublic && !pathname.startsWith("/_next") && !pathname.includes(".")) {
    if (!token) {
      const url = new URL("/login", request.url);
      url.searchParams.set("callbackUrl", encodeURI(pathname));
      return NextResponse.redirect(url);
    }
  }

  // ── Already logged in + public route → go to dashboard ────────
  // Exception: /reset-password must stay reachable even for a logged-in
  // user — e.g. an admin reset someone's password while that person still
  // has a valid session open on another tab/device; they still need to be
  // able to follow the emailed link and set a new password.
  if (isPublic && token && !pathname.startsWith("/reset-password")) {
    // Land on the main dashboard only if the user may see it; otherwise on
    // their department dashboard.
    let landing = "/dashboard";
    try {
      const authCookie = request.cookies.get("auth-store")?.value;
      if (authCookie) {
        const { state } = JSON.parse(decodeURIComponent(authCookie));
        landing = defaultLandingPath(state?.user?.roles, state?.user?.permissions, state?.user?.department);
      }
    } catch {
      /* unreadable cookie → fall back to /dashboard; the guard below handles it */
    }
    return NextResponse.redirect(new URL(landing, request.url));
  }

  // ── Accounts dashboard: Super Admin / Admin / Accounts department only ──
  if (token && pathname.startsWith(ACCOUNTS_DASHBOARD_PATH)) {
    try {
      const raw = request.cookies.get("auth-store")?.value;
      const user = raw ? JSON.parse(decodeURIComponent(raw))?.state?.user : null;
      if (user && !canViewAccountsDashboard(user.roles, user.department)) {
        return NextResponse.redirect(new URL("/403", request.url));
      }
    } catch {
      /* unreadable cookie → the page and the API still check */
    }
  }

  // ── Permission check for protected modules ─────────────────────
  if (token) {
    const matched = Object.entries(ROUTE_PERMISSIONS).find(([route]) =>
      pathname.startsWith(route),
    );

    if (matched) {
      const requiredPermission = matched[1];

      try {
        const authCookie = request.cookies.get("auth-store")?.value;

        // No auth-store yet (still hydrating) → allow through, let client handle it
        if (!authCookie) return NextResponse.next();

        const { state } = JSON.parse(decodeURIComponent(authCookie));
        const roles: string[] = state?.user?.roles ?? [];
        const permissions: string[] = state?.user?.permissions ?? [];

        if (isSuperAdminRole(roles)) return NextResponse.next();

        if (!permissions.includes(requiredPermission)) {
          // No main-dashboard access → department dashboard, not a 403 page.
          const target = isMainDashboardPath(pathname)
            ? defaultLandingPath(roles, permissions, state?.user?.department)
            : "/403";
          return NextResponse.redirect(new URL(target, request.url));
        }
      } catch {
        return NextResponse.next();
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
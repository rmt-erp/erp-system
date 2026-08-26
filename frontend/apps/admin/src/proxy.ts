import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Maps route prefixes to the permission required to access them.
 * Uses startsWith — so '/settings' covers '/settings/fiscal-years', etc.
 */
const ROUTE_PERMISSIONS: Record<string, string> = {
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

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/reset-password", "/register"];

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
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // ── Permission check for protected modules ─────────────────────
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
        if (!authCookie) return NextResponse.next(); // ← was redirecting to /login

        const { state } = JSON.parse(decodeURIComponent(authCookie));
        const roles: string[] = state?.user?.roles ?? [];
        const permissions: string[] = state?.user?.permissions ?? [];

        if (roles.includes("super_admin")) return NextResponse.next();

        if (!permissions.includes(requiredPermission)) {
          return NextResponse.redirect(new URL("/403", request.url));
        }
      } catch {
        return NextResponse.next(); // ← was redirecting to /login
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
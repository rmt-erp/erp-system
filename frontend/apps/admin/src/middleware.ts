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

const PUBLIC_ROUTES = ["/login", "/forgot-password", "/register"];

export function middleware(request: NextRequest) {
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
  if (isPublic && token) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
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

        // No auth-store cookie means store was never hydrated → re-login
        if (!authCookie) {
          return NextResponse.redirect(new URL("/login", request.url));
        }

        const { state } = JSON.parse(decodeURIComponent(authCookie));
        const roles: string[] = state?.user?.roles ?? [];
        const permissions: string[] = state?.user?.permissions ?? [];

        // super_admin bypasses all permission checks
        if (roles.includes("super_admin")) return NextResponse.next();

        if (!permissions.includes(requiredPermission)) {
          return NextResponse.redirect(new URL("/403", request.url));
        }
      } catch {
        return NextResponse.redirect(new URL("/login", request.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};

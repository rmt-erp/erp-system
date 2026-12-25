"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import {
  requiredPermissionForPath,
  isMainDashboardPath,
  defaultLandingPath,
} from "@/lib/route-permissions";

/**
 * Client-side counterpart of the edge proxy's route→permission check.
 *
 * The full permission list can no longer travel in a cookie (it exceeded the
 * browser's 4 KB cookie limit for admin roles), so the edge can't decide for
 * roles other than super_admin. This runs once the store has hydrated and
 * sends users without the needed permission to /403. Rendering is not blocked:
 * the API rejects unauthorised calls anyway, this is just the friendly redirect.
 */
export function RouteGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  useEffect(() => {
    if (!hasHydrated || !user) return;
    // A profile refresh may still be in flight; an empty list on a non-admin
    // usually means "not loaded yet", not "no access" — wait for it.
    if ((user.permissions?.length ?? 0) === 0 && !(user.roles ?? []).includes("super_admin")) return;

    const required = requiredPermissionForPath(pathname);
    if (required && !hasPermission(required)) {
      // No access to the main dashboard is not an "access denied" situation —
      // just send the user to their department dashboard.
      router.replace(
        isMainDashboardPath(pathname) ? defaultLandingPath(user.roles, user.permissions, user.department) : "/403",
      );
    }
  }, [hasHydrated, user, pathname, hasPermission, router]);

  return null;
}
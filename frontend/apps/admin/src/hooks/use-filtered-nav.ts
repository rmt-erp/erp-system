"use client";

import { useMemo, useState, useEffect } from "react";
import { useAuthStore } from "@/store/auth.store";
import { navLinks } from "@/app/data/navLinks";
import type { NavLink } from "@/app/types/types";
import { useIsReservation } from "@/hooks/use-is-reservation";
import { sectionForDepartment } from "@/lib/task-sections";
import { canViewAccountsDashboard } from "@/lib/route-permissions";

// Reservation keeps the full Itinerary menu (itineraries, sent emails, email templates, ...).
// Only creating new bookings is hidden — it is a Sales job. (The Itinerary tab on the booking
// detail page is hidden for Reservation inside that page itself, not here.)
const HIDDEN_FOR_RESERVATION_SUBLINKS = new Set(["new-bookings"]);

// Transport Movement: Transport department only (Super Admin / Admin keep access). The API enforces the same rule.
export function canViewTransportMovement(
  user: { roles?: string[] | null; department?: { code?: string | null; name?: string | null } | null } | null | undefined,
): boolean {
  if (!user) return false;
  const isAdmin = (user.roles ?? []).some((r) =>
    ["superadmin", "superadministrator", "admin", "administrator"].includes(r.toLowerCase().replace(/[^a-z0-9]/g, "")),
  );
  return isAdmin || sectionForDepartment(user.department) === "transport";
}

export function useFilteredNav() {
  const [mounted, setMounted] = useState(false);

  // IMPORTANT: `hasPermission` itself is a stable function reference that
  // never changes identity — Zustand only re-renders subscribers when a
  // selected value's reference changes, so selecting the function alone
  // (as this hook used to) meant this memo was computed exactly once,
  // right when `mounted` first flipped true, using whatever `user` was in
  // the store at that instant (usually still `null`, since the auth cookie
  // is rehydrated — and the profile/permissions re-fetched — asynchronously
  // a moment after mount). Every permission check would then resolve to
  // `false` forever, hiding the entire nav no matter which role or how many
  // permissions the signed-in user actually had.
  //
  // Fix: also subscribe to `user` directly. Its reference changes every
  // time `setUser()` runs (cookie rehydration, the profile refresh in
  // AuthProvider, or a future re-login), so including it in the dependency
  // array makes this memo recompute with the real, current permission set.
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const isReservation = useIsReservation();

  useEffect(() => setMounted(true), []);

  return useMemo(() => {
    if (!mounted) return navLinks;

    const canSee = (nav: NavLink) =>
      (nav.id !== "transport-movement" || canViewTransportMovement(user)) &&
      (nav.id !== "accounts-dashboard" || canViewAccountsDashboard(user?.roles, user?.department)) &&
      (!nav.requiredPermission || hasPermission(nav.requiredPermission));

    // Applies the permission / role filters to one item (and its sub-links).
    const filterItem = (nav: NavLink): NavLink => ({
      ...nav,
      subLinks: nav.subLinks?.filter((sub) => {
        if (isReservation && HIDDEN_FOR_RESERVATION_SUBLINKS.has(sub.id)) return false;
        return canSee(sub);
      }),
    });

    return navLinks.flatMap((nav): NavLink[] => {
      // Dropdown group (Partner / Resource Planning / Others): keep only the
      // children the user may see, and hide the whole group if none remain.
      if (nav.children) {
        const children = nav.children.filter(canSee).map(filterItem);
        return children.length > 0 ? [{ ...nav, children }] : [];
      }
      return canSee(nav) ? [filterItem(nav)] : [];
    });
  }, [mounted, user, hasPermission, isReservation]);
}
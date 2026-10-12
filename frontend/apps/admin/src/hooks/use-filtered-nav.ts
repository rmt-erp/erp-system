"use client";

import { useMemo, useState, useEffect } from "react";
import { useAuthStore } from "@/store/auth.store";
import { navLinks } from "@/app/data/navLinks";
import type { NavLink } from "@/app/types/types";
import { useIsReservation } from "@/hooks/use-is-reservation";

// Reservation keeps the full Itinerary menu (itineraries, sent emails, email templates, ...).
// Only creating new bookings is hidden — it is a Sales job. (The Itinerary tab on the booking
// detail page is hidden for Reservation inside that page itself, not here.)
const HIDDEN_FOR_RESERVATION_SUBLINKS = new Set(["new-bookings"]);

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

    return navLinks
      .filter((nav) => {
        if (!nav.requiredPermission) return true;
        return hasPermission(nav.requiredPermission);
      })
      .map((nav) => ({
        ...nav,
        subLinks: nav.subLinks?.filter((sub) => {
          if (isReservation && HIDDEN_FOR_RESERVATION_SUBLINKS.has(sub.id)) return false;
          if (!sub.requiredPermission) return true;
          return hasPermission(sub.requiredPermission);
        }),
      }));
  }, [mounted, user, hasPermission, isReservation]);
}
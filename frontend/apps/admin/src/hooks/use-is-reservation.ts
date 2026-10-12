'use client';

import { useAuthStore } from '@/store/auth.store';
import { sectionForDepartment } from '@/lib/task-sections';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * True for staff of the Reservation (Hotel / Accommodation) department.
 *
 * Reservation works the tasks Sales sends it — it never creates bookings or
 * sends the itinerary PDF to customers, and it does not use the Itinerary tab
 * on the booking detail page, so those entry points are hidden for it. The
 * Itinerary menu / pages themselves stay available. A Super Admin is never treated as Reservation
 * (even if one happens to be placed in that department), so they keep the
 * full app. Reports `false` until the auth store has hydrated, so server
 * render and first client paint agree.
 *
 * @example
 * const isReservation = useIsReservation();
 * {!isReservation && <NewBookingButton />}
 */
export function useIsReservation(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user) return false;
  if ((user.roles ?? []).some((r) => normalizeRoleName(r) === 'superadmin' || normalizeRoleName(r) === 'superadministrator')) {
    return false;
  }
  return sectionForDepartment(user.department) === 'stay';
}
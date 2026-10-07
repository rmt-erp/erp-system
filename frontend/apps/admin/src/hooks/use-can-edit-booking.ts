'use client';

import { useAuthStore } from '@/store/auth.store';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Roles that may edit ANY booking. MUST mirror hasBookingEditorRole in
// backend/libs/auth/src/utils/role-access.ts (admin-tier roles + Sales Admin).
const BOOKING_EDITOR_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
  'salesadmin',
]);

/**
 * Does the signed-in user have the right to edit this booking?
 * True for Super Admin / Admin / Sales Admin, or the user who created the
 * booking. Reports `false` until the auth store has hydrated (and until the
 * booking has loaded), so server render and first client paint agree.
 *
 * NOTE: this is about WHO may edit. Whether the booking is locked because it
 * has been confirmed is a separate question — see isBookingLocked in
 * '@/lib/booking-lock'. A user who passes this check can still open the Edit
 * page of a confirmed booking; it just shows everything locked.
 *
 * @example
 * const canEdit = useCanEditBooking(booking);
 */
export function useCanEditBooking(
  booking: { createdBy?: string | null } | null | undefined,
): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user || !booking) return false;
  if ((user.roles ?? []).some((r) => BOOKING_EDITOR_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
  return !!booking.createdBy && booking.createdBy === user.id;
}
'use client';

import { useAuthStore } from '@/store/auth.store';
import { useOperationBookingAccess } from '@/hooks/use-operation-access';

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
 * True for Super Admin / Admin / Sales Admin, the user who created the
 * booking, any other sales member of the booking's agent (the API flags them
 * with `isAgentTeamMember`), or an Operation Team member who holds an OPEN "Operation Team"
 * task for this booking (Sales handed it to them to complete — see
 * useOperationBookingAccess). Reports `false` until the auth store has
 * hydrated (and until the booking has loaded), so server render and first
 * client paint agree.
 *
 * This one rule also decides who sees Edit / Amend / Confirm on the booking —
 * the API enforces the same rule (BookingsService#assertCanEdit).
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
  booking: { id?: string | null; createdBy?: string | null; isAgentTeamMember?: boolean | null } | null | undefined,
): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  // Only an Operation member triggers a request here (the shared, cached task list); everyone else gets false.
  const operation = useOperationBookingAccess(booking?.id);
  if (!hasHydrated || !user || !booking) return false;
  if ((user.roles ?? []).some((r) => BOOKING_EDITOR_ROLE_KEYS.has(normalizeRoleName(r)))) return true;
  if (!!booking.createdBy && booking.createdBy === user.id) return true;
  if (booking.isAgentTeamMember) return true;
  return operation.canWork;
}
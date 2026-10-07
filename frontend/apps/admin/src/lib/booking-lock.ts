/**
 * A booking is LOCKED (read-only for everyone) once it has been confirmed and
 * for every stage after that. This replaces the old manual Freeze / Unfreeze
 * toggle — the lock now comes purely from the booking's status.
 *
 * MUST mirror LOCKED_BOOKING_STATUSES in
 * backend/apps/api-gateway/src/modules/bookings/services/bookings.service.ts
 * (the API enforces the same rule on every mutating endpoint).
 */
export const LOCKED_BOOKING_STATUSES: readonly string[] = [
  'confirmed',
  'partially_paid',
  'fully_paid',
  'in_progress',
  'completed',
];

export function isBookingLocked(booking: { status?: string | null } | null | undefined): boolean {
  return !!booking?.status && LOCKED_BOOKING_STATUSES.includes(booking.status);
}
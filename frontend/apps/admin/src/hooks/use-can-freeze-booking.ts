'use client';

import { useAuthStore } from '@/store/auth.store';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Roles that may freeze / unfreeze a booking. MUST mirror hasBookingFreezeRole
// in backend/libs/auth/src/utils/role-access.ts (admin-tier roles + Sales Admin).
const BOOKING_FREEZE_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
  'salesadmin',
]);

/**
 * Can the signed-in user freeze / unfreeze bookings? Super Admin, Admin,
 * Administrator or Sales Admin only — NOT the booking's creator. Reports
 * `false` until the auth store has hydrated so server render and first
 * client paint agree.
 *
 * @example
 * const canFreeze = useCanFreezeBooking();
 */
export function useCanFreezeBooking(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const roles = useAuthStore((s) => s.user?.roles);
  if (!hasHydrated) return false;
  return (roles ?? []).some((r) => BOOKING_FREEZE_ROLE_KEYS.has(normalizeRoleName(r)));
}

'use client';

import { useAuthStore } from '@/store/auth.store';
import { sectionForDepartment } from '@/lib/task-sections';

const normalizeRoleName = (role: string) => (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ADMIN_ROLE_KEYS = new Set(['superadmin', 'superadministrator', 'admin', 'administrator']);

/**
 * True for staff of the Ticketing (Airline / Flight) department.
 *
 * Ticketing works the flight lines of a booking: records PNR, the ACTUAL fare and the ticketing time limit,
 * and emails the airline for STOL / International sectors. Admins are not "Ticketing" (they keep the full app)
 * but may do the same work — use `useCanWorkTicketing()` for that. Reports `false` until the auth store has
 * hydrated, so server render and first client paint agree.
 */
export function useIsTicketing(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user) return false;
  return sectionForDepartment(user.department) === 'flight';
}

/** Ticketing staff and Admin / Super Admin — everyone who may open the Ticketing tab and its actions. */
export function useCanWorkTicketing(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  const isTicketing = useIsTicketing();
  if (!hasHydrated || !user) return false;
  return isTicketing || (user.roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)));
}
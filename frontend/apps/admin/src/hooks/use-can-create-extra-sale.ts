'use client';

import { useAuthStore } from '@/store/auth.store';
import { isSalesDepartment } from '@/hooks/use-is-sales';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Who may create an extra sale: staff of the Sales department and the Super Admin — nobody else.
 * (Everyone who can open Bookings may still VIEW the Extra Sales list.)
 *
 * Unlike `useIsSales` this does not exclude Sales Admin: a Sales Admin sits in the Sales department
 * and is therefore allowed. Reports `false` until the auth store has hydrated, so server render and
 * first client paint agree. The backend enforces the same rule when the extra sale is saved.
 */
export function useCanCreateExtraSale(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user) return false;
  if ((user.roles ?? []).some((r) => normalizeRoleName(r) === 'superadmin')) return true;
  return isSalesDepartment(user.department);
}
'use client';

import { useAuthStore } from '@/store/auth.store';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Roles that are NEVER treated as a restricted Sales user, even if they happen to sit in the Sales
// department: the admin tier (Super Admin / Admin) and Sales Admin (who may edit any booking — see
// hasBookingEditorRole in backend/libs/auth/src/utils/role-access.ts).
const SALES_EXEMPT_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
  'salesadmin',
]);

/** Does this department look like the Sales department? Matched loosely on its code and name. */
export function isSalesDepartment(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): boolean {
  return [dept?.code, dept?.name]
    .map((s) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));
}

/**
 * True for staff of the Sales department (Travel Consultants and the like).
 *
 * On the booking detail page a Sales user may VIEW the booking and AMEND it (the Amend button on a
 * confirmed booking) — nothing more: no Edit button, nothing editable in the itinerary, and no
 * Ticketing / Vendor Invoices sections. Super Admin, Admin and Sales Admin are never treated as
 * restricted Sales users. Reports `false` until the auth store has hydrated, so server render and
 * first client paint agree.
 *
 * @example
 * const isSales = useIsSales();
 * {!isSales && <EditButton />}
 */
export function useIsSales(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user) return false;
  if ((user.roles ?? []).some((r) => SALES_EXEMPT_ROLE_KEYS.has(normalizeRoleName(r)))) return false;
  return isSalesDepartment(user.department);
}
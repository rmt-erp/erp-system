'use client';

import { useAuthStore } from '@/store/auth.store';

// Same normalisation the auth store / backend role-access use, so
// "Super Admin", "super_admin", "super-admin", "SuperAdmin" and
// "Admin" / "Administrator" all match regardless of spelling.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const ADMIN_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
]);

/**
 * True only for Super Admin / Admin users. Reports `false` until the auth
 * store has hydrated, so server render and first client paint always agree
 * (no hydration mismatch), then flips to the real value.
 *
 * @example
 * const isAdmin = useIsAdmin();
 * {isAdmin && <DeleteButton />}
 */
export function useIsAdmin(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const roles = useAuthStore((s) => s.user?.roles);
  if (!hasHydrated) return false;
  return (roles ?? []).some((r) => ADMIN_ROLE_KEYS.has(normalizeRoleName(r)));
}
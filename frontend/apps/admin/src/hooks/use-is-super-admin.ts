'use client';

import { useAuthStore } from '@/store/auth.store';

// Same normalisation the auth store / backend role-access use, so
// "Super Admin", "super_admin", "super-admin" and "SuperAdmin" all match.
const normalizeRoleName = (role: string) =>
  (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * True only for the Super Admin role — NOT Admin / Administrator / Sales Admin.
 * MUST mirror isSuperAdminRole in backend/libs/auth/src/utils/role-access.ts.
 * Reports `false` until the auth store has hydrated, so server render and
 * first client paint agree.
 *
 * @example
 * const isSuperAdmin = useIsSuperAdmin();
 */
export function useIsSuperAdmin(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const roles = useAuthStore((s) => s.user?.roles);
  if (!hasHydrated) return false;
  return (roles ?? []).some((r) => normalizeRoleName(r) === 'superadmin');
}
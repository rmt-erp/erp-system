'use client';

import { useAuthStore } from '@/store/auth.store';

/**
 * Main auth hook — reads from Zustand store.
 * Use this anywhere you need user info or permission checks.
 *
 * @example
 * const { user, hasPermission, isSuperAdmin } = useAuth();
 * if (hasPermission('settings.manage')) { ... }
 */
export function useAuth() {
  const user           = useAuthStore((s) => s.user);
  const hasRole        = useAuthStore((s) => s.hasRole);
  const hasPermission  = useAuthStore((s) => s.hasPermission);
  const isSuperAdmin   = useAuthStore((s) => s.isSuperAdmin);

  return {
    user,
    hasRole,
    hasPermission,
    isSuperAdmin:    isSuperAdmin(),
    isFinanceManager: hasRole('finance_manager'),
    // canEdit kept for backwards compat with existing components
    canEdit: isSuperAdmin(),
  };
}
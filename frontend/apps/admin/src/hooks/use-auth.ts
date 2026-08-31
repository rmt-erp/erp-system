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
  // True only after the client has rehydrated the auth cookie into the store.
  // Always false during SSR and the client's first paint — use this to gate
  // any UI that depends on role/user state, so the pre-hydration render
  // matches the server render exactly (avoids hydration mismatches).
  const hasHydrated    = useAuthStore((s) => s._hasHydrated);

  return {
    user,
    hasRole,
    hasPermission,
    hasHydrated,
    isSuperAdmin:    isSuperAdmin(),
    isFinanceManager: hasRole('finance_manager'),
    // canEdit kept for backwards compat with existing components
    canEdit: isSuperAdmin(),
  };
}
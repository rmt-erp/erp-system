"use client";

import { useAuthStore } from "@/store/auth.store";

/**
 * Check a single permission reactively.
 *
 * @example
 * const canManage = usePermission('settings.manage');
 */
export function usePermission(permission: string): boolean {
  return useAuthStore((s) => s.hasPermission(permission));
}

/**
 * Check multiple permissions at once.
 *
 * @example
 * const { 'settings.view': canView, 'settings.manage': canManage }
 *   = usePermissions(['settings.view', 'settings.manage']);
 */
export function usePermissions(permissions: string[]): Record<string, boolean> {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  return Object.fromEntries(permissions.map((p) => [p, hasPermission(p)]));
}

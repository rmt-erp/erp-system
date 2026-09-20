"use client";

import { useAuthStore } from "@/store/auth.store";

// The auth store uses `skipHydration: true` + a manual `rehydrate()` call
// inside a client-only `useEffect` (see `useAuthHydration` in auth.store.ts)
// so that `user` starts out `null` identically on the server and on the
// client's first render — otherwise the cookie-restored user would show up
// on the client before the server ever saw it, and React would flag a
// hydration mismatch on every bit of UI that's gated by a permission (e.g.
// a "New template" button that the server rendered as absent but the
// client immediately renders as present).
//
// That guarantee only holds if callers also wait for `_hasHydrated` before
// trusting the permission result — otherwise a permission check on a
// signed-in user is `false` during SSR and `true` on the client's very
// first paint, which is exactly the same class of mismatch the store was
// built to avoid. So these hooks report `false` (i.e. "not permitted, yet")
// until hydration has actually completed, then flip to the real value on
// the client-only re-render that follows — never during the hydration
// pass itself.

/**
 * Check a single permission reactively.
 *
 * @example
 * const canManage = usePermission('settings.manage');
 */
export function usePermission(permission: string): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const hasPermission = useAuthStore((s) => s.hasPermission(permission));
  return hasHydrated && hasPermission;
}

/**
 * Check multiple permissions at once.
 *
 * @example
 * const { 'settings.view': canView, 'settings.manage': canManage }
 *   = usePermissions(['settings.view', 'settings.manage']);
 */
export function usePermissions(permissions: string[]): Record<string, boolean> {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  // Also subscribe to `user` (not just the `hasPermission` function, which
  // is a stable reference that never changes identity). Without this, the
  // component using this hook never re-renders when the real user/
  // permission data loads in after mount, and every permission here stays
  // stuck at whatever it evaluated to at the very first render (almost
  // always `false`, since `user` starts out `null`).
  const user = useAuthStore((s) => s.user);
  void user; // referenced only to subscribe to changes, see note above
  const hasPermission = useAuthStore((s) => s.hasPermission);
  return Object.fromEntries(
    permissions.map((p) => [p, hasHydrated && hasPermission(p)])
  );
}
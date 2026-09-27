import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  roles: string[];
  permissions: string[];
}

interface AuthState {
  user: AuthUser | null;
  _hasHydrated: boolean;

  setUser: (user: AuthUser) => void;
  clearUser: () => void;
  setHasHydrated: (v: boolean) => void;

  hasPermission: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
  isSuperAdmin: () => boolean;
}

// ── Admin-tier roles ──────────────────────────────────────────────────────────
// MUST mirror backend/libs/auth/src/utils/role-access.ts. Roles matched here
// (after normalising "Super Admin" / "super_admin" / "super-admin" →
// "superadmin") are always allowed the permissions listed below, regardless
// of what is ticked for them in Settings → Roles. This is what makes the
// itinerary "Verify & Lock" / "Unlock" buttons appear for Admin /
// Administrator (instead of only "Request Verify & Lock"), in agreement with
// what the API's PermissionsGuard will actually let through.
const ADMIN_TIER_ROLE_KEYS = new Set([
  "superadmin",
  "superadministrator",
  "admin",
  "administrator",
]);
const ADMIN_TIER_IMPLIED_PERMISSIONS = new Set(["itinerary.unlock", "itinerary.deleteDay"]);

const normalizeRoleName = (role: string) =>
  (role ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const isAdminTierRole = (role: string) =>
  ADMIN_TIER_ROLE_KEYS.has(normalizeRoleName(role));

// Full-bypass check. Was previously `roles.includes("super_admin")` — an
// exact, case-sensitive match that silently fails (and falls through to the
// user's granular permission list) whenever the role name isn't spelled
// exactly "super_admin", e.g. "Super Admin", "super-admin", "SuperAdmin".
// Normalizing here mirrors proxy.ts and backend/libs/auth/src/utils/role-access.ts,
// so a genuine super admin can never be blocked by casing/formatting alone.
const isSuperAdminRole = (roles: string[]) =>
  roles.some((r) => normalizeRoleName(r) === "superadmin");

// Cookie-based storage — SSR-safe (returns null on server)
const cookieStorage = createJSONStorage(() => ({
  getItem: (key: string): string | null => {
    if (typeof document === "undefined") return null;
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${key}=([^;]*)`)
    );
    return match ? decodeURIComponent(match[1]) : null;
  },
  setItem: (key: string, value: string): void => {
    if (typeof document === "undefined") return;
    // Guard against cookie exceeding 4KB (browsers silently drop it)
    if (value.length > 3800) {
      console.warn(
        `[ERP] auth-store cookie is ${value.length} bytes — approaching 4KB limit. ` +
          "Consider trimming permissions stored in the cookie."
      );
    }
    const maxAge = 7 * 24 * 60 * 60; // 7 days
    document.cookie = `${key}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  },
  removeItem: (key: string): void => {
    if (typeof document === "undefined") return;
    document.cookie = `${key}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
  },
}));

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      _hasHydrated: false,

      setHasHydrated: (v) => set({ _hasHydrated: v }),

      setUser: (user) =>
        set({
          user: {
            ...user,
            roles: user.roles ?? [],
            permissions: user.permissions ?? [],
          },
        }),

      clearUser: () => set({ user: null }),

      hasPermission: (permission) => {
        const { user } = get();
        if (!user) return false;
        const roles = user.roles ?? [];
        if (isSuperAdminRole(roles)) return true;
        if (
          ADMIN_TIER_IMPLIED_PERMISSIONS.has(permission) &&
          roles.some(isAdminTierRole)
        ) {
          return true;
        }
        return (user.permissions ?? []).includes(permission);
      },

      hasRole: (role) => {
        const { user } = get();
        if (!user) return false;
        return (user.roles ?? []).includes(role);
      },

      isSuperAdmin: () => {
        const { user } = get();
        return isSuperAdminRole(user?.roles ?? []);
      },
    }),
    {
      name: "auth-store",
      storage: cookieStorage,

      // FIX: Skip automatic rehydration on the server.
      // We manually call rehydrate() in a client useEffect (see useAuthHydration hook).
      // This prevents the SSR→CSR hydration mismatch that causes blank pages.
      skipHydration: true,

      // Only persist the user object — not internal flags
      partialize: (state) => ({ user: state.user }),

      onRehydrateStorage: () => (state) => {
        // Called after rehydration completes (or fails)
        state?.setHasHydrated(true);
      },
    }
  )
);

import { useEffect } from "react";

export function useAuthHydration() {
  useEffect(() => {
    // Rehydrate from cookie now that we're on the client
    useAuthStore.persist.rehydrate();
  }, []);
}

// ── Selector helpers (memoization-friendly) ───────────────────────────────────
export const selectUser = (s: AuthState) => s.user;
export const selectHasHydrated = (s: AuthState) => s._hasHydrated;
export const selectHasPermission = (s: AuthState) => s.hasPermission;
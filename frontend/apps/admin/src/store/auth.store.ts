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
        if ((user.roles ?? []).includes("super_admin")) return true;
        return (user.permissions ?? []).includes(permission);
      },

      hasRole: (role) => {
        const { user } = get();
        if (!user) return false;
        return (user.roles ?? []).includes(role);
      },

      isSuperAdmin: () => {
        const { user } = get();
        return (user?.roles ?? []).includes("super_admin");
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
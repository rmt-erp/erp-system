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
  setUser: (user: AuthUser) => void;
  clearUser: () => void;
  hasPermission: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
  isSuperAdmin: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,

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
        const permissions = user.permissions ?? [];
        if (roles.includes("super_admin")) return true;
        return permissions.includes(permission);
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
      storage: createJSONStorage(() => ({
        getItem: (key) => {
          if (typeof document === "undefined") return null;
          const match = document.cookie.match(
            new RegExp(`(?:^|; )${key}=([^;]*)`),
          );
          return match ? decodeURIComponent(match[1]) : null;
        },
        setItem: (key, value) => {
          if (typeof document === "undefined") return;
          const maxAge = 7 * 24 * 60 * 60;
          document.cookie = `${key}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}`;
        },
        removeItem: (key) => {
          if (typeof document === "undefined") return;
          document.cookie = `${key}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
        },
      })),
    },
  ),
);
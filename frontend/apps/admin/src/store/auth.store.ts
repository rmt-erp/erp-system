import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { ALL_SETTINGS_AREA_PREFIXES } from "@/app/(dashboard)/settings/settings-access";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  roles: string[];
  permissions: string[];
  /** Assigned department (Settings → Departments). Drives which itinerary-table sections the user sees. */
  department?: { id: string; name: string; code: string } | null;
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

// ── Sales Admin ──────────────────────────────────────────────────────────────
// MUST mirror SALES_ADMIN_* in backend/libs/auth/src/utils/role-access.ts.
// Not admin-tier (no itinerary.deleteDay etc.), but always allowed to
// Verify & Lock / Unlock itineraries, so the real "Verify & Lock" button shows
// for them instead of "Request Verify & Lock".
const SALES_ADMIN_ROLE_KEYS = new Set(["salesadmin"]);
const SALES_ADMIN_IMPLIED_PERMISSIONS = new Set(["itinerary.unlock"]);
const isSalesAdminRole = (role: string) =>
  SALES_ADMIN_ROLE_KEYS.has(normalizeRoleName(role));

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

// ── Where the persisted auth state lives ─────────────────────────────────────
// The full user (all permissions) used to be written into the `auth-store`
// cookie. Once encodeURIComponent() is applied (every quote/comma/colon in the
// JSON becomes %22/%2C/%3A) that cookie is far bigger than the browser's 4KB
// per-cookie limit, so the browser SILENTLY REJECTS the write. A normal
// (non-private) window then keeps an OLD, stale cookie with outdated
// permissions — the proxy reads that and redirects to /403 — while a private
// window has no old cookie at all, so it "works". Fix:
//   • full user (all permissions)  → localStorage (client-side gating)
//   • small cookie                 → only what proxy.ts / settings layout read
//     on the SERVER (roles + the few route-gate permissions), always < 4KB.
const COOKIE_SAFE_LIMIT = 3800; // measured AFTER URL-encoding

// Permissions proxy.ts checks (ROUTE_PERMISSIONS) + the settings blanket ones.
// Keep in sync with proxy.ts.
const SERVER_ROUTE_PERMISSIONS = new Set([
  "dashboard.view",
  "settings.view",
  "settings.manage",
  "finance.view",
  "reports.view",
  "vendors.view",
  "itinerary.view",
  "crm.leads.view",
  "bookings.view",
  "guides.view",
  "documents.view",
  "operations.view",
]);

function toCompactCookieValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    const user = parsed?.state?.user;
    if (!user) return raw;
    const perms: string[] = user.permissions ?? [];
    const keep = new Set<string>();
    for (const p of perms) if (SERVER_ROUTE_PERMISSIONS.has(p)) keep.add(p);
    // settings/layout.tsx only needs to know the user has AT LEAST ONE
    // permission under each settings prefix, so keep one match per prefix.
    for (const prefix of ALL_SETTINGS_AREA_PREFIXES) {
      const hit = perms.find((p) => (prefix.endsWith(".") ? p.startsWith(prefix) : p === prefix));
      if (hit) keep.add(hit);
    }
    parsed.state.user = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: null, // can be huge (data URLs) — the full copy is in localStorage
      roles: user.roles ?? [],
      permissions: Array.from(keep),
      department: user.department ?? null,
    };
    return JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

function readCookie(key: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${key}=([^;]*)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function userIdOf(json: string | null): string | null {
  if (!json) return null;
  try {
    return JSON.parse(json)?.state?.user?.id ?? null;
  } catch {
    return null;
  }
}

// Cookie (small, for the server) + localStorage (full, for the client) —
// SSR-safe (returns null on server)
const cookieStorage = createJSONStorage(() => ({
  getItem: (key: string): string | null => {
    if (typeof document === "undefined") return null;
    const cookieValue = readCookie(key);
    // Cookie gone (logout / 401 handlers delete it) → signed out, ignore any
    // leftover localStorage copy.
    if (!cookieValue) return null;
    try {
      const full = window.localStorage.getItem(key);
      // Only trust the full copy if it belongs to the same user as the cookie.
      if (full && userIdOf(full) === userIdOf(cookieValue)) return full;
    } catch {
      /* localStorage unavailable — fall back to the cookie below */
    }
    // No full copy: use the compact cookie. AuthProvider refetches
    // /auth/profile on every load and repopulates the full permissions.
    return cookieValue;
  },
  setItem: (key: string, value: string): void => {
    if (typeof document === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* private mode / quota — cookie still carries the essentials */
    }
    const compact = toCompactCookieValue(value);
    const encoded = encodeURIComponent(compact);
    if (encoded.length > COOKIE_SAFE_LIMIT) {
      console.warn(
        `[ERP] auth-store cookie is ${encoded.length} bytes (encoded) — over the safe limit even after trimming.`
      );
    }
    const maxAge = 7 * 24 * 60 * 60; // 7 days
    document.cookie = `${key}=${encoded}; path=/; max-age=${maxAge}; SameSite=Lax`;
  },
  removeItem: (key: string): void => {
    if (typeof document === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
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
        if (
          SALES_ADMIN_IMPLIED_PERMISSIONS.has(permission) &&
          roles.some(isSalesAdminRole)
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
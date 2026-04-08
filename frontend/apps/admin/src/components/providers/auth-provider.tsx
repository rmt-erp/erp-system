"use client";

import { useEffect } from "react";
import { useAuthStore, useAuthHydration } from "@/store/auth.store";
import { getProfile, getTokenFromCookie, clearAuthCookies } from "@/lib/auth";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // CRITICAL: triggers Zustand cookie rehydration on the client after SSR.
  // Without this, skipHydration: true means user is always null.
  useAuthHydration();

  useEffect(() => {
    const token = getTokenFromCookie();

    // No token — nothing to do. Middleware will redirect to /login if needed.
    if (!token) return;

    // Refresh user profile on every page load so permissions stay current.
    getProfile()
      .then((profile) => {
        useAuthStore.getState().setUser(profile);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[ERP] AuthProvider: Failed to refresh profile:", message);

        if (
          message.toLowerCase().includes("401") ||
          message.toLowerCase().includes("unauthorized") ||
          message.toLowerCase().includes("token")
        ) {
          console.warn("[ERP] AuthProvider: Stale token detected — clearing auth state.");
          clearAuthCookies();
        }
      });
  }, []);
  return <>{children}</>;
}
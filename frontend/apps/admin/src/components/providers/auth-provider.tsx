// In your app layout or AuthProvider
// src/components/providers/auth-provider.tsx
"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth.store";
import { getProfile, getTokenFromCookie } from "@/lib/auth";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const token = getTokenFromCookie();
    if (!token) return;

    // Refresh permissions on every page load
    getProfile()
      .then((profile) => useAuthStore.getState().setUser(profile))
      .catch(() => {});
  }, []);

  return <>{children}</>;
}

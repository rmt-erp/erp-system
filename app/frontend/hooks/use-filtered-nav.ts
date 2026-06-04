"use client";

import { useMemo, useState, useEffect } from "react";
import { useAuthStore } from "@/store/auth.store";
import { navLinks } from "@/app/data/navLinks";
import type { NavLink } from "@/app/types/types";

export function useFilteredNav() {
  const [mounted, setMounted] = useState(false);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  useEffect(() => setMounted(true), []);

  return useMemo(() => {
    if (!mounted) return navLinks;

    return navLinks
      .filter((nav) => {
        if (!nav.requiredPermission) return true;
        return hasPermission(nav.requiredPermission);
      })
      .map((nav) => ({
        ...nav,
        subLinks: nav.subLinks?.filter((sub) => {
          if (!sub.requiredPermission) return true;
          return hasPermission(sub.requiredPermission);
        }),
      }));
  }, [mounted, hasPermission]);
}

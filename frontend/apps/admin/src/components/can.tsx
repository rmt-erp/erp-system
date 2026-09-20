"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/store/auth.store";

interface CanProps {
  permission?: string;
  role?: string;

  permissions?: string[];
  roles?: string[];
  requireAll?: boolean;

  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function Can({
  permission,
  role,
  permissions,
  roles,
  requireAll = false,
  fallback = null,
  children,
}: CanProps) {
  const [mounted, setMounted] = useState(false);

  // NOTE: `hasPermission` / `hasRole` are stable function references that
  // never change identity, so selecting only them means this component
  // never re-renders when the signed-in user's data actually loads or
  // changes (cookie rehydration, the async profile refresh in
  // AuthProvider, login/logout). Subscribing to `user` too ensures this
  // component re-renders — and re-evaluates permissions — the moment real
  // permission data becomes available, instead of getting stuck on
  // whatever was true (usually nothing, since `user` starts out `null`)
  // at the instant it first mounted.
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const hasRole = useAuthStore((s) => s.hasRole);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;
  // `user` isn't read directly below — it only needs to be subscribed to
  // above so this component re-renders when it changes (see note above).
  void user;

  const permissionList = permissions || (permission ? [permission] : []);
  const roleList = roles || (role ? [role] : []);

  const permissionAllowed =
    permissionList.length === 0
      ? true
      : requireAll
        ? permissionList.every((p) => hasPermission(p))
        : permissionList.some((p) => hasPermission(p));

  const roleAllowed =
    roleList.length === 0
      ? true
      : requireAll
        ? roleList.every((r) => hasRole(r))
        : roleList.some((r) => hasRole(r));

  const allowed = permissionAllowed && roleAllowed;

  return <>{allowed ? children : fallback}</>;
}
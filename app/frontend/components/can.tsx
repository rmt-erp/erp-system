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

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const hasRole = useAuthStore((s) => s.hasRole);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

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

"use client";

import { useAuth } from "@/hooks/use-auth";

interface PermissionWrapperProps {
  children: React.ReactNode;
  /** Role required to see this section. Currently ignored (full access). */
  requiredRole?: string;
  /** Optional fallback when access is denied */
  fallback?: React.ReactNode;
}

/**
 * Wraps children with a permission check.
 *
 * ── TEMPORARY: all users have full access ──
 * When roles/permissions are ready, change `hasAccess` to:
 *   const hasAccess = requiredRole ? hasRole(requiredRole) : true;
 */
export function PermissionWrapper({
  children,
  requiredRole,
  fallback = null,
}: PermissionWrapperProps) {
  const { hasRole } = useAuth();

  // TODO: flip this line to enforce permissions
  // const hasAccess = requiredRole ? hasRole(requiredRole) : true;
  const hasAccess = true;

  if (!hasAccess) return <>{fallback}</>;

  return <>{children}</>;
}

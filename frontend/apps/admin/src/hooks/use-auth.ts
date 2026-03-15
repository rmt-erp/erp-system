'use client';

import { useMemo } from 'react';

interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
}

function getUserFromCookie(): AuthUser | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|; )user=([^;]*)/);
  if (!match) return null;
  try {
    return JSON.parse(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

export function useAuth() {
  const user = useMemo(() => getUserFromCookie(), []);

  const hasRole = (role: string) => user?.roles?.includes(role) ?? false;
  const isSuperAdmin = hasRole('super_admin');
  const isFinanceAdmin = hasRole('finance_admin');
  const canEdit = isSuperAdmin;

  return { user, hasRole, isSuperAdmin, isFinanceAdmin, canEdit };
}

'use client';

import { useAuthStore } from '@/store/auth.store';

/** The only person who gets the delete controls on My Tasks. MUST match TASK_DELETE_ALLOWED_NAME in booking-task.service.ts. */
const TASK_DELETE_ALLOWED_NAME = 'suraj devkota';

const normalizePersonName = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * True only for the user named "Suraj Devkota" (first + last name, case-insensitive). This just decides whether the
 * delete buttons are shown — the API checks the name again, so hiding the buttons is not what protects the data.
 * Reports `false` until the auth store has hydrated, so server render and first client paint agree.
 */
export function useCanDeleteTasks(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const firstName = useAuthStore((s) => s.user?.firstName);
  const lastName = useAuthStore((s) => s.user?.lastName);
  if (!hasHydrated) return false;
  return normalizePersonName(`${firstName ?? ''} ${lastName ?? ''}`) === TASK_DELETE_ALLOWED_NAME;
}
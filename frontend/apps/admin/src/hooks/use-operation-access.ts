'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { bookingTasksApi } from '@/lib/api/bookingTasksApi';
import { myTasksApi } from '@/lib/api/myTaskApi';
import { departmentHandlesAllVendors } from '@/lib/task-sections';

// Same normalisation the auth store / backend role-access use.
const normalizeRoleName = (role: string) => (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Roles that are NEVER treated as a restricted Operation user, even if they sit in the Operation department:
// the admin tier and Sales Admin (they keep full rights — see hasBookingEditorRole in
// backend/libs/auth/src/utils/role-access.ts).
const EXEMPT_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
  'salesadmin',
]);

/**
 * True for staff of the Operation department (the Operation Team).
 *
 * The Operation Team are Sales' assistants ("mini Sales"): Sales hands them a whole booking with the
 * "Operation Team" task and they complete it. They never create bookings or itineraries, and their
 * itinerary view is read-only (like Sales). Admin tier and Sales Admin are never treated as Operation.
 * Reports `false` until the auth store has hydrated, so server render and first client paint agree.
 *
 * @example
 * const isOperation = useIsOperation();
 * {!isOperation && <NewBookingButton />}
 */
export function useIsOperation(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  if (!hasHydrated || !user) return false;
  if ((user.roles ?? []).some((r) => EXEMPT_ROLE_KEYS.has(normalizeRoleName(r)))) return false;
  return departmentHandlesAllVendors(user.department);
}

export interface OperationBookingAccess {
  /** The signed-in user is an Operation Team member. */
  isOperation: boolean;
  /**
   * …and holds an OPEN "Operation Team" task for this booking, so they may do the booking work on it:
   * trip start date, pax names & details, QT Generate (block bookings), amendments, sending the itinerary PDF.
   */
  canWork: boolean;
  /** An Operation member whose tasks are still loading (so `canWork` is not known yet). */
  loading: boolean;
}

/**
 * Does this Operation member currently hold an open Operation task for the booking?
 *
 * Mirrors BookingOperationAccessService (backend/.../services/booking-operation-access.service.ts) — keep the
 * two in step. A task counts while it is open (not done / cancelled) and:
 *   • the user is named on it, or
 *   • nobody is named on it and it was routed to the user's own (Operation) department.
 * The API only returns the tasks this user may see, and the check above narrows that to the ones that are theirs.
 *
 * Only Operation members trigger a request (and it is the same cached query the itinerary access uses), so this
 * costs nothing for everyone else.
 */
export function useOperationBookingAccess(bookingId: string | null | undefined): OperationBookingAccess {
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  const isOperation = useIsOperation();

  const { data: tasks, isLoading } = useQuery({
    queryKey: ['booking-tasks', bookingId],
    queryFn: () => bookingTasksApi.list(bookingId as string),
    enabled: isOperation && !!bookingId,
    staleTime: 30_000,
    retry: false,
  });

  const userId = user?.id ?? null;
  const departmentId = user?.department?.id ?? null;

  return useMemo<OperationBookingAccess>(() => {
    if (!hydrated || !isOperation) return { isOperation: false, canWork: false, loading: false };
    if (isLoading) return { isOperation: true, canWork: false, loading: true };

    const canWork = (tasks ?? []).some((t) => {
      if (t.section !== 'operation') return false;
      if (t.status === 'done' || t.status === 'cancelled') return false;
      const named = (t.assignees ?? []).length > 0 || !!t.assigneeId;
      if (named) {
        return !!userId && ((t.assignees ?? []).some((a) => a.id === userId) || t.assigneeId === userId);
      }
      return !!departmentId && (t.departmentIds ?? []).includes(departmentId);
    });
    return { isOperation: true, canWork, loading: false };
  }, [hydrated, isOperation, isLoading, tasks, userId, departmentId]);
}

/**
 * The ids of every booking the signed-in Operation member currently holds an OPEN Operation task for — one
 * request for the whole list (the same cached "My Tasks" query the dashboard uses), so the All Bookings table
 * can show "Assign task" only on the rows the member may actually hand on, without a request per row.
 *
 * Same rule as useOperationBookingAccess / the API: open task, and the member is named on it — or nobody is
 * named and it went to their department (My Tasks only ever returns tasks the member is on, so an unnamed one
 * is the department's). Non-Operation users get an empty set and trigger no request.
 */
export function useOperationWorkingBookingIds(): { ids: ReadonlySet<string>; loading: boolean } {
  const isOperation = useIsOperation();
  const userId = useAuthStore((s) => s.user?.id ?? null);

  const { data, isLoading } = useQuery({
    queryKey: ['my-tasks', 'list'],
    queryFn: () => myTasksApi.list(),
    enabled: isOperation,
    staleTime: 30_000,
    retry: false,
  });

  return useMemo(() => {
    const ids = new Set<string>();
    if (!isOperation) return { ids, loading: false };
    for (const t of data ?? []) {
      if (t.section !== 'operation') continue;
      if (t.status === 'done' || t.status === 'cancelled') continue;
      const named = (t.assignees ?? []).length > 0;
      if (named ? !!userId && t.assignees.some((a) => a.id === userId) : t.relation !== 'assigned_by_me') {
        ids.add(t.bookingId);
      }
    }
    return { ids, loading: isLoading };
  }, [isOperation, data, isLoading, userId]);
}
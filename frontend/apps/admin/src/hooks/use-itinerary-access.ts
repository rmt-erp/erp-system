'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { bookingTasksApi } from '@/lib/api/bookingTasksApi';
import {
  departmentHandlesAllVendors,
  isTaskSection,
  sectionForDepartment,
  taskScopeOf,
  type ItineraryScope,
  type TaskSection,
} from '@/lib/task-sections';
import { isSalesDepartment } from '@/hooks/use-is-sales';

/**
 * Permission (Settings → Roles) that lets a department user work the editable cells of THEIR OWN department's band of
 * the Itinerary table on every booking, without bookings.edit and without waiting for a task. Mirrors
 * ITINERARY_UPDATE_PERMISSION in backend/.../bookings/services/booking-table-permission.service.ts.
 */
export const ITINERARY_UPDATE_PERMISSION = 'bookings.itinerary_update';
/** The bands that permission opens: Reservation → Stay, Transport, Ticketing → Flight, Guide. */
const TABLE_PERMISSION_SECTIONS: readonly TaskSection[] = ['stay', 'transport', 'flight', 'guide'];

const normalizeRoleName = (role: string) => (role ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Roles that always get the full, editable itinerary (same set the table has always used).
const FULL_ACCESS_ROLE_KEYS = new Set([
  'superadmin',
  'superadministrator',
  'admin',
  'administrator',
  'salesadmin',
]);

/**
 * How much of a booking's Itinerary this user gets:
 *   • loading — auth store / task list not ready yet (render nothing sensitive).
 *   • full    — Super Admin, Admin, Sales Admin, Travel Consultant (outside Sales) and anyone whose
 *               department isn't one of the work departments: the whole table, as before.
 *   • sales   — Sales department AND the Operation Team (Sales' assistants): the whole table, but VIEW-ONLY
 *               (nothing can be changed — an Operation member changes a booking through Edit / Amend instead).
 *   • task    — Hotel / Transport / Ticketing / Guide / Permit / Activities departments: only while a
 *               task from the Itinerary ("Assign Task") is open for them, and then only Date, Program
 *               and the column group(s) the task was assigned from (`sections`).
 *   • none    — a work-department user with no open section task: no access to the Itinerary.
 *
 * A work-department user whose role holds the `bookings.itinerary_update` permission is never "none": they always
 * get their own department's band (Reservation → Stay, Transport → Transport, Ticketing → Flight, Guide → Guide),
 * on top of any band a task was assigned to them for.
 */
export type ItineraryAccessMode = 'loading' | 'full' | 'sales' | 'task' | 'none';

export interface ItineraryAccess {
  mode: ItineraryAccessMode;
  /** Task sections the user was assigned (mode "task" only). */
  sections: TaskSection[];
  /** Has the auth store hydrated? (Lets callers tell "unknown user" from "waiting for tasks".) */
  hydrated: boolean;
}

/**
 * Decides what the booking's Itinerary shows this user. Shared by the booking detail page (Itinerary
 * tab), the Itinerary panel and the Itinerary table so they can never disagree.
 *
 * A task counts while it is open (not done / cancelled) and was sent to the user by someone else.
 * The task list the API returns is already limited to tasks this user may see (assigned to them or
 * routed to their department).
 */
export function useItineraryAccess(bookingId: string | undefined, scope?: ItineraryScope): ItineraryAccess {
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  const hasTablePermission = useAuthStore((s) => s.hasPermission(ITINERARY_UPDATE_PERMISSION));

  const roles = user?.roles ?? [];
  const isFullRole = roles.some((r) => FULL_ACCESS_ROLE_KEYS.has(normalizeRoleName(r)));
  const isSales = !!user && !isFullRole && isSalesDepartment(user.department);
  // Operation Team: Sales' assistants. They get Sales' view-only table; the booking work itself is done through
  // Edit / Amend / QT Generate (see use-operation-access.ts), never by typing into the itinerary table.
  const isOperation = !!user && !isFullRole && !isSales && departmentHandlesAllVendors(user.department);
  const isTravelConsultant = roles.some((r) => normalizeRoleName(r) === 'travelconsultant');
  const ownSection = user ? sectionForDepartment(user.department) : null;
  // Only a work-department user who isn't Sales / admin-tier / Travel Consultant is task-gated.
  const taskGated = hydrated && !!user && !isFullRole && !isSales && !isTravelConsultant && !!ownSection;
  // The band this user's role may always work (null without the permission, or for departments the permission doesn't cover).
  const permissionSection: TaskSection | null =
    taskGated && hasTablePermission && ownSection && TABLE_PERMISSION_SECTIONS.includes(ownSection) ? ownSection : null;

  const { data: tasks, isLoading, isError } = useQuery({
    queryKey: ['booking-tasks', bookingId],
    queryFn: () => bookingTasksApi.list(bookingId as string),
    enabled: taskGated && !!bookingId,
    staleTime: 30_000,
    retry: false,
  });

  const userId = user?.id ?? null;
  const departmentId = user?.department?.id ?? null;
  return useMemo<ItineraryAccess>(() => {
    if (!hydrated) return { mode: 'loading', sections: [], hydrated };
    if (!user) return { mode: 'full', sections: [], hydrated };
    if (isFullRole) return { mode: 'full', sections: [], hydrated };
    if (isSales || isOperation) return { mode: 'sales', sections: [], hydrated };
    if (!taskGated) return { mode: 'full', sections: [], hydrated };

    // With the permission the user's own band is theirs straight away — no need to wait for the task list.
    if (isLoading && !permissionSection) return { mode: 'loading', sections: [], hydrated };
    if ((isError || !tasks) && !permissionSection) return { mode: 'none', sections: [], hydrated };

    const found = new Set<TaskSection>();
    if (permissionSection) found.add(permissionSection);
    for (const t of tasks ?? []) {
      if (!t.section || !isTaskSection(t.section)) continue;
      // Main and Additional booking itinerary are separate: a task from one never unlocks columns in the other.
      if (scope && taskScopeOf(t) !== scope) continue;
      if (t.status === 'done' || t.status === 'cancelled') continue;
      if (userId && t.authorId === userId) continue; // sent BY this user, not assigned TO them
      // The API also returns tasks an Admin / department head merely OVERSEES (view-only). Those must not
      // unlock table columns: only a task routed to the user's own department, or one they are named on, does.
      const routedToMyDepartment = !!departmentId && (t.departmentIds ?? []).includes(departmentId);
      const namedOnTask = !!userId && ((t.assignees ?? []).some((a) => a.id === userId) || t.assigneeId === userId);
      if (!routedToMyDepartment && !namedOnTask) continue;
      found.add(t.section);
    }
    const sections = Array.from(found);
    return sections.length > 0
      ? { mode: 'task', sections, hydrated }
      : { mode: 'none', sections: [], hydrated };
  }, [hydrated, user, userId, departmentId, isFullRole, isSales, isOperation, taskGated, permissionSection, isLoading, isError, tasks, scope]);
}
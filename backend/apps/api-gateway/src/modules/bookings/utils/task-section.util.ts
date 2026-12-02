/**
 * "Assign Task" on the booking detail page's Itinerary table.
 *
 * Every coloured header band of that table (Stay, Transport, Flight, Guide,
 * Permit, Activities, Activity Suppliers) owns one SECTION. Pressing
 * "Assign Task" on a band creates a task routed to the department that owns
 * that section — see BookingTaskService#assignSection.
 *
 * The department <-> section matching below deliberately mirrors
 * `sectionForDepartment` in the front end (lib/task-sections.ts and
 * BookingItineraryTable): it is loose on both the department's CODE and NAME,
 * so "HOTEL", "Accommodation" and "Accomodations" all own the Stay section.
 * Keep the three in step if you ever add a department type.
 */

export const TASK_SECTIONS = [
  'stay',
  'transport',
  'flight',
  'guide',
  'permit',
  'activities',
  'suppliers',
  // Not a band of the Itinerary table: a task for the WHOLE booking, handed by Sales to the Operation Team
  // (see isOperationsDepartment). The Operation Team then books the package and tells the other departments.
  'operation',
] as const;

export type TaskSection = (typeof TASK_SECTIONS)[number];

/**
 * Which half of the booking's Itinerary tab a section task belongs to: the trip itself ('main') or the
 * 'Additional booking itinerary' (pre / post nights, airport transfers). A task keeps its own scope, so a task
 * assigned from one never shows up in, counts for or opens the other. Null (older tasks) is treated as 'main'.
 * Mirrored in the front end (lib/task-sections.ts) — keep the two in step.
 */
export const ITINERARY_SCOPES = ['main', 'additional'] as const;
export type ItineraryScope = (typeof ITINERARY_SCOPES)[number];

/**
 * The sections the Operation Team may hand off to (Phase 3): Reservation (stay), Transport, Ticketing (flight)
 * and Permit — exactly the departments the block-booking workflow already talks to. Operation can never send a
 * task to itself ('operation'), and the Guide / Activities bands stay with Sales and the admin tier.
 * Mirrored in the front end by OPERATION_HANDOFF_SECTIONS (lib/task-sections.ts) — keep the two in step.
 */
export const OPERATION_HANDOFF_SECTIONS: readonly TaskSection[] = ['stay', 'transport', 'flight', 'permit'];

export const TASK_SECTION_LABEL: Record<TaskSection, string> = {
  stay: 'Stay',
  transport: 'Transport',
  flight: 'Flight',
  guide: 'Guide',
  permit: 'Permit',
  activities: 'Activities',
  suppliers: 'Activity Suppliers',
  operation: 'Operation Team',
};

export const isTaskSection = (v: unknown): v is TaskSection =>
  typeof v === 'string' && (TASK_SECTIONS as readonly string[]).includes(v);

/** "Trekking Guide", "trekking-guide" and "TREKKING  GUIDE" all compare equal. */
const looseKey = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The single table section a department owns, or null for a department we
 * don't recognise. `suppliers` is never returned: Activities and Activity
 * Suppliers are one department (see departmentOwnsSection).
 */
export function sectionForDepartment(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): Exclude<TaskSection, 'suppliers' | 'operation'> | null {
  const keys = [looseKey(dept?.code), looseKey(dept?.name)].filter(Boolean);
  const has = (...needles: string[]) => keys.some((k) => needles.some((n) => k.includes(n)));
  if (has('hotel', 'accom', 'acom', 'lodg', 'stay')) return 'stay';
  if (has('transport', 'transfer', 'vehicle')) return 'transport';
  if (has('ticket', 'airline', 'flight', 'air')) return 'flight';
  if (has('guide')) return 'guide';
  if (has('permit')) return 'permit';
  if (has('activit', 'supplier')) return 'activities';
  return null;
}

/** Does this department own the given section? (Activity Suppliers belong to the Activities department.) */
export function departmentOwnsSection(
  dept: { code?: string | null; name?: string | null },
  section: TaskSection,
): boolean {
  // The whole-booking "Operation Team" task belongs to the Operations department (which owns no band).
  if (section === 'operation') return departmentHandlesAllVendors(dept);
  const owned = sectionForDepartment(dept);
  if (!owned) return false;
  return owned === (section === 'suppliers' ? 'activities' : section);
}

/**
 * Is this the Operations back-office department? Matched loosely on code and name
 * ("Operation", "Operations", "OPS", "Tour Operations"). It owns no table section of its own.
 */
export function isOperationsDepartment(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): boolean {
  const keys = [looseKey(dept?.code), looseKey(dept?.name)].filter(Boolean);
  return keys.some((k) => k.includes('operation') || k === 'ops');
}

/**
 * Departments that may email vendors / guides for EVERY section, like Reservation does:
 * Operations. A department that already owns a section (Stay, Transport, Flight ...) is
 * unaffected — it keeps its existing rules.
 */
export function departmentHandlesAllVendors(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): boolean {
  return sectionForDepartment(dept) === null && isOperationsDepartment(dept);
}

/** Where a section task's notification / My Tasks card should open: the Itinerary tab, scrolled to that section. */
export const sectionTaskLink = (
  bookingId: string,
  section: TaskSection,
  taskId: string,
  scope: ItineraryScope | string | null = 'main',
) =>
  // An Operation Team task covers the whole booking — there is no band to scroll to, so it opens the task chat.
  section === 'operation'
    ? `/bookings/${bookingId}?tab=communication&task=${taskId}`
    : `/bookings/${bookingId}?tab=itinerary&scope=${scope === 'additional' ? 'additional' : 'main'}&section=${section}&task=${taskId}`;

/**
 * Which Itinerary-table section a Department-Dashboard row (`lineKey` prefix, e.g. "HOTEL:2:0")
 * belongs to. Used to find the "Assign Task" request(s) a status change should be reported on.
 */
export const SECTION_BY_DASHBOARD_CODE: Record<string, TaskSection> = {
  HOTEL: 'stay',
  TRANSPORT: 'transport',
  TICKETING: 'flight',
  GUIDE: 'guide',
  PERMIT: 'permit',
  ACTIVITY_SUPPLIER: 'activities',
};

/** Same idea for a supplier-status line (BookingSupplierStatus.supplierType values). */
export const SECTION_BY_SUPPLIER_TYPE_VALUE: Record<string, TaskSection> = {
  hotel: 'stay',
  transport: 'transport',
  flight: 'flight',
  guide: 'guide',
};

/**
 * Activities and Activity Suppliers are one department, so a status change on either band is
 * relevant to a request sent from either band.
 */
export const sectionsMatching = (section: TaskSection): TaskSection[] =>
  section === 'activities' || section === 'suppliers' ? ['activities', 'suppliers'] : [section];
/**
 * "Assign Task" on the booking detail page's Itinerary table.
 *
 * Each coloured header band of that table owns one SECTION. Pressing
 * "Assign Task" on a band hands a task to the department that owns the
 * section. Everything that needs to talk about sections — the button, the
 * "new task" callout, My Tasks, the department dashboard, notification links —
 * shares the definitions below so they can never drift apart.
 *
 * Mirrors backend/.../bookings/utils/task-section.util.ts. Keep both in step.
 */

export type TaskSection =
  | "stay"
  | "transport"
  | "flight"
  | "guide"
  | "permit"
  | "activities"
  | "suppliers"
  // Not a band of the Itinerary table: a task for the WHOLE booking, handed to the Operation Team.
  | "operation";

export const TASK_SECTION_LABEL: Record<TaskSection, string> = {
  stay: "Stay",
  transport: "Transport",
  flight: "Flight",
  guide: "Guide",
  permit: "Permit",
  activities: "Activities",
  suppliers: "Activity Suppliers",
  operation: "Operation Team",
};

/** Chip colours per section — the same families as the table's header bands. */
export const TASK_SECTION_CHIP: Record<TaskSection, string> = {
  stay: "bg-violet-100 text-violet-700 border-violet-200",
  transport: "bg-sky-100 text-sky-700 border-sky-200",
  flight: "bg-amber-100 text-amber-800 border-amber-200",
  guide: "bg-emerald-100 text-emerald-700 border-emerald-200",
  permit: "bg-rose-100 text-rose-700 border-rose-200",
  activities: "bg-teal-100 text-teal-700 border-teal-200",
  suppliers: "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200",
  operation: "bg-indigo-100 text-indigo-700 border-indigo-200",
};

/**
 * The sections the Operation Team may hand off to: Reservation (stay), Transport, Ticketing (flight) and Permit.
 * Never 'operation' itself, and not the Guide / Activities bands. Mirrors OPERATION_HANDOFF_SECTIONS in
 * backend utils/task-section.util.ts (the API enforces it) — keep the two in step.
 */
export const OPERATION_HANDOFF_SECTIONS: readonly TaskSection[] = ["stay", "transport", "flight", "permit"];

/**
 * Which half of the booking's Itinerary tab a task was assigned from: the trip itself ("main") or the
 * "Additional booking itinerary" (pre / post nights, airport transfers). Tasks of the two halves are kept
 * completely apart. Mirrors ITINERARY_SCOPES in backend utils/task-section.util.ts.
 */
export type ItineraryScope = "main" | "additional";

/** Older tasks (and any task without a scope) belong to the main itinerary. */
export const taskScopeOf = (t: { itineraryScope?: string | null } | null | undefined): ItineraryScope =>
  t?.itineraryScope === "additional" ? "additional" : "main";

export const parseItineraryScope = (v: string | null | undefined): ItineraryScope | null =>
  v === "additional" ? "additional" : v === "main" ? "main" : null;

export const ITINERARY_SCOPE_LABEL: Record<ItineraryScope, string> = {
  main: "Main itinerary",
  additional: "Additional booking itinerary",
};

export const isTaskSection = (v: unknown): v is TaskSection =>
  typeof v === "string" && v in TASK_SECTION_LABEL;

const looseKey = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The single table section a department OWNS, matched loosely on the
 * department's code and name (HOTEL / "Accommodation", TRANSPORT, TICKETING /
 * "Airline", GUIDE, PERMIT, ACTIVITY_SUPPLIER / "Activities"). Returns null
 * for a department we don't recognise.
 */
export function sectionForDepartment(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): Exclude<TaskSection, "suppliers" | "operation"> | null {
  const keys = [looseKey(dept?.code), looseKey(dept?.name)].filter(Boolean);
  const has = (...needles: string[]) => keys.some((k) => needles.some((n) => k.includes(n)));
  // Deliberately forgiving about spelling: "Accomodation" / "Accommodation" / "Accomodations" all count.
  if (has("hotel", "accom", "acom", "lodg", "stay")) return "stay";
  if (has("transport", "transfer", "vehicle")) return "transport";
  if (has("ticket", "airline", "flight", "air")) return "flight";
  if (has("guide")) return "guide";
  if (has("permit")) return "permit";
  if (has("activit", "supplier")) return "activities";
  return null;
}

/** Does this department own the given section? (Activity Suppliers belong to the Activities department.) */
export function departmentOwnsSection(
  dept: { code?: string | null; name?: string | null } | null | undefined,
  section: TaskSection,
): boolean {
  // The whole-booking "Operation Team" task belongs to the Operations department (which owns no band).
  if (section === "operation") return departmentHandlesAllVendors(dept);
  const owned = sectionForDepartment(dept);
  return !!owned && owned === (section === "suppliers" ? "activities" : section);
}

/**
 * Is this the Operations back-office department? Matched loosely on code and name
 * ("Operation", "Operations", "OPS", "Tour Operations"). It owns no table section of its own.
 */
export function isOperationsDepartment(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): boolean {
  const keys = [looseKey(dept?.code), looseKey(dept?.name)].filter(Boolean);
  return keys.some((k) => k.includes("operation") || k === "ops");
}

/**
 * Departments that may email vendors / guides for EVERY section, like Reservation does: Operations.
 * A department that already owns a section (Stay, Transport, Flight ...) is unaffected.
 * Mirrors backend utils/task-section.util.ts.
 */
export function departmentHandlesAllVendors(
  dept: { code?: string | null; name?: string | null } | null | undefined,
): boolean {
  return sectionForDepartment(dept) === null && isOperationsDepartment(dept);
}

/** The message every department member sees for a new section task. */
export const sectionTaskHeadline = (bookingNumber: string | null | undefined) =>
  `You have a new task for booking file ${bookingNumber || "—"}`;

/** Opens the booking's Itinerary tab, scrolled to — and highlighting — the section the task was assigned from. */
export const sectionTaskHref = (
  bookingId: string,
  section: TaskSection,
  taskId: string,
  scope: ItineraryScope | string | null = "main",
) =>
  // An Operation Team task covers the whole booking — no band to scroll to, so it opens the task chat.
  // `scope` picks the Main / Additional booking itinerary tab the task was assigned from.
  section === "operation"
    ? `/bookings/${bookingId}?tab=communication&task=${taskId}`
    : `/bookings/${bookingId}?tab=itinerary&scope=${scope === "additional" ? "additional" : "main"}&section=${section}&task=${taskId}`;

/** Opens the task's chat on the booking's Communication tab. */
export const communicationTaskHref = (bookingId: string, taskId: string) =>
  `/bookings/${bookingId}?tab=communication&task=${taskId}`;

/**
 * "Final booking due — <hotel>": created automatically for Reservation 15 days before a hotel check-in
 * (no human author). Mirrors backend utils/final-booking-task.util.ts.
 */
export const FINAL_BOOKING_TASK_PREFIX = "Final booking due";
export const isFinalBookingTask = (t: {
  section?: string | null;
  authorId?: string | null;
  title?: string | null;
}): boolean => t.section === "stay" && !t.authorId && !!t.title?.startsWith(FINAL_BOOKING_TASK_PREFIX);
// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers: what did an amendment do to the booking's supplier LINES
// (hotels, transport, flights, guides, permits, activity suppliers)?
//
// No Nest / TypeORM imports on purpose, so every rule can be unit tested in
// isolation (see booking-amend-lines.util.spec.ts).
//
// Why this exists
// ───────────────
// The Itinerary table pairs the Nth selection of a day with the Nth
// supplier-status row of that type + day (rows ordered by created_at). So when
// an amendment adds / replaces / removes a selection, the rows must follow:
//   • a NEW line        → a fresh row, status Pending
//   • an UPDATED line   → its row goes back to Pending (needs re-confirming)
//   • a REMOVED line    → its row is dropped
//   • an UNTOUCHED line → keeps its row and its status exactly as it was
// Without this, a replaced hotel would silently inherit the old hotel's
// "Confirmed" status, and nobody would be told there is something to confirm.
// ─────────────────────────────────────────────────────────────────────────────

import { daysEqual } from './booking-revision.util';
import type { TaskSection } from './task-section.util';

export type AmendSupplierType = 'hotel' | 'transport' | 'flight' | 'guide';

export interface AmendLineSpec {
  /** Key of the list on an itinerary day, e.g. `hotelSelections`. */
  selectionKey: string;
  /** Department Dashboard line-key prefix, e.g. `HOTEL` (keys look like `HOTEL:2:0`). */
  code: string;
  /** The Itinerary-table band (and so the department) that owns this kind of line. */
  section: TaskSection;
  /** Singular noun used in messages. */
  noun: string;
  /** Set when the line is tracked in booking_supplier_statuses. Permits / activity suppliers are not. */
  supplierType?: AmendSupplierType;
}

/**
 * Kept in step with the Department Dashboard (`buildItems`) and the supplier
 * seeding (`BookingSupplierStatusService#autoSeedFromItinerary`): same lists,
 * same order of items within a day.
 */
export const AMEND_LINE_SPECS: readonly AmendLineSpec[] = [
  { selectionKey: 'hotelSelections', code: 'HOTEL', section: 'stay', noun: 'Hotel', supplierType: 'hotel' },
  { selectionKey: 'transportSelections', code: 'TRANSPORT', section: 'transport', noun: 'Transport', supplierType: 'transport' },
  { selectionKey: 'airlineSelections', code: 'TICKETING', section: 'flight', noun: 'Flight', supplierType: 'flight' },
  { selectionKey: 'guideSelections', code: 'GUIDE', section: 'guide', noun: 'Guide', supplierType: 'guide' },
  { selectionKey: 'permitSelections', code: 'PERMIT', section: 'permit', noun: 'Permit' },
  { selectionKey: 'activitySupplierSelections', code: 'ACTIVITY_SUPPLIER', section: 'suppliers', noun: 'Activity supplier' },
];

export type AmendSlotState = 'same' | 'changed' | 'added';

export interface AmendLineSlot {
  /** Position in the day's list AFTER the amendment. */
  newIndex: number;
  /** Position in the day's list BEFORE the amendment (null for a brand-new line). */
  oldIndex: number | null;
  state: AmendSlotState;
  /** The line as it is after the amendment. */
  item: any;
}

export interface AmendLinePlan {
  spec: AmendLineSpec;
  dayNumber: number;
  /** Multi-package bookings: the package this day belongs to (null on single-package bookings). */
  packageItineraryId: string | null;
  overlapPackageItineraryId: string | null;
  /** The day's lines before the amendment, in order. */
  oldItems: any[];
  /** One entry per line AFTER the amendment, in order. */
  slots: AmendLineSlot[];
  /** Lines that existed before and are gone now. */
  removed: { oldIndex: number; item: any }[];
  /** True when status rows / dashboard overrides have to be brought in step with the new list. */
  needsSync: boolean;
}

export interface AmendLineNotice {
  section: TaskSection;
  noun: string;
  label: string;
  dayNumber: number;
  kind: 'added' | 'updated' | 'removed';
  packageItineraryId: string | null;
  overlapPackageItineraryId: string | null;
}

// ── Reading a line ──────────────────────────────────────────────────────────

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

/** A short human name for a line: "Hyatt Regency", "Qatar Airways (QR 645)". */
export function lineLabel(spec: AmendLineSpec, item: any): string {
  const name =
    [item?.vendorName, item?.hotelName, item?.serviceName, item?.permitName, item?.activityName, item?.name, item?.title]
      .map(text)
      .find(Boolean) || 'item';
  if (spec.supplierType === 'flight' && text(item?.flightNumber)) return `${name} (${text(item.flightNumber)})`;
  return name;
}

/** Who/what a line is: its vendor (or service) id when it has one, otherwise its name. Same id + new details = the line was UPDATED. */
function identityOf(spec: AmendLineSpec, item: any): string {
  const id = text(spec.supplierType === 'guide' ? (item?.serviceId ?? item?.vendorId) : (item?.vendorId ?? item?.serviceId));
  if (id) return `id:${id}`;
  const name = [item?.vendorName, item?.hotelName, item?.serviceName, item?.permitName, item?.activityName, item?.name, item?.title]
    .map(text)
    .find(Boolean);
  return `name:${(name ?? '').toLowerCase()}`;
}

/** The columns a supplier-status row is seeded with — identical to BookingSupplierStatusService#autoSeedFromItinerary. */
export function seedFieldsFor(
  spec: AmendLineSpec,
  item: any,
): { supplierName: string; vendorId: string | null; date: Date | null } {
  const type = spec.supplierType;
  let supplierName: string;
  let vendorId: string | null;
  let date: Date | null = null;
  if (type === 'guide') {
    supplierName = text(item?.serviceName);
    vendorId = item?.serviceId ?? null;
  } else if (type === 'flight') {
    supplierName = `${text(item?.vendorName)}${text(item?.flightNumber) ? ` (${text(item.flightNumber)})` : ''}`.trim();
    vendorId = item?.vendorId ?? null;
  } else {
    supplierName = text(item?.vendorName);
    vendorId = item?.vendorId ?? null;
    if (type === 'hotel' && item?.checkIn) {
      const d = new Date(item.checkIn);
      date = Number.isNaN(d.getTime()) ? null : d;
    }
  }
  // supplier_name is NOT NULL — never let a nameless selection break the whole sync.
  return { supplierName: supplierName || lineLabel(spec, item), vendorId, date };
}

// ── Planning ────────────────────────────────────────────────────────────────

const asList = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/**
 * For every changed day and every kind of line, works out which lines are the
 * same, updated, added or removed.
 *
 * Matching (per day, per kind), in this order:
 *   1. identical line (ignoring UI bookkeeping)            → same
 *   2. same vendor / service id (or name) but other details → updated
 *   3. left over in the new list                            → added
 *   4. left over in the old list                            → removed
 */
export function planAmendedLines(beforeDays: any[], afterDays: any[], changedDayNumbers: number[]): AmendLinePlan[] {
  const plans: AmendLinePlan[] = [];
  const findDay = (days: any[], n: number) => asList(days).find((d) => Number(d?.dayNumber) === n);

  for (const dayNumber of changedDayNumbers) {
    const before = findDay(beforeDays, dayNumber);
    const after = findDay(afterDays, dayNumber);
    if (!after) continue;

    for (const spec of AMEND_LINE_SPECS) {
      const oldItems = asList(before?.[spec.selectionKey]);
      const newItems = asList(after?.[spec.selectionKey]);
      if (oldItems.length === 0 && newItems.length === 0) continue;

      const usedOld = new Set<number>();
      const matchedOld: (number | null)[] = newItems.map(() => null);
      const state: AmendSlotState[] = newItems.map(() => 'added');

      // 1. identical
      newItems.forEach((n, i) => {
        const j = oldItems.findIndex((o, k) => !usedOld.has(k) && daysEqual(o, n));
        if (j >= 0) {
          usedOld.add(j);
          matchedOld[i] = j;
          state[i] = 'same';
        }
      });
      // 2. same vendor, other details
      newItems.forEach((n, i) => {
        if (matchedOld[i] !== null) return;
        const id = identityOf(spec, n);
        const j = oldItems.findIndex((o, k) => !usedOld.has(k) && identityOf(spec, o) === id);
        if (j >= 0) {
          usedOld.add(j);
          matchedOld[i] = j;
          state[i] = 'changed';
        }
      });

      const slots: AmendLineSlot[] = newItems.map((item, i) => ({
        newIndex: i,
        oldIndex: matchedOld[i],
        state: state[i],
        item,
      }));
      const removed = oldItems.map((item, oldIndex) => ({ oldIndex, item })).filter((r) => !usedOld.has(r.oldIndex));
      const needsSync = removed.length > 0 || slots.some((s) => s.state !== 'same' || s.oldIndex !== s.newIndex);
      if (!needsSync) continue;

      plans.push({
        spec,
        dayNumber,
        packageItineraryId: after?.packageItineraryId ?? after?._packageItineraryId ?? null,
        overlapPackageItineraryId: after?._overlapPackageItineraryId ?? null,
        oldItems,
        slots,
        removed,
        needsSync,
      });
    }
  }
  return plans;
}

/** One notice per added / updated / removed line — what the departments are told. */
export function noticesFromPlans(plans: AmendLinePlan[]): AmendLineNotice[] {
  const out: AmendLineNotice[] = [];
  for (const p of plans) {
    const base = {
      section: p.spec.section,
      noun: p.spec.noun,
      dayNumber: p.dayNumber,
      packageItineraryId: p.packageItineraryId,
      overlapPackageItineraryId: p.overlapPackageItineraryId,
    };
    for (const s of p.slots) {
      if (s.state === 'added') out.push({ ...base, kind: 'added', label: lineLabel(p.spec, s.item) });
      else if (s.state === 'changed') out.push({ ...base, kind: 'updated', label: lineLabel(p.spec, s.item) });
    }
    for (const r of p.removed) out.push({ ...base, kind: 'removed', label: lineLabel(p.spec, r.item) });
  }
  return out;
}

/** "New hotel Hyatt (Day 2) added — status Pending". */
export function describeNotice(n: AmendLineNotice): string {
  const day = n.dayNumber ? ` (Day ${n.dayNumber})` : '';
  const noun = n.noun.toLowerCase();
  const tracked = n.section !== 'permit' && n.section !== 'suppliers';
  if (n.kind === 'added') return `New ${noun} ${n.label}${day} added${tracked ? ' — status Pending' : ''}`;
  if (n.kind === 'updated') return `${n.noun} ${n.label}${day} updated${tracked ? ' — status back to Pending, please re-confirm' : ''}`;
  return `${n.noun} ${n.label}${day} removed`;
}

// ── Dashboard per-row overrides (bookings.line_statuses) ────────────────────

/** Stored in `bookings.line_statuses` for a line that an amendment sent back to "needs confirming". */
export const PENDING_LINE_STATUS = 'pending';

/** Line kinds whose confirmation an amendment resets: Hotel, Transport, Ticketing (flights), Guide, Permit. */
export const PENDING_TRACKED_CODES: ReadonlySet<string> = new Set(['HOTEL', 'TRANSPORT', 'TICKETING', 'GUIDE', 'PERMIT']);

/** Overrides that mean "this line is NOT confirmed" on purpose — an amendment never overwrites them. */
const KEEP_OVERRIDES = new Set(['cancelled', 'not_available', 'wait_listed']);

/**
 * Trip-detail changes (see TripChangeLine.field) that affect every booked service, so all of them have to be
 * confirmed again: the travel dates, the number of travellers (adults / children / infants / total), a traveller
 * added or removed, and the room sharing. Correcting a traveller's details (spelling, passport …) does not.
 */
const STATUS_RESETTING_TRIP_FIELDS = new Set([
  'departureDate', 'returnDate', 'adultsCount', 'childrenCount', 'infantsCount', 'paxSize', 'paxAdded', 'paxRemoved', 'roomAssignments',
]);

export function tripChangeResetsStatuses(trip: { field: string }[] | null | undefined): boolean {
  return (trip ?? []).some((t) => STATUS_RESETTING_TRIP_FIELDS.has(t.field));
}

/**
 * The `line_statuses` map with EVERY hotel, transport, flight, guide and permit line of the booking set to
 * 'pending' — except lines deliberately marked cancelled / not available / wait listed, which stay as they are.
 * Returns null when nothing would change (so the caller leaves the column alone).
 */
export function pendingOverridesForAllLines(
  current: Record<string, string> | null | undefined,
  days: any[] | null | undefined,
): Record<string, string> | null {
  const base: Record<string, string> = { ...(current ?? {}) };
  const next: Record<string, string> = { ...base };
  for (const day of asList(days)) {
    const dayNumber = Number(day?.dayNumber);
    if (!Number.isInteger(dayNumber)) continue;
    for (const spec of AMEND_LINE_SPECS) {
      if (!PENDING_TRACKED_CODES.has(spec.code)) continue;
      asList(day?.[spec.selectionKey]).forEach((_, i) => {
        const key = `${spec.code}:${dayNumber}:${i}`;
        if (KEEP_OVERRIDES.has(next[key])) return;
        next[key] = PENDING_LINE_STATUS;
      });
    }
  }
  const same = Object.keys(base).length === Object.keys(next).length && Object.keys(base).every((k) => base[k] === next[k]);
  return same ? null : next;
}

/**
 * An additional booking takes a Confirmed booking back to Tentative. Lines with no override of their own (flights,
 * permits …) only SHOW Confirmed because the booking itself is Confirmed, so they would all flip to Pending the
 * moment the booking status changes. This writes 'confirmed' for every line of the days that were already there
 * (`skipDayNumbers` = the new days, whose lines stay Pending), so only the new lines need confirming.
 * Returns null when nothing changes.
 */
export function freezeConfirmedLineStatuses(
  current: Record<string, string> | null | undefined,
  days: any[] | null | undefined,
  skipDayNumbers: number[],
): Record<string, string> | null {
  const next: Record<string, string> = { ...(current ?? {}) };
  let changed = false;
  for (const day of asList(days)) {
    const dayNumber = Number(day?.dayNumber);
    if (!Number.isInteger(dayNumber) || skipDayNumbers.includes(dayNumber)) continue;
    for (const spec of AMEND_LINE_SPECS) {
      asList(day?.[spec.selectionKey]).forEach((_, i) => {
        const key = `${spec.code}:${dayNumber}:${i}`;
        if (next[key] === undefined) {
          next[key] = 'confirmed';
          changed = true;
        }
      });
    }
  }
  return changed ? next : null;
}

/**
 * `bookings.line_statuses` is keyed `<CODE>:<day>:<index>` (e.g. `HOTEL:2:0`), so when lines are
 * added / removed / reordered the overrides have to move with their lines. Untouched lines keep their
 * override at their new position; removed lines lose theirs; updated and new Hotel / Transport / Flight /
 * Guide / Permit lines are marked 'pending' (they have to be confirmed again). Returns null when
 * nothing about the overrides changes (so the caller leaves the column alone).
 */
export function remapLineStatuses(
  current: Record<string, string> | null | undefined,
  plans: AmendLinePlan[],
): Record<string, string> | null {
  const base: Record<string, string> = { ...(current ?? {}) };
  const next: Record<string, string> = { ...base };

  for (const plan of plans) {
    if (!plan.needsSync) continue;
    const prefix = `${plan.spec.code}:${plan.dayNumber}:`;
    const previous = new Map<number, string>();
    for (const key of Object.keys(next)) {
      if (!key.startsWith(prefix)) continue;
      const idx = Number(key.slice(prefix.length));
      if (Number.isInteger(idx)) previous.set(idx, next[key]);
      delete next[key];
    }
    for (const slot of plan.slots) {
      if (slot.state === 'same' && slot.oldIndex !== null && previous.has(slot.oldIndex)) {
        next[`${prefix}${slot.newIndex}`] = previous.get(slot.oldIndex)!;
      } else if (slot.state !== 'same' && PENDING_TRACKED_CODES.has(plan.spec.code)) {
        // An updated / new line must be confirmed again. Writing 'pending' (instead of just dropping the override)
        // matters for flights and permits, which otherwise fall back to the booking's own Confirmed status.
        next[`${prefix}${slot.newIndex}`] = PENDING_LINE_STATUS;
      }
    }
  }

  const same = Object.keys(base).length === Object.keys(next).length && Object.keys(base).every((k) => base[k] === next[k]);
  return same ? null : next;
}

// ── Edit page: lines whose details were edited in place ─────────────────────

export interface UpdatedLine {
  spec: AmendLineSpec;
  dayNumber: number;
  /** Position of the line in the day's list AFTER the edit (the `<CODE>:<day>:<index>` key). */
  index: number;
  /** The line as it was before the edit. */
  oldItem: any;
  /** All lines of that kind on that day BEFORE the edit (to find the matching status row). */
  oldItems: any[];
  /** The line as it is after the edit. */
  item: any;
}

/**
 * Edit page saves: which existing lines had their details changed (same vendor / service, other details — a room,
 * dates, a flight number …) or were swapped for another vendor in the same place? Those have to be confirmed again.
 *
 * Deliberately conservative — brand-new lines, removed lines and untouched lines are not reported, and when the days
 * themselves were added / removed / renumbered (so day numbers no longer point at the same day) nothing is reported.
 */
export function findUpdatedLines(beforeDays: any[] | null | undefined, afterDays: any[] | null | undefined): UpdatedLine[] {
  const before = asList(beforeDays);
  const after = asList(afterDays);
  const nums = (days: any[]) => days.map((d) => Number(d?.dayNumber));
  const sameNumbers = JSON.stringify(nums(before)) === JSON.stringify(nums(after));
  if (!sameNumbers || nums(after).some((n) => !Number.isInteger(n))) return [];

  const changedDayNumbers = after
    .filter((d, i) => !daysEqual(before[i], d))
    .map((d) => Number(d.dayNumber));
  if (changedDayNumbers.length === 0) return [];

  const out: UpdatedLine[] = [];
  for (const plan of planAmendedLines(before, after, changedDayNumbers)) {
    if (!PENDING_TRACKED_CODES.has(plan.spec.code)) continue;
    // A line swapped for a different vendor shows up as one 'added' + one 'removed'; pair them in order.
    const spareRemoved = plan.removed.map((r) => r.item);
    for (const slot of plan.slots) {
      if (slot.state === 'changed' && slot.oldIndex !== null) {
        out.push({ spec: plan.spec, dayNumber: plan.dayNumber, index: slot.newIndex, oldItem: plan.oldItems[slot.oldIndex], oldItems: plan.oldItems, item: slot.item });
      } else if (slot.state === 'added' && spareRemoved.length > 0) {
        out.push({ spec: plan.spec, dayNumber: plan.dayNumber, index: slot.newIndex, oldItem: spareRemoved.shift(), oldItems: plan.oldItems, item: slot.item });
      }
    }
  }
  return out;
}

/**
 * `line_statuses` with the given updated lines set to 'pending' — except lines deliberately marked cancelled /
 * not available / wait listed, which stay as they are. Returns null when nothing changes.
 */
export function pendingOverridesForLines(
  current: Record<string, string> | null | undefined,
  lines: UpdatedLine[],
): Record<string, string> | null {
  const next: Record<string, string> = { ...(current ?? {}) };
  let changed = false;
  for (const l of lines) {
    const key = `${l.spec.code}:${l.dayNumber}:${l.index}`;
    if (KEEP_OVERRIDES.has(next[key]) || next[key] === PENDING_LINE_STATUS) continue;
    next[key] = PENDING_LINE_STATUS;
    changed = true;
  }
  return changed ? next : null;
}

// ── Lining the existing status rows up with the old lines ───────────────────

export interface SupplierRowLike {
  id: string;
  vendorId: string | null;
  supplierName: string;
}

/**
 * Which existing status row belongs to which OLD line. Matched by vendor / service id (or the seeded
 * name) first; whatever is left falls back to position, which is how the Itinerary table pairs them.
 * A row that matches nothing is left alone by the caller (e.g. a line added by hand).
 */
export function alignRowsToItems<R extends SupplierRowLike>(spec: AmendLineSpec, oldItems: any[], rows: R[]): (R | null)[] {
  const used = new Set<string>();
  const out: (R | null)[] = oldItems.map(() => null);

  oldItems.forEach((item, j) => {
    const { supplierName, vendorId } = seedFieldsFor(spec, item);
    const found = rows.find((r) => {
      if (used.has(r.id)) return false;
      if (vendorId) return r.vendorId === vendorId;
      return text(r.supplierName).toLowerCase() === supplierName.toLowerCase();
    });
    if (found) {
      used.add(found.id);
      out[j] = found;
    }
  });
  oldItems.forEach((_, j) => {
    if (out[j]) return;
    const byPosition = rows[j];
    if (byPosition && !used.has(byPosition.id)) {
      used.add(byPosition.id);
      out[j] = byPosition;
    }
  });
  return out;
}

/**
 * Do the status rows of a day have to be re-stamped (created_at) so that "Nth row ↔ Nth line" still
 * holds? Only when the surviving rows changed their relative order, or a new row has to sit before a
 * surviving one. Otherwise new rows are simply appended after the existing ones.
 */
export function needsRestamp(finalOrder: { existingRank: number | null }[]): boolean {
  const ranks = finalOrder.map((f) => f.existingRank).filter((r): r is number => r !== null);
  const increasing = ranks.every((r, i) => i === 0 || r > ranks[i - 1]);
  const lastExisting = finalOrder.map((f) => f.existingRank !== null).lastIndexOf(true);
  const firstNew = finalOrder.findIndex((f) => f.existingRank === null);
  const newOnlyAfter = firstNew === -1 || lastExisting === -1 || firstNew > lastExisting;
  return !(increasing && newOnlyAfter);
}

/** Does this task (possibly for ONE package of a multi-package booking) cover a changed line? */
export function taskCoversLine(task: { itineraryId?: string | null }, line: AmendLineNotice): boolean {
  if (!task.itineraryId) return true; // whole-booking request
  if (!line.packageItineraryId && !line.overlapPackageItineraryId) return true; // single-package booking
  return task.itineraryId === line.packageItineraryId || task.itineraryId === line.overlapPackageItineraryId;
}
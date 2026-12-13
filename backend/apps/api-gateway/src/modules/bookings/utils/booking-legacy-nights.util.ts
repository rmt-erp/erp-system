// ─────────────────────────────────────────────────────────────────────────────
// Pre night / post night picked on the NEW BOOKING page → tagged itinerary days.
//
// Background
// ----------
// Nights added on the Edit page, or with "Additional booking", are stored as ordinary days inside
// Booking.itinerarySnapshot, marked with `_nightExtension: 'pre' | 'post'`. The booking's Itinerary tab splits
// those marked days into "Additional booking itinerary" and the Additional booking window lists them as
// existing nights.
//
// Nights picked on the New Booking page used to be stored differently: next to the snapshot, in
// Booking.addedItems (keyed by day number, plus `_insertedDayNumbers` for the leading pre nights). The snapshot
// itself never contained them, so they never reached the Additional booking itinerary / window, while the Cost
// Breakdown (which merges addedItems) still counted them.
//
// This file converts that old shape into the canonical one the Edit page already produces:
//
//     itinerarySnapshot = [pre night…] original days… [post night…]      (numbered 1..N, nights tagged)
//     addedItems        = { _editor: { version: 2, originalDays, originalItineraryIds } }
//
// It is the same merge the Edit page performs when it opens such a booking (buildLegacyWorkingDays in
// frontend booking-days.ts), so a converted booking looks exactly like the Edit page already showed it.
//
// Pure on purpose (no Nest / TypeORM): used when a booking is created and by the one-off conversion of the
// bookings that already exist, and unit tested in isolation. Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import { DayMap } from './booking-additional.util';
import { toIsoDate } from './booking-trip-amend.util';

/** Reserved keys inside Booking.addedItems — same values the Edit page and the booking page use. */
export const EDITOR_KEY = '_editor';
export const INSERTED_DAYS_KEY = '_insertedDayNumbers';

const SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const isPlainObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A day that is a pre / post night added with the night feature. */
export const isNightDay = (d: any): boolean => isPlainObject(d) && (d._nightExtension === 'pre' || d._nightExtension === 'post');

/** The Edit page's new storage shape: the snapshot IS the working day list. */
export function isNewShape(addedItems: any, snapshot: any): boolean {
  return isPlainObject(addedItems) && addedItems[EDITOR_KEY]?.version === 2 && Array.isArray(snapshot);
}

/** Entries of addedItems that are days (the reserved keys and anything that is not a day object are skipped). */
function addedDaysOf(addedItems: any): Record<number, any> {
  const out: Record<number, any> = {};
  if (!isPlainObject(addedItems)) return out;
  for (const [k, v] of Object.entries(addedItems)) {
    if (k === INSERTED_DAYS_KEY || k === EDITOR_KEY) continue;
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && isPlainObject(v)) out[n] = v;
  }
  return out;
}

/** True when the booking still keeps pre / post nights only in addedItems (old shape) and so needs converting. */
export function hasLegacyNights(addedItems: any, snapshot: any): boolean {
  if (isNewShape(addedItems, snapshot)) return false;
  return Object.values(addedDaysOf(addedItems)).some(isNightDay);
}

function emptyDay(dayNumber: number): any {
  return {
    _manualDay: true,
    dayNumber,
    title: null,
    activities: [],
    notes: null,
    hotelSelections: [],
    transportSelections: [],
    airlineSelections: [],
    guideSelections: [],
    permitSelections: [],
    activitySelections: [],
    activitySupplierSelections: [],
    images: [],
  };
}

function countItems(day: any): number {
  let n = (Array.isArray(day?.activities) ? day.activities : []).filter((a: any) => a?.type === 'custom' && !a?._fromPackage).length;
  for (const key of SELECTION_KEYS) n += (Array.isArray(day?.[key]) ? day[key] : []).length;
  return n;
}

/** Inclusive number of calendar days between two YYYY-MM-DD dates (0 when unset / invalid). */
function spanDays(dep: unknown, ret: unknown): number {
  const a = toIsoDate(dep);
  const b = toIsoDate(ret);
  if (!a || !b) return 0;
  const diff = Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;
  return diff > 0 ? diff : 0;
}

export type LegacyNightsResult =
  | {
      status: 'converted';
      /** The full day list, numbered 1..N, nights tagged. Goes into Booking.itinerarySnapshot. */
      days: any[];
      /** Old snapshot day number → new day number, ONLY for original days whose number changes (pre nights shift them). */
      mapping: DayMap;
      /** What goes into Booking.addedItems (the Edit page's new shape). */
      addedItems: Record<string, any>;
      preNights: number;
      postNights: number;
    }
  | {
      status: 'skipped';
      /** Why the booking is left exactly as it is. */
      reason: 'not-legacy' | 'no-days' | 'corrupt-days' | 'has-deleted-days' | 'bad-day-numbers';
    };

/**
 * Converts one booking from the old shape (nights in addedItems) to the canonical one.
 *
 *   itinerarySnapshot   the days as stored today (nights NOT in it)
 *   addedItems          the old-shape addedItems (day-number keyed days + `_insertedDayNumbers`)
 *   deletedDayNumbers   persisted deletions of the older Edit page. A booking that has any is skipped: its stored
 *                       statuses / vouchers may be keyed to the raw numbering, and guessing would be unsafe.
 *   originalItineraryIds the itineraries the booking was made from (kept as the "as originally booked" baseline)
 *
 * Returns `skipped` (nothing to write) for anything that is not an old-shape booking with nights.
 */
export function canonicalizeLegacyNights(input: {
  itinerarySnapshot: any[] | null | undefined;
  addedItems: any;
  deletedDayNumbers?: number[] | null;
  originalItineraryIds?: string[] | null;
  departureDate?: unknown;
  returnDate?: unknown;
  /** Booking creation: also convert when addedItems holds ordinary items (no nights), so they reach the itinerary. */
  includeAddedItems?: boolean;
}): LegacyNightsResult {
  const snapshot = Array.isArray(input.itinerarySnapshot) ? input.itinerarySnapshot : [];
  const hasAddedItems = !!input.includeAddedItems && Object.values(addedDaysOf(input.addedItems)).some((d) => countItems(d) > 0);
  if (!hasAddedItems && !hasLegacyNights(input.addedItems, input.itinerarySnapshot)) return { status: 'skipped', reason: 'not-legacy' };
  if (snapshot.length === 0) return { status: 'skipped', reason: 'no-days' };
  if (snapshot.some((d) => !isPlainObject(d))) return { status: 'skipped', reason: 'corrupt-days' };
  if ((input.deletedDayNumbers ?? []).length > 0) return { status: 'skipped', reason: 'has-deleted-days' };
  if (snapshot.some((d) => !Number.isInteger(Number(d.dayNumber)))) return { status: 'skipped', reason: 'bad-day-numbers' };

  const addedDays = addedDaysOf(input.addedItems);
  const rawInserted = input.addedItems?.[INSERTED_DAYS_KEY];
  const inserted: number[] = Array.isArray(rawInserted)
    ? Array.from(new Set<number>(rawInserted.map(Number).filter((n: number) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
    : [];

  // The trip's own days, numbered 1..n in order. `__old` remembers the number each one has TODAY, so the
  // old → new map can be built at the end.
  const base: any[] = [...snapshot]
    .sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber))
    .map((d, i) => {
      const c: any = clone(d);
      const pkgId = c._packageItineraryId ?? c.packageItineraryId;
      const pkgTitle = c._packageTitle ?? c.packageTitle;
      if (pkgId) c._packageItineraryId = pkgId;
      if (pkgTitle) c._packageTitle = pkgTitle;
      c.__old = Number(d.dayNumber);
      c.dayNumber = i + 1;
      return c;
    });

  // Leading pre nights: the trip's days skip the inserted numbers.
  let display = base;
  if (inserted.length) {
    const skip = new Set(inserted);
    const total = base.length + skip.size;
    const out: any[] = [];
    let next = 0;
    for (let n = 1; n <= total && next < base.length; n++) {
      if (skip.has(n)) continue;
      out.push({ ...base[next++], dayNumber: n });
    }
    display = out;
  }

  const originalMax = display.length + inserted.length;
  const impliedMax = Math.max(originalMax, spanDays(input.departureDate, input.returnDate) || originalMax);
  const nums = new Set<number>();
  for (let n = 1; n <= impliedMax; n++) nums.add(n);
  for (const k of Object.keys(addedDays)) nums.add(Number(k));

  const byNumber = new Map<number, any>(display.map((d) => [d.dayNumber, d]));
  const merged: any[] = Array.from(nums)
    .sort((a, b) => a - b)
    .map((n) => {
      const original = byNumber.get(n);
      const added = addedDays[n] ? clone(addedDays[n]) : undefined;
      if (!original) {
        if (added) return added;
        return { ...emptyDay(n), __implied: true };
      }
      if (!added) return original;
      const out: any = { ...original };
      for (const key of SELECTION_KEYS) out[key] = [...(Array.isArray(original[key]) ? original[key] : []), ...(Array.isArray(added[key]) ? added[key] : [])];
      return out;
    });

  // Days that exist only because the travel dates are longer than the itinerary, and carry nothing, are not real
  // days: they are left out when they trail the trip (they never shift another day's number).
  while (merged.length && merged[merged.length - 1].__implied && countItems(merged[merged.length - 1]) === 0) merged.pop();

  const mapping: DayMap = new Map();
  let preNights = 0;
  let postNights = 0;
  const days = merged.map((d, i) => {
    const n = i + 1;
    const { __old, __implied: _drop, ...rest } = d;
    if (Number.isInteger(__old) && __old !== n) mapping.set(__old, n);
    const out: any = { ...rest, dayNumber: n };
    out.activities = Array.isArray(out.activities) ? out.activities : [];
    out.images = Array.isArray(out.images) ? out.images : [];
    for (const key of SELECTION_KEYS) out[key] = Array.isArray(out[key]) ? out[key] : [];
    if (out._nightExtension === 'pre') preNights++;
    else if (out._nightExtension === 'post') postNights++;
    return out;
  });

  return {
    status: 'converted',
    days,
    mapping,
    addedItems: {
      [EDITOR_KEY]: {
        version: 2,
        originalDays: clone(days),
        originalItineraryIds: Array.isArray(input.originalItineraryIds) ? [...input.originalItineraryIds] : [],
      },
    },
    preNights,
    postNights,
  };
}
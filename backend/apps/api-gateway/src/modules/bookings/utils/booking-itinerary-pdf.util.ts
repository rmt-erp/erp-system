// ─────────────────────────────────────────────────────────────────────────────
// Booking PDF page — pure helpers (no Nest / TypeORM).
//
// The booking PDF page renders through the SAME engine as the itinerary PDF page
// (ItineraryPdfService). That engine wants an Itinerary-shaped object plus a day
// list. These helpers work out the two things that differ for a booking:
//
//   1. WHICH DAYS are the booking's current plan — the same rule the frontend uses
//      (useBookingLatestPricing.tsx → "Working days"):
//        • new shape  (addedItems._editor.version === 2): itinerarySnapshot IS the
//          working day list (repaired from _editor.originalDays if it is corrupt);
//        • old shape: the frozen snapshot, minus deletedDayNumbers, plus any blank
//          inserted days / added items / days implied by the travel dates
//          (buildLegacyWorkingDays in frontend booking-days.ts).
//
//   2. WHERE the pricing extras come from — agents and tour leaders live on the
//      SOURCE itineraries, not on the booking, and are combined exactly like the
//      frontend's combineItinerariesForBooking: agents unioned, tour leader on if
//      any source has one, tour leader count summed, tour leader rooms concatenated.
//
// Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import { MarkupPackage, packageMarkupFields } from '../../itinerary/utils/booking-markup.util';
import { EDITOR_KEY, INSERTED_DAYS_KEY } from './booking-legacy-nights.util';
import { daysBetween, toIsoDate } from './booking-trip-amend.util';

const SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

const isPlainObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

const asArray = (v: unknown): any[] => (Array.isArray(v) ? v : []);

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

/**
 * Sorts by dayNumber, renumbers 1..N, makes sure every selection array exists and mirrors the
 * package tags under both spellings. Same shape the frontend's normalizeDays produces (minus the
 * per-item package tagging, which the PDF never reads).
 */
export function normalizeWorkingDays(days: any[] | null | undefined): any[] {
  return asArray(days)
    .filter(isPlainObject)
    .sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber))
    .map((raw, i) => {
      const next: any = { ...raw, dayNumber: i + 1 };
      next.activities = asArray(raw.activities);
      for (const key of SELECTION_KEYS) next[key] = asArray(raw[key]);
      if (!Array.isArray(next.images)) next.images = [];
      const pkgId = raw._packageItineraryId ?? raw.packageItineraryId;
      const pkgTitle = raw._packageTitle ?? raw.packageTitle;
      if (pkgId) {
        next._packageItineraryId = pkgId;
        next.packageItineraryId = pkgId;
      }
      if (pkgTitle) {
        next._packageTitle = pkgTitle;
        next.packageTitle = pkgTitle;
      }
      return next;
    });
}

export interface BookingDaysInput {
  itinerarySnapshot?: any;
  addedItems?: any;
  deletedDayNumbers?: number[] | null;
  departureDate?: unknown;
  returnDate?: unknown;
}

/** Entries of addedItems that are days (reserved keys and anything that is not a day object are skipped). */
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

/** Port of the frontend's buildLegacyWorkingDays (booking-days.ts). */
function buildLegacyWorkingDays(opts: {
  frozenDays: any[];
  deletedDayNumbers: number[];
  insertedDayNumbers: number[];
  addedDays: Record<number, any>;
  departureDate: string | null;
  returnDate: string | null;
}): any[] {
  const { frozenDays, deletedDayNumbers, insertedDayNumbers, addedDays, departureDate, returnDate } = opts;

  const sorted = [...frozenDays].filter(isPlainObject).sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber));
  const dropped = new Set(deletedDayNumbers);
  const base = sorted.filter((d) => !dropped.has(Number(d.dayNumber))).map((d, i) => ({ ...d, dayNumber: i + 1 }));

  let display: any[] = base;
  if (insertedDayNumbers.length) {
    const inserted = new Set(insertedDayNumbers);
    const total = base.length + inserted.size;
    const out: any[] = [];
    let next = 0;
    for (let n = 1; n <= total && next < base.length; n++) {
      if (inserted.has(n)) continue;
      out.push({ ...base[next++], dayNumber: n });
    }
    display = out;
  }

  const originalMax = display.length + insertedDayNumbers.length;
  const dep = toIsoDate(departureDate);
  const ret = toIsoDate(returnDate);
  const span = dep && ret ? Math.max(daysBetween(dep, ret) + 1, 0) : 0;
  const impliedMax = Math.max(originalMax, span || originalMax);
  const nums = new Set<number>();
  for (let n = 1; n <= impliedMax; n++) nums.add(n);
  for (const k of Object.keys(addedDays)) nums.add(Number(k));

  const byNumber = new Map<number, any>(display.map((d) => [d.dayNumber, d]));
  const merged = Array.from(nums)
    .sort((a, b) => a - b)
    .map((n) => {
      const original = byNumber.get(n);
      const added = addedDays[n];
      if (!original) return added ?? emptyDay(n);
      if (!added) return original;
      const out: any = { ...original };
      for (const key of SELECTION_KEYS) out[key] = [...asArray(original[key]), ...asArray(added[key])];
      return out;
    });

  return normalizeWorkingDays(merged);
}

/**
 * The booking's CURRENT day list — what the booking page's Itinerary tab shows and prices.
 *
 * @param fallbackDays only used for an old-shape booking whose snapshot is empty (the live days of
 *                     its primary source itinerary, same fallback the old PDF flow used).
 */
export function resolveBookingWorkingDays(booking: BookingDaysInput, fallbackDays: any[] = []): any[] {
  const snapshot: any[] | null = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : null;
  const addedItems = isPlainObject(booking.addedItems) ? booking.addedItems : {};
  const editor = addedItems[EDITOR_KEY];

  if (editor?.version === 2 && snapshot) {
    const corrupt = snapshot.some((d) => !isPlainObject(d));
    const source = corrupt && Array.isArray(editor.originalDays) ? editor.originalDays : snapshot;
    return normalizeWorkingDays(source);
  }

  const frozen = snapshot?.length ? snapshot : fallbackDays;
  const mirrored = frozen.filter(isPlainObject).map((d) => ({
    ...d,
    _packageItineraryId: d._packageItineraryId ?? d.packageItineraryId,
    _packageTitle: d._packageTitle ?? d.packageTitle,
  }));

  const rawInserted = addedItems[INSERTED_DAYS_KEY];
  const insertedDayNumbers: number[] = Array.isArray(rawInserted)
    ? Array.from(new Set<number>(rawInserted.map(Number).filter((n) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
    : [];

  return buildLegacyWorkingDays({
    frozenDays: mirrored,
    deletedDayNumbers: asArray(booking.deletedDayNumbers).map(Number),
    insertedDayNumbers,
    addedDays: addedDaysOf(addedItems),
    departureDate: toIsoDate(booking.departureDate),
    returnDate: toIsoDate(booking.returnDate),
  });
}

export interface PricingMetaSource {
  hasGitFitPricing?: boolean | null;
  gitFitType?: 'git' | 'fit' | 'nett' | string | null;
  selectedAgentIds?: string[] | null;
  hasTourLeader?: boolean | null;
  tourLeaderCount?: number | null;
  tourLeaderRooms?: Array<{ roomTypeName: string; capacity: number; quantity: number }> | null;
  destination?: string | null;
  hasMarkup?: boolean | null;
  markupPercent?: number | string | null;
}

export interface CombinedPricingMeta {
  /** Explicit GIT/FIT/NETT override of the source itinerary(ies). Only present when one is set (otherwise the >6-pax rule applies). */
  gitFitType?: string;
  selectedAgentIds: string[];
  hasTourLeader: boolean;
  tourLeaderCount: number;
  tourLeaderRooms: Array<{ roomTypeName: string; capacity: number; quantity: number }>;
  /** Markup of the source itinerary(ies). Only present when one has it switched on. */
  hasMarkup?: boolean;
  markupPercent?: number | string | null;
  /** Only present when the itineraries' markups differ: each one's applies to its own items only. */
  markupPackages?: MarkupPackage[];
}

/** Same combine rule as the frontend's combineItinerariesForBooking, for the fields the land-package quote reads. */
export function combinePricingMeta(
  sources: PricingMetaSource[],
  /** Sources (with ids and days) and ids the markup is worked out from — see booking-markup.util. */
  markupSources: any[] = sources,
  markupIds: string[] = [],
): CombinedPricingMeta {
  const agentIds = new Set<string>();
  const rooms: CombinedPricingMeta['tourLeaderRooms'] = [];
  let count = 0;
  for (const s of sources) {
    if (s.hasTourLeader) {
      rooms.push(...asArray(s.tourLeaderRooms));
      count += Number(s.tourLeaderCount ?? 0) || 0;
    }
    for (const id of asArray(s.selectedAgentIds)) agentIds.add(id);
  }
  const hasTourLeader = sources.some((s) => !!s.hasTourLeader);
  // Same rule as the frontend's combineItinerariesForBooking: a single source is handed back untouched (its own
  // gitFitType); several sources take the first one that has GIT/FIT pricing switched on, else none.
  const gitFitType: string | null =
    sources.length === 1
      ? (sources[0].gitFitType ?? null)
      : sources.some((s) => !!s.hasGitFitPricing)
        ? (sources.find((s) => !!s.hasGitFitPricing)?.gitFitType ?? null)
        : null;
  // Same rule as the frontend: one shared markup applies to everything; differing ones stay per itinerary.
  const { markupPackages } = packageMarkupFields(markupSources, markupIds);
  const markupSource = markupPackages ? undefined : sources.find((s) => !!s.hasMarkup);
  return {
    ...(gitFitType ? { gitFitType } : {}),
    ...(markupSource ? { hasMarkup: true, markupPercent: markupSource.markupPercent ?? null } : {}),
    ...(markupPackages ? { markupPackages } : {}),
    selectedAgentIds: Array.from(agentIds),
    hasTourLeader,
    tourLeaderCount: hasTourLeader ? count : 0,
    tourLeaderRooms: rooms,
  };
}

/** Pax the quote is priced for — same as the frontend (booking.paxSize, else adults, never below 1). */
export function bookingGroupSize(booking: { paxSize?: number | null; adultsCount?: number | null }): number {
  return Math.max(1, Number(booking.paxSize ?? booking.adultsCount ?? 1) || 1);
}
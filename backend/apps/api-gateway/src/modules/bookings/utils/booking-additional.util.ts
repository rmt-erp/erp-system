// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for "Additional booking" on a LOCKED booking: pre night, post
// night, airport arrival and airport departure days.
//
// No Nest / TypeORM imports on purpose, so the rules that decide WHERE a new day
// goes and HOW the old day numbers move can be unit tested in isolation
// (see booking-additional.util.spec.ts).
//
// Day order the feature maintains:
//
//     [airport arrival…] [pre night…]  original days…  [post night…] [airport departure…]
//
// Adding a day in front of the original days moves every later day number, so
// everything that stores a day number has to follow. `planAdditions` returns an
// old → new day-number map for that; the helpers below apply the map to the
// JSON values that carry day numbers. Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import { RevisionValidationError } from './booking-revision.util';
import { daysBetween, shiftDateString, toIsoDate } from './booking-trip-amend.util';

export type AdditionalKind = 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure';

export const ADDITIONAL_KINDS: AdditionalKind[] = ['pre_night', 'post_night', 'airport_arrival', 'airport_departure'];

/** Upper bound for one request — guards against a mistyped number. */
export const MAX_ADDITIONS_PER_REQUEST = 30;

/** Day keys that hold priced / supplier lines (same list as REVISION_DAY_SELECTION_KEYS). */
const SELECTION_KEYS = [
  'hotelSelections',
  'transportSelections',
  'airlineSelections',
  'guideSelections',
  'permitSelections',
  'activitySelections',
  'activitySupplierSelections',
] as const;

export const KIND_LABEL: Record<AdditionalKind, string> = {
  pre_night: 'Pre night',
  post_night: 'Post night',
  airport_arrival: 'Airport arrival',
  airport_departure: 'Airport departure',
};

/** Days that go in front of the original days (the travel start date moves earlier). */
const isFront = (k: AdditionalKind) => k === 'airport_arrival' || k === 'pre_night';

// ── Reading the marker of a day ─────────────────────────────────────────────

/**
 * What kind of added day this is, or null for an original day.
 * Pre / post nights use the marker the Edit page already writes (`_nightExtension`);
 * airport days use `_airportTransfer`.
 */
export function additionalKindOfDay(day: any): AdditionalKind | null {
  if (!day || typeof day !== 'object') return null;
  if (day._nightExtension === 'pre') return 'pre_night';
  if (day._nightExtension === 'post') return 'post_night';
  if (day._airportTransfer === 'arrival') return 'airport_arrival';
  if (day._airportTransfer === 'departure') return 'airport_departure';
  return null;
}

// ── Validation + normalising of what the client sent ────────────────────────

export interface AdditionInput {
  kind: AdditionalKind;
  day: Record<string, any>;
}

const asList = (v: unknown): any[] => (Array.isArray(v) ? v : []);

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * One validated, ready-to-insert day: marker forced to match `kind` (so a client can never smuggle a
 * wrong marker in), selection lists always arrays, and nothing else about the day changed.
 * `dayNumber` is left 0 — planAdditions numbers it.
 */
export function normalizeAdditionDay(kind: AdditionalKind, raw: any): any {
  if (!ADDITIONAL_KINDS.includes(kind)) {
    throw new RevisionValidationError(`"${String(kind)}" is not a valid additional booking type`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RevisionValidationError(`${KIND_LABEL[kind] ?? 'The added day'} must be a day object`);
  }
  const day: any = JSON.parse(JSON.stringify(raw));
  day.dayNumber = 0;
  day.title = text(day.title) || KIND_LABEL[kind];
  day.activities = asList(day.activities);
  day.images = asList(day.images);
  for (const key of SELECTION_KEYS) day[key] = asList(day[key]);

  // Drop any marker the client sent, then set the right one.
  delete day._nightExtension;
  delete day._airportTransfer;
  if (kind === 'pre_night') day._nightExtension = 'pre';
  else if (kind === 'post_night') day._nightExtension = 'post';
  else day._airportTransfer = kind === 'airport_arrival' ? 'arrival' : 'departure';

  // A night is an extra hotel night; an airport day is transport. Each must carry what it is for.
  const hasHotel = day.hotelSelections.some((h: any) => !!h?.vendorId);
  const hasTransport = day.transportSelections.some((t: any) => !!(t?.vendorId || t?.serviceId));
  if ((kind === 'pre_night' || kind === 'post_night') && !hasHotel) {
    throw new RevisionValidationError(`${KIND_LABEL[kind]} needs a hotel — the booking has no hotel to extend`);
  }
  if ((kind === 'airport_arrival' || kind === 'airport_departure') && !hasTransport) {
    throw new RevisionValidationError(`${KIND_LABEL[kind]} needs a transport service`);
  }
  return day;
}

// ── Where a new day goes ───────────────────────────────────────────────────

/**
 * Index at which a new day of `kind` is inserted into `days`:
 *   • airport arrival   → after the arrival days already there (so arrivals keep the order they were added in)
 *   • pre night         → after all leading arrival / pre-night days, i.e. right before the original days
 *   • post night        → after the original days and the post nights, but before the departure days
 *   • airport departure → at the very end
 * Only the consecutive run at each edge counts, so a night day someone moved into the middle of the trip is
 * treated as part of the trip and never reorders it.
 */
export function insertionIndex(days: any[], kind: AdditionalKind): number {
  const kinds = days.map(additionalKindOfDay);
  const leading = (allowed: (AdditionalKind | null)[]) => {
    let i = 0;
    while (i < kinds.length && allowed.includes(kinds[i])) i++;
    return i;
  };
  switch (kind) {
    case 'airport_arrival':
      return leading(['airport_arrival']);
    case 'pre_night':
      return leading(['airport_arrival', 'pre_night']);
    case 'airport_departure':
      return days.length;
    case 'post_night': {
      let end = days.length;
      while (end > 0 && kinds[end - 1] === 'airport_departure') end--;
      return end;
    }
  }
}

// ── The plan ────────────────────────────────────────────────────────────────

export interface AdditionPlan {
  /** The full new day list, numbered 1..N. */
  days: any[];
  /** Old day number → new day number, ONLY for original days whose number changes. */
  mapping: Map<number, number>;
  /** Day numbers (in the new list) of the days that were added. */
  newDayNumbers: number[];
  /** What was added, in day order — for the revision history. */
  added: { dayNumber: number; kind: AdditionalKind; title: string }[];
  /** Days added in front of / behind the original days → the travel dates move by these. */
  frontCount: number;
  backCount: number;
  departureDate: string | null;
  returnDate: string | null;
}

/**
 * Inserts the additions into `currentDays` and works out the renumbering.
 * `departureDate` / `returnDate` (YYYY-MM-DD, or null when the booking has none) are the dates BEFORE
 * the additions; the plan carries the moved dates. New hotel lines get their check-in / check-out
 * set to the night they are for (hotels are the only place a snapshot stores absolute dates).
 */
export function planAdditions(
  currentDays: any[],
  additions: AdditionInput[],
  departureDate: string | null,
  returnDate: string | null,
): AdditionPlan {
  if (!Array.isArray(additions) || additions.length === 0) {
    throw new RevisionValidationError('Add at least one pre night, post night, airport arrival or airport departure');
  }
  if (additions.length > MAX_ADDITIONS_PER_REQUEST) {
    throw new RevisionValidationError(`At most ${MAX_ADDITIONS_PER_REQUEST} days can be added at once`);
  }

  type Entry = { day: any; oldNumber: number | null; kind: AdditionalKind | null };
  const entries: Entry[] = currentDays.map((day) => ({
    day,
    oldNumber: Number.isInteger(Number(day?.dayNumber)) ? Number(day.dayNumber) : null,
    kind: null,
  }));

  let frontCount = 0;
  let backCount = 0;
  for (const a of additions) {
    const day = normalizeAdditionDay(a.kind, a.day);
    const idx = insertionIndex(
      entries.map((e) => e.day),
      a.kind,
    );
    entries.splice(idx, 0, { day, oldNumber: null, kind: a.kind });
    if (isFront(a.kind)) frontCount++;
    else backCount++;
  }

  // Number 1..N and build the old → new map.
  const mapping = new Map<number, number>();
  const newDayNumbers: number[] = [];
  const added: AdditionPlan['added'] = [];
  const dep = toIsoDate(departureDate);
  const ret = toIsoDate(returnDate);
  const newDep = dep ? shiftDateString(dep, -frontCount) : null;
  const newRet = ret ? shiftDateString(ret, backCount) : null;

  const days = entries.map((e, i) => {
    const n = i + 1;
    if (e.kind) {
      newDayNumbers.push(n);
      added.push({ dayNumber: n, kind: e.kind, title: text(e.day.title) });
      const out = { ...e.day, dayNumber: n };
      if (newDep) setHotelNights(out, shiftDateString(newDep, n - 1));
      return out;
    }
    if (e.oldNumber !== null && e.oldNumber !== n) mapping.set(e.oldNumber, n);
    return e.oldNumber === n ? e.day : { ...e.day, dayNumber: n };
  });

  return { days, mapping, newDayNumbers, added, frontCount, backCount, departureDate: newDep, returnDate: newRet };
}

/** Sets check-in = `date`, check-out = the next day, on every hotel of a NEW day that carries those dates. */
function setHotelNights(day: any, date: string): void {
  day.hotelSelections = asList(day.hotelSelections).map((h: any) => {
    if (!h || typeof h !== 'object') return h;
    const next = { ...h };
    for (const [field, want] of [['checkIn', date], ['checkOut', shiftDateString(date, 1)]] as const) {
      const cur = toIsoDate(next[field]);
      if (typeof next[field] === 'string' && cur) next[field] = shiftDateString(next[field], daysBetween(cur, want));
    }
    return next;
  });
}

// ── Applying the old → new map ──────────────────────────────────────────────

export type DayMap = Map<number, number>;

/** The new number of `n` (unchanged when the map does not list it). */
export const mapDay = (map: DayMap, n: number): number => map.get(n) ?? n;

/** A copy of `days` with only the day numbers moved (nothing else touched). */
export function renumberDays(days: any[], map: DayMap): any[] {
  if (map.size === 0) return days;
  return days.map((d) => {
    const n = Number(d?.dayNumber);
    return Number.isInteger(n) && map.has(n) ? { ...d, dayNumber: map.get(n) } : d;
  });
}

/** `<CODE>:<day>:<index>` keys (bookings.line_statuses). Keys that do not look like that are kept as they are. */
export function remapLineStatusKeys(
  current: Record<string, string> | null | undefined,
  map: DayMap,
): Record<string, string> | null {
  if (!current || map.size === 0) return null;
  const out: Record<string, string> = {};
  let changed = false;
  for (const [key, value] of Object.entries(current)) {
    const parts = key.split(':');
    if (parts.length >= 3) {
      const n = Number(parts[1]);
      if (Number.isInteger(n) && map.has(n)) {
        parts[1] = String(map.get(n));
        out[parts.join(':')] = value;
        changed = true;
        continue;
      }
    }
    out[key] = value;
  }
  return changed ? out : null;
}

/** Objects keyed by day number (pdf_day_overrides). Null when nothing moves. */
export function remapDayKeyedObject<T>(current: Record<string, T> | null | undefined, map: DayMap): Record<string, T> | null {
  if (!current || map.size === 0) return null;
  const out: Record<string, T> = {};
  let changed = false;
  for (const [key, value] of Object.entries(current)) {
    const n = Number(key);
    if (Number.isInteger(n) && map.has(n)) {
      out[String(map.get(n))] = value;
      changed = true;
    } else if (!(key in out)) {
      out[key] = value;
    }
  }
  return changed ? out : null;
}

/** A list of day numbers (deleted_day_numbers, vendor-email day lists). Null when nothing moves. */
export function remapDayList(current: number[] | null | undefined, map: DayMap): number[] | null {
  if (!Array.isArray(current) || map.size === 0) return null;
  let changed = false;
  const out = current.map((n) => {
    const v = Number(n);
    if (Number.isInteger(v) && map.has(v)) {
      changed = true;
      return map.get(v)!;
    }
    return n;
  });
  return changed ? out : null;
}

/** Costing lines carry `dayNumber`. Null when nothing moves. */
export function remapCostingDays(costing: any, map: DayMap): any | null {
  if (!costing || !Array.isArray(costing.lines) || map.size === 0) return null;
  let changed = false;
  const lines = costing.lines.map((l: any) => {
    const n = Number(l?.dayNumber);
    if (Number.isInteger(n) && map.has(n)) {
      changed = true;
      return { ...l, dayNumber: map.get(n) };
    }
    return l;
  });
  return changed ? { ...costing, lines } : null;
}

/**
 * `packages[].dayOffset` = how many combined days come before a package's first day. A package's first
 * day is old day `dayOffset + 1`, so its new offset is that day's new number − 1. Null when nothing moves.
 */
export function remapPackageOffsets(packages: any[] | null | undefined, map: DayMap): any[] | null {
  if (!Array.isArray(packages) || map.size === 0) return null;
  let changed = false;
  const out = packages.map((p) => {
    const off = Number(p?.dayOffset);
    if (!Number.isInteger(off)) return p;
    const moved = map.get(off + 1);
    if (moved === undefined || moved - 1 === off) return p;
    changed = true;
    return { ...p, dayOffset: moved - 1 };
  });
  return changed ? out : null;
}

/** The ticketing line key `<day>:<index>`. Returns the key unchanged when it does not look like that. */
export function remapTicketingKey(lineKey: string, map: DayMap): string {
  const m = /^(\d+):(.+)$/.exec(lineKey ?? '');
  if (!m) return lineKey;
  const n = Number(m[1]);
  return map.has(n) ? `${map.get(n)}:${m[2]}` : lineKey;
}

/** VALUES-list rows for an SQL "old → new" join, only for days that move. */
export function mapEntries(map: DayMap): [number, number][] {
  return [...map.entries()];
}

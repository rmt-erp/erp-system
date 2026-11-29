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

/** Most rooms of one room type on a single night — same bound the browser uses. */
const MAX_ROOMS_PER_TYPE = 50;

/**
 * The rooms a pre / post night carries (`_assignedRoomTypes`, with `_quantity` = number of rooms of that type).
 * Entries without a room type name are dropped, the quantity is a whole number from 1 to MAX_ROOMS_PER_TYPE, a room
 * type is listed once, and `_assignedRooms` is kept identical to `_assignedRoomTypes` (the itinerary reads either).
 * A hotel line that carries no room list is returned untouched.
 */
function normalizeHotelRooms(h: any): any {
  if (!h || typeof h !== 'object') return h;
  const raw = Array.isArray(h._assignedRoomTypes) ? h._assignedRoomTypes : Array.isArray(h._assignedRooms) ? h._assignedRooms : null;
  if (!raw) return h;
  const seen = new Set<string>();
  const rooms: { roomTypeName: string; capacity: number; _quantity: number }[] = [];
  for (const r of raw) {
    const name = text(r?.roomTypeName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const qty = Math.floor(Number(r?._quantity));
    const cap = Math.floor(Number(r?.capacity));
    rooms.push({
      roomTypeName: name,
      capacity: Number.isFinite(cap) && cap >= 1 ? cap : 1,
      _quantity: Number.isFinite(qty) ? Math.max(1, Math.min(MAX_ROOMS_PER_TYPE, qty)) : 1,
    });
  }
  return { ...h, _assignedRoomTypes: rooms, _assignedRooms: rooms.map((r) => ({ ...r })) };
}

/**
 * Which pax share which room type on a night (`_nightRoomSharing` on a hotel line): a list of
 * { roomTypeName, paxIds }. Anything that is not text is dropped, a room type is listed once, and a pax id is
 * listed once per room type. Returns undefined when nothing usable is left.
 */
function normalizeRoomSharing(raw: unknown): { roomTypeName: string; paxIds: string[] }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: { roomTypeName: string; paxIds: string[] }[] = [];
  for (const r of raw) {
    const name = text(r?.roomTypeName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const ids = [...new Set(asList(r?.paxIds).map((id) => text(id)).filter(Boolean))];
    if (ids.length > 0) out.push({ roomTypeName: name, paxIds: ids });
  }
  return out.length ? out : undefined;
}

/**
 * Room-by-room list of a night (`_nightRooms` on a hotel line): { roomNo, roomTypeName, paxIds } per physical room.
 *   • the room type has to be one the line carries (`_assignedRoomTypes`), and a type has no more rooms than its quantity;
 *   • a pax is in ONE room only, and a room never holds more pax than its capacity;
 *   • room numbers are whole numbers, listed once, in order.
 * Returns undefined when nothing usable is left. A broken list is refused (not silently fixed) so nobody is told
 * the wrong person sleeps in the wrong room.
 */
function normalizeNightRooms(raw: unknown, hotel: any): { roomNo: number; roomTypeName: string; paxIds: string[] }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const carried: any[] = asList(hotel?._assignedRoomTypes);
  const quantityOf = new Map<string, number>();
  const capacityOf = new Map<string, number>();
  for (const r of carried) {
    const name = text(r?.roomTypeName);
    if (!name) continue;
    quantityOf.set(name, Number(r?._quantity) >= 1 ? Math.floor(Number(r._quantity)) : 1);
    capacityOf.set(name, Number(r?.capacity) >= 1 ? Math.floor(Number(r.capacity)) : 1);
  }
  const hotelName = text(hotel?.vendorName) || 'the hotel';
  const seenNo = new Set<number>();
  const seenPax = new Set<string>();
  const perType = new Map<string, number>();
  const out: { roomNo: number; roomTypeName: string; paxIds: string[] }[] = [];
  for (const r of raw) {
    const roomNo = Math.floor(Number(r?.roomNo));
    const roomTypeName = text(r?.roomTypeName);
    if (!Number.isFinite(roomNo) || roomNo < 1 || !roomTypeName || seenNo.has(roomNo)) continue;
    if (carried.length > 0 && !quantityOf.has(roomTypeName)) {
      throw new RevisionValidationError(`Room ${roomNo} is a "${roomTypeName}", which is not one of the rooms chosen at ${hotelName}`);
    }
    seenNo.add(roomNo);
    perType.set(roomTypeName, (perType.get(roomTypeName) ?? 0) + 1);
    if (quantityOf.has(roomTypeName) && (perType.get(roomTypeName) ?? 0) > (quantityOf.get(roomTypeName) ?? 1)) {
      throw new RevisionValidationError(`${hotelName} has more "${roomTypeName}" rooms listed than were booked`);
    }
    const paxIds = [...new Set(asList(r?.paxIds).map((id) => text(id)).filter(Boolean))];
    for (const id of paxIds) {
      if (seenPax.has(id)) throw new RevisionValidationError(`A pax cannot sleep in two rooms at ${hotelName} on the same night`);
      seenPax.add(id);
    }
    const cap = capacityOf.get(roomTypeName);
    if (cap && paxIds.length > cap) {
      throw new RevisionValidationError(`Room ${roomNo} (${roomTypeName}) at ${hotelName} holds ${cap} pax but ${paxIds.length} were placed in it`);
    }
    out.push({ roomNo, roomTypeName, paxIds });
  }
  return out.length ? out.sort((a, b) => a.roomNo - b.roomNo) : undefined;
}

/** Every pax id placed in a room on this added day (used to check them against the booking's pax). */
export function nightRoomPaxIds(day: any): string[] {
  return asList(day?.hotelSelections).flatMap((h: any) => asList(h?._nightRooms).flatMap((r: any) => asList(r?.paxIds).map((id) => text(id)).filter(Boolean)));
}

/** Longest flight number accepted ("QR 647", "EK 2512" …) — same bound the browser input uses. */
const MAX_FLIGHT_NUMBER_LENGTH = 20;

/**
 * The pax that take an airport transfer and the flight each one is on (`_paxFlights` on a transport line):
 * a list of { paxId, flightNumber?, flightDate?, flightTime? }.
 *   • a pax is listed once (two entries for one pax is ambiguous, so it is refused);
 *   • flightDate has to be a real date (YYYY-MM-DD), flightTime a 24 hour HH:mm, flightNumber at most 20 characters;
 *   • the flight number is tidied (single spaces, upper case); empty fields are left out.
 * Returns undefined when nothing usable is left. A broken entry is refused, not silently fixed.
 */
function normalizePaxFlights(raw: unknown, label: string): { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string }[] = [];
  for (const r of raw) {
    const paxId = text(r?.paxId);
    if (!paxId) continue;
    if (seen.has(paxId)) throw new RevisionValidationError(`${label}: a pax has more than one flight on the same transfer`);
    seen.add(paxId);

    const entry: { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string } = { paxId };

    const number = text(r?.flightNumber).replace(/\s+/g, ' ').toUpperCase();
    if (number.length > MAX_FLIGHT_NUMBER_LENGTH) {
      throw new RevisionValidationError(`${label}: a flight number can have at most ${MAX_FLIGHT_NUMBER_LENGTH} characters`);
    }
    if (number) entry.flightNumber = number;

    const dateRaw = text(r?.flightDate);
    if (dateRaw) {
      const iso = additionDateOf({ _additionalDate: dateRaw });
      if (!iso || dateRaw.length !== 10) throw new RevisionValidationError(`${label}: a flight has an invalid date — use a real date (YYYY-MM-DD)`);
      entry.flightDate = iso;
    }

    const timeRaw = text(r?.flightTime);
    if (timeRaw) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeRaw)) throw new RevisionValidationError(`${label}: a flight has an invalid time — use 24 hour HH:mm`);
      entry.flightTime = timeRaw;
    }
    out.push(entry);
  }
  return out.length ? out : undefined;
}

/** Every pax id put on an airport transfer of this added day (used to check them against the booking's pax). */
export function transportFlightPaxIds(day: any): string[] {
  return asList(day?.transportSelections).flatMap((t: any) => asList(t?._paxFlights).map((e: any) => text(e?.paxId)).filter(Boolean));
}

/** Every pax id this added day puts somewhere (a room of a night, or a flight of an airport transfer). */
export function additionPaxIds(day: any): string[] {
  return [...nightRoomPaxIds(day), ...transportFlightPaxIds(day)];
}

/** The date the user chose for an added day (`_additionalDate`, YYYY-MM-DD), or null when there is none. */
export function additionDateOf(day: any): string | null {
  const iso = toIsoDate(day?._additionalDate);
  if (!iso) return null;
  // toIsoDate only checks the shape, so 2027-13-45 is rejected here by a calendar round trip.
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? iso : null;
}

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

  // The date the user chose is optional, but when it is there it has to be a real date.
  if (day._additionalDate !== undefined && day._additionalDate !== null && day._additionalDate !== '') {
    const chosen = additionDateOf(day);
    if (!chosen || text(day._additionalDate).length !== 10) {
      throw new RevisionValidationError(`${KIND_LABEL[kind]} has an invalid date — use a real date (YYYY-MM-DD)`);
    }
    day._additionalDate = chosen;
  } else {
    delete day._additionalDate;
  }

  // A night carries its own rooms (category / room types / number of rooms) — keep them well-formed.
  if (kind === 'pre_night' || kind === 'post_night') {
    day.hotelSelections = day.hotelSelections.map(normalizeHotelRooms).map((h: any) => {
      if (!h || typeof h !== 'object') return h;
      let out = h;
      if (out._nightRoomSharing !== undefined) {
        const sharing = normalizeRoomSharing(out._nightRoomSharing);
        const { _nightRoomSharing: _drop, ...rest } = out;
        out = sharing ? { ...rest, _nightRoomSharing: sharing } : rest;
      }
      if (out._nightRooms !== undefined) {
        const rooms = normalizeNightRooms(out._nightRooms, out);
        const { _nightRooms: _dropRooms, ...rest } = out;
        out = rooms ? { ...rest, _nightRooms: rooms } : rest;
      }
      return out;
    });
  }

  // An airport transfer carries which pax take it and each pax's own flight — keep that well-formed.
  if (kind === 'airport_arrival' || kind === 'airport_departure') {
    day.transportSelections = day.transportSelections.map((t: any) => {
      if (!t || typeof t !== 'object' || t._paxFlights === undefined) return t;
      const flights = normalizePaxFlights(t._paxFlights, KIND_LABEL[kind]);
      const { _paxFlights: _drop, ...rest } = t;
      return flights ? { ...rest, _paxFlights: flights } : rest;
    });
  }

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
      // The date the user chose wins; without one the night takes the date of its place in the trip.
      const chosen = additionDateOf(e.day);
      if (chosen) setHotelNights(out, chosen);
      else if (newDep) setHotelNights(out, shiftDateString(newDep, n - 1));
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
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

// ── Writing the additions onto the pax (pax_details) ────────────────────────
//
// An added day keeps who-sleeps-where (`_nightRooms` on its hotel line) and who-flies-what (`_paxFlights` on its
// transport line) on the DAY. The booking's pax list (`pax_details`) is what the Travellers cards, the itinerary's
// flight rows and the night summaries read, so the same facts have to be copied there when the addition is saved.
//
//   • Pre night / post night → each placed pax gets `preNight` / `postNight` = { stay, roomNo, roomTypeId, roomTypeName }.
//   • Airport arrival        → the pax's ARRIVAL flight (`flightNumber` / `flightDate` / `flightTime`) is set to the flight entered.
//   • Airport departure      → the pax's DEPARTURE flight (`departureFlightNumber` / `departureFlightDate` /
//                              `departureFlightTime`) is set to the flight entered. The two flights are separate
//                              slots, so a departure never touches an arrival flight (and the other way round).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The three fields of the pax's ARRIVAL flight (the original `flight*` fields) and of the DEPARTURE flight. */
const ARRIVAL_FLIGHT_FIELDS = ['flightNumber', 'flightDate', 'flightTime'] as const;
const DEPARTURE_FLIGHT_FIELDS = ['departureFlightNumber', 'departureFlightDate', 'departureFlightTime'] as const;

const paxCaption = (p: any): string => text(p?.paxName) || `Pax ${text(p?.label) || ''}`.trim();

/** Room type name → room type UUID, taken from what the booking already knows (pax rooms, room assignments, earlier nights). */
export function roomTypeIdsByName(paxDetails: any[] | null | undefined, roomAssignments?: any[] | null): Map<string, string> {
  const out = new Map<string, string>();
  const add = (name: unknown, id: unknown) => {
    const n = text(name);
    const i = text(id);
    if (n && UUID_RE.test(i) && !out.has(n)) out.set(n, i);
  };
  for (const r of asList(roomAssignments)) add(r?.roomTypeName, r?.roomTypeId);
  for (const p of asList(paxDetails)) {
    add(p?.roomTypeName, p?.roomTypeId);
    add(p?.preNight?.roomTypeName, p?.preNight?.roomTypeId);
    add(p?.postNight?.roomTypeName, p?.postNight?.roomTypeId);
  }
  return out;
}

export interface PaxSyncResult {
  /** The full pax list after the sync (same order; pax that are not touched are returned as they were). */
  paxDetails: any[];
  changed: boolean;
  /** Day number → plain-text lines for the amendment history ("Pax 1 · flight QR 647 …"). */
  notes: Map<number, string[]>;
}

/**
 * Copies the rooms and flights of the NEWLY added days onto the booking's pax. Pure — nothing is mutated.
 * `days` is the full new day list, `newDayNumbers` the numbers of the days added now (see AdditionPlan).
 * Pax ids that are not on the booking are ignored (the caller has already refused them).
 */
export function syncPaxWithAdditions(
  paxDetails: any[] | null | undefined,
  days: any[],
  newDayNumbers: number[],
  roomAssignments?: any[] | null,
): PaxSyncResult {
  const before = asList(paxDetails);
  const notes = new Map<number, string[]>();
  const note = (dayNumber: number, line: string) => notes.set(dayNumber, [...(notes.get(dayNumber) ?? []), line]);
  if (before.length === 0) return { paxDetails: before, changed: false, notes };

  const pax: any[] = before.map((p) => ({ ...p }));
  const byId = new Map<string, any>(pax.map((p) => [text(p?.id), p]));
  const added = days
    .filter((d) => newDayNumbers.includes(Number(d?.dayNumber)))
    .sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber));
  const typeIds = roomTypeIdsByName(before, roomAssignments);

  // ── Flights ──────────────────────────────────────────────────────────────
  const flightEntries = (day: any) =>
    asList(day?.transportSelections).flatMap((t: any) => asList(t?._paxFlights).filter((e: any) => text(e?.paxId) && byId.has(text(e.paxId))));
  const flightOf = (e: any) => {
    const out: { flightNumber?: string; flightDate?: string; flightTime?: string } = {};
    if (text(e?.flightNumber)) out.flightNumber = text(e.flightNumber);
    if (text(e?.flightDate)) out.flightDate = text(e.flightDate);
    if (text(e?.flightTime)) out.flightTime = text(e.flightTime);
    return out;
  };

  // A flight is one unit: all three fields of its slot are replaced together, so an old date never sits next to a
  // new flight number. Within one request the first transfer of a pax (per kind) wins.
  const apply = (
    kind: 'arrival' | 'departure',
    fields: readonly [string, string, string],
  ) => {
    const done = new Set<string>();
    for (const day of added.filter((d) => d._airportTransfer === kind)) {
      for (const e of flightEntries(day)) {
        const id = text(e.paxId);
        const f = flightOf(e);
        if (Object.keys(f).length === 0 || done.has(id)) continue;
        const p = byId.get(id);
        for (const field of fields) delete p[field];
        // Same three values, written to this kind's slot (flightNumber → departureFlightNumber …).
        if (f.flightNumber) p[fields[0]] = f.flightNumber;
        if (f.flightDate) p[fields[1]] = f.flightDate;
        if (f.flightTime) p[fields[2]] = f.flightTime;
        done.add(id);
        note(Number(day.dayNumber), `${paxCaption(p)}: ${kind} flight ${[f.flightNumber, f.flightDate, f.flightTime].filter(Boolean).join(' · ')} saved to pax details`);
      }
    }
  };
  apply('arrival', ARRIVAL_FLIGHT_FIELDS);
  apply('departure', DEPARTURE_FLIGHT_FIELDS);

  // ── Rooms of the pre / post nights ───────────────────────────────────────
  for (const [marker, key] of [['pre', 'preNight'], ['post', 'postNight']] as const) {
    const fresh = new Map<string, { roomNo: number; roomTypeName: string; dayNumber: number }>();
    let base = 0;
    for (const day of added.filter((d) => d._nightExtension === marker)) {
      for (const h of asList(day.hotelSelections)) {
        let blockMax = 0;
        const blockStart = base;
        for (const r of asList(h?._nightRooms)) {
          const roomNo = Math.floor(Number(r?.roomNo));
          const roomTypeName = text(r?.roomTypeName);
          if (!Number.isFinite(roomNo) || roomNo < 1) continue;
          for (const raw of asList(r?.paxIds)) {
            const id = text(raw);
            // The first night of a stay decides the pax's room (every later night of the stay is the same room).
            if (!byId.has(id) || fresh.has(id)) continue;
            fresh.set(id, { roomNo: blockStart + roomNo, roomTypeName, dayNumber: Number(day.dayNumber) });
            blockMax = Math.max(blockMax, roomNo);
          }
        }
        // Several hotel lines / nights each number their rooms from 1 — keep the numbers apart so rooms never merge.
        base += blockMax;
      }
    }
    if (fresh.size === 0) continue;
    // Pax that keep an earlier stay keep their room numbers, so the new rooms are numbered after them.
    const kept = pax.filter((p) => !fresh.has(text(p.id)) && p[key]?.stay === true).map((p) => Number(p[key]?.roomNo) || 0);
    const shift = kept.length ? Math.max(...kept) : 0;
    for (const [id, f] of fresh) {
      const p = byId.get(id);
      p[key] = {
        stay: true,
        roomNo: shift + f.roomNo,
        roomTypeId: typeIds.get(f.roomTypeName) ?? null,
        roomTypeName: f.roomTypeName || null,
      };
      note(f.dayNumber, `${paxCaption(p)}: ${key === 'preNight' ? 'pre' : 'post'}-night Room ${shift + f.roomNo}${f.roomTypeName ? ` · ${f.roomTypeName}` : ''} saved to pax details`);
    }
  }

  const changed = JSON.stringify(pax) !== JSON.stringify(before);
  return { paxDetails: changed ? pax : before, changed, notes };
}

// ── Changing who sleeps where on nights that are ALREADY in the booking ─────
//
// An earlier additional booking (or the Edit page) left pre nights / post nights in the itinerary. Their hotel, their
// booked rooms and their price stay exactly as they are; only the list of pax per room (`_nightRooms` /
// `_nightRoomSharing` on the hotel line) and the matching `preNight` / `postNight` of the pax change.

export interface NightUpdateInput {
  dayNumber: number;
  hotels: { hotelIndex: number; rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[] }[];
}

export interface NightRoomRef {
  roomNo: number;
  roomTypeName: string;
}

export interface NightUpdateChange {
  dayNumber: number;
  kind: 'pre_night' | 'post_night';
  /** pax id → the room the pax slept in on this night before the update / after it. */
  beforeRooms: Map<string, NightRoomRef>;
  afterRooms: Map<string, NightRoomRef>;
}

export interface NightUpdatesResult {
  days: any[];
  changes: NightUpdateChange[];
}

/** pax id → room, over every hotel line of the day (the first room of a pax wins). */
function paxRoomsOfDay(day: any): Map<string, NightRoomRef> {
  const out = new Map<string, NightRoomRef>();
  for (const h of asList(day?.hotelSelections)) {
    for (const r of asList(h?._nightRooms)) {
      for (const raw of asList(r?.paxIds)) {
        const id = text(raw);
        if (id && !out.has(id)) out.set(id, { roomNo: Math.floor(Number(r?.roomNo)), roomTypeName: text(r?.roomTypeName) });
      }
    }
  }
  return out;
}

/**
 * Applies `updates` to the pre / post nights in `days` (day numbers as they are in `days`). Pure — nothing is mutated.
 *   • only a pre night / post night can be updated, each day once, each hotel line once;
 *   • the hotel line has to carry its rooms, and EVERY booked room has to be listed (a room may be empty);
 *   • the room rules of a new night apply: room types and quantities as booked, one room per pax, no room over capacity;
 *   • the pax have to be pax of the booking.
 * A hotel line whose rooms end up with nobody in them carries no `_nightRooms` any more (the same as a night that was
 * saved without pax).
 */
export function applyNightUpdates(days: any[], updates: NightUpdateInput[], bookingPaxIds: Set<string>): NightUpdatesResult {
  const out = [...days];
  const changes: NightUpdateChange[] = [];
  const seenDays = new Set<number>();

  for (const u of updates) {
    const dayNumber = Math.floor(Number(u?.dayNumber));
    if (seenDays.has(dayNumber)) throw new RevisionValidationError(`Day ${dayNumber} is listed more than once in the night updates`);
    seenDays.add(dayNumber);

    const idx = out.findIndex((d) => Number(d?.dayNumber) === dayNumber);
    const kind = idx >= 0 ? additionalKindOfDay(out[idx]) : null;
    if (kind !== 'pre_night' && kind !== 'post_night') {
      throw new RevisionValidationError(`Day ${dayNumber} is not a pre night or post night, so who stays there cannot be changed`);
    }
    const day = out[idx];
    const beforeRooms = paxRoomsOfDay(day);

    const hotels = [...asList(day.hotelSelections)];
    const withVendor = hotels.map((h, i) => (h?.vendorId ? i : -1)).filter((i) => i >= 0);
    const seenHotel = new Set<number>();

    for (const hu of asList(u.hotels)) {
      const hotelIndex = Math.floor(Number(hu?.hotelIndex));
      const pos = withVendor[hotelIndex];
      if (pos === undefined) throw new RevisionValidationError(`${KIND_LABEL[kind]} on day ${dayNumber} has no hotel number ${hotelIndex + 1}`);
      if (seenHotel.has(hotelIndex)) throw new RevisionValidationError(`A hotel of ${KIND_LABEL[kind].toLowerCase()} day ${dayNumber} is listed more than once`);
      seenHotel.add(hotelIndex);

      const hotel = hotels[pos];
      const hotelName = text(hotel?.vendorName) || 'the hotel';
      const booked = asList(hotel?._assignedRoomTypes);
      if (booked.length === 0) {
        throw new RevisionValidationError(`${KIND_LABEL[kind]} at ${hotelName} has no rooms saved, so pax cannot be placed in them`);
      }
      const bookedRooms = booked.reduce((sum: number, r: any) => sum + (Number(r?._quantity) >= 1 ? Math.floor(Number(r._quantity)) : 1), 0);
      const listed = asList(hu.rooms);
      if (listed.length !== bookedRooms) {
        throw new RevisionValidationError(`${KIND_LABEL[kind]} at ${hotelName} has ${bookedRooms} room${bookedRooms === 1 ? '' : 's'}; every room has to be listed (an empty room too)`);
      }
      for (const r of listed) {
        for (const id of asList(r?.paxIds)) {
          if (!bookingPaxIds.has(text(id))) throw new RevisionValidationError('A pax placed in a room is not on this booking');
        }
      }

      const rooms = normalizeNightRooms(listed, hotel);
      const { _nightRooms: _dropRooms, _nightRoomSharing: _dropSharing, ...rest } = hotel;
      if (rooms && rooms.some((r) => r.paxIds.length > 0)) {
        const byType = new Map<string, string[]>();
        for (const r of rooms) if (r.paxIds.length > 0) byType.set(r.roomTypeName, [...(byType.get(r.roomTypeName) ?? []), ...r.paxIds]);
        hotels[pos] = {
          ...rest,
          _nightRooms: rooms,
          _nightRoomSharing: [...byType.entries()].map(([roomTypeName, paxIds]) => ({ roomTypeName, paxIds })),
        };
      } else {
        hotels[pos] = rest;
      }
    }

    const next = { ...day, hotelSelections: hotels };
    out[idx] = next;
    changes.push({ dayNumber, kind, beforeRooms, afterRooms: paxRoomsOfDay(next) });
  }
  return { days: out, changes };
}

/**
 * Brings the `preNight` / `postNight` of the pax in line with a night update (same pax-list facts the additions write):
 *   • a pax who is now in a room and had no stay of that kind gets { stay, roomNo, roomTypeId, roomTypeName } — the
 *     room number of a room-mate who already has one, else the next free number;
 *   • a pax who left the night and is on no other night of that kind has their stay cleared;
 *   • a pax who keeps an earlier stay keeps it (the first night of a stay decides the pax's room).
 * Also returns the plain-text lines for the amendment history. Pure — nothing is mutated.
 */
export function syncPaxWithNightUpdates(
  paxDetails: any[] | null | undefined,
  days: any[],
  changes: NightUpdateChange[],
  roomAssignments?: any[] | null,
): PaxSyncResult {
  const before = asList(paxDetails);
  const notes = new Map<number, string[]>();
  const note = (dayNumber: number, line: string) => notes.set(dayNumber, [...(notes.get(dayNumber) ?? []), line]);
  if (before.length === 0 || changes.length === 0) return { paxDetails: before, changed: false, notes };

  const pax: any[] = before.map((p) => ({ ...p }));
  const byId = new Map<string, any>(pax.map((p) => [text(p?.id), p]));
  const typeIds = roomTypeIdsByName(before, roomAssignments);

  for (const c of changes) {
    const key = c.kind === 'pre_night' ? 'preNight' : 'postNight';
    const word = c.kind === 'pre_night' ? 'pre' : 'post';
    const stillIn = new Set(days.filter((d) => additionalKindOfDay(d) === c.kind).flatMap((d) => [...paxRoomsOfDay(d).keys()]));

    for (const [id, room] of c.afterRooms) {
      const p = byId.get(id);
      if (!p) continue;
      const was = c.beforeRooms.get(id);
      const where = `Room ${room.roomNo}${room.roomTypeName ? ` · ${room.roomTypeName}` : ''}`;
      if (!was) note(c.dayNumber, `${paxCaption(p)}: added to the ${word}-night, ${where}`);
      else if (was.roomNo !== room.roomNo || was.roomTypeName !== room.roomTypeName) note(c.dayNumber, `${paxCaption(p)}: moved to ${where} on the ${word}-night`);

      if (p[key]?.stay === true) continue; // an earlier stay keeps its room
      const mate = [...c.afterRooms.entries()].find(([otherId, r]) => {
        const o = byId.get(otherId);
        return otherId !== id && o?.[key]?.stay === true && Number(o[key]?.roomNo) >= 1 && r.roomNo === room.roomNo && r.roomTypeName === room.roomTypeName;
      });
      const taken = pax.filter((x) => x[key]?.stay === true).map((x) => Number(x[key]?.roomNo) || 0);
      const roomNo = mate ? Number(byId.get(mate[0])[key].roomNo) : (taken.length ? Math.max(...taken) : 0) + 1;
      p[key] = {
        stay: true,
        roomNo,
        roomTypeId: typeIds.get(room.roomTypeName) ?? null,
        roomTypeName: room.roomTypeName || null,
      };
    }

    for (const [id] of c.beforeRooms) {
      if (c.afterRooms.has(id)) continue;
      const p = byId.get(id);
      if (!p) continue;
      note(c.dayNumber, `${paxCaption(p)}: removed from the ${word}-night`);
      if (!stillIn.has(id) && p[key]?.stay === true) p[key] = { stay: false, roomNo: null, roomTypeId: null, roomTypeName: null };
    }
  }

  const changed = JSON.stringify(pax) !== JSON.stringify(before);
  return { paxDetails: changed ? pax : before, changed, notes };
}

/**
 * Clears the `preNight` / `postNight` of the pax who slept in a night that is being removed.
 *   • when no night of that kind is left, every pax's stay of that kind is cleared (a night saved without rooms still
 *     left its mark on the pax);
 *   • otherwise only the pax who were in the removed night and are in none of the nights that stay.
 * Run BEFORE syncPaxWithAdditions, so a night that replaces the removed one writes its own rooms. Pure.
 */
export function syncPaxWithRemovals(
  paxDetails: any[] | null | undefined,
  removedDays: any[],
  keptDays: any[],
): PaxSyncResult {
  const before = asList(paxDetails);
  const notes = new Map<number, string[]>();
  if (before.length === 0 || removedDays.length === 0) return { paxDetails: before, changed: false, notes };

  const pax: any[] = before.map((p) => ({ ...p }));
  const cleared = { stay: false, roomNo: null, roomTypeId: null, roomTypeName: null };

  for (const [kind, key, word] of [['pre_night', 'preNight', 'pre'], ['post_night', 'postNight', 'post']] as const) {
    const gone = removedDays.filter((d) => additionalKindOfDay(d) === kind);
    if (gone.length === 0) continue;
    const left = keptDays.filter((d) => additionalKindOfDay(d) === kind);
    const stillIn = new Set(left.flatMap((d) => [...paxRoomsOfDay(d).keys()]));
    const wasIn = new Set(gone.flatMap((d) => [...paxRoomsOfDay(d).keys()]));
    for (const p of pax) {
      if (p?.[key]?.stay !== true) continue;
      const id = text(p?.id);
      if (left.length === 0 || (wasIn.has(id) && !stillIn.has(id))) {
        p[key] = { ...cleared };
        for (const d of gone) notes.set(Number(d.dayNumber), [...(notes.get(Number(d.dayNumber)) ?? []), `${paxCaption(p)}: ${word}-night stay cleared`]);
      }
    }
  }

  const changed = JSON.stringify(pax) !== JSON.stringify(before);
  return { paxDetails: changed ? pax : before, changed, notes };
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
 * A pre / post night that comes with a chosen date (`date`, YYYY-MM-DD) goes by DATE inside its run: before the first
 * night of the run that has a later date (nights with no recorded date never decide), else at the end of the run.
 * That is what keeps an edited night — removed and added again — in its place, and a new night on an earlier date in
 * front of the later ones.
 */
export function insertionIndex(days: any[], kind: AdditionalKind, date?: string | null): number {
  const kinds = days.map(additionalKindOfDay);
  const leading = (allowed: (AdditionalKind | null)[]) => {
    let i = 0;
    while (i < kinds.length && allowed.includes(kinds[i])) i++;
    return i;
  };
  switch (kind) {
    case 'airport_arrival':
      return leading(['airport_arrival']);
    case 'pre_night': {
      const end = leading(['airport_arrival', 'pre_night']);
      if (!date) return end;
      for (let i = leading(['airport_arrival']); i < end; i++) {
        const d = additionDateOf(days[i]);
        if (d && d > date) return i;
      }
      return end;
    }
    case 'airport_departure':
      return days.length;
    case 'post_night': {
      let end = days.length;
      while (end > 0 && kinds[end - 1] === 'airport_departure') end--;
      if (!date) return end;
      let start = end;
      while (start > 0 && kinds[start - 1] === 'post_night') start--;
      for (let i = start; i < end; i++) {
        const d = additionDateOf(days[i]);
        if (d && d > date) return i;
      }
      return end;
    }
  }
}

// ── Removing nights and airport transfers that are already in the booking ───

/** Upper bound for one request. */
export const MAX_REMOVALS_PER_REQUEST = 30;

export interface NightRemovalPlan {
  /** The days that stay, in order. They still carry their CURRENT day numbers (planAdditions renumbers them). */
  days: any[];
  /** What is taken out, in day order — for the revision history and the clean-up of everything keyed by day. */
  removed: { dayNumber: number; kind: AdditionalKind; title: string }[];
  /** How many of them sit in front of / behind the trip (pre night + airport arrival / post night + airport departure): the travel start / end date moves back by these. */
  frontRemoved: number;
  backRemoved: number;
}

/**
 * Takes pre nights, post nights, airport arrivals and airport departures out of the day list. Only a day that an
 * additional booking (or the Edit page) added can be removed this way — never an original day of the trip, or a day
 * that does not exist. Nothing is mutated.
 */
export function planNightRemovals(currentDays: any[], removeDayNumbers: unknown[]): NightRemovalPlan {
  const asked = (Array.isArray(removeDayNumbers) ? removeDayNumbers : []).map((n) => Number(n));
  if (asked.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new RevisionValidationError('A day number to remove is not valid');
  }
  const unique = [...new Set(asked)];
  if (unique.length > MAX_REMOVALS_PER_REQUEST) {
    throw new RevisionValidationError(`At most ${MAX_REMOVALS_PER_REQUEST} days can be removed at once`);
  }
  const wanted = new Set(unique);
  const removed: NightRemovalPlan['removed'] = [];
  const days: any[] = [];
  for (const day of currentDays) {
    const n = Number(day?.dayNumber);
    if (!wanted.has(n)) {
      days.push(day);
      continue;
    }
    const kind = additionalKindOfDay(day);
    if (!kind) {
      throw new RevisionValidationError(`Day ${n} is not a pre night, post night, airport arrival or airport departure, so it cannot be removed here`);
    }
    removed.push({ dayNumber: n, kind, title: text(day?.title) });
    wanted.delete(n);
  }
  if (wanted.size > 0) {
    throw new RevisionValidationError(`Day ${[...wanted].sort((a, b) => a - b)[0]} is not in this booking, so it cannot be removed`);
  }
  return {
    days,
    removed,
    frontRemoved: removed.filter((r) => isFront(r.kind)).length,
    backRemoved: removed.filter((r) => !isFront(r.kind)).length,
  };
}

// ── Changing who takes an airport transfer that is ALREADY in the booking ────
//
// An earlier additional booking (or the Edit page) left airport arrivals / departures in the itinerary. The transfer
// itself (day, service, vendor, price) stays exactly as it is; only the list of pax that take it and the flight of
// each one (`_paxFlights` on its transport line) change.

export interface TransferUpdateInput {
  dayNumber: number;
  /** EVERY pax on the transfer after the change (an empty list = nobody takes it). */
  paxFlights: { paxId: string; flightNumber?: string; flightDate?: string; flightTime?: string }[];
}

export interface TransferUpdateChange {
  dayNumber: number;
  kind: 'airport_arrival' | 'airport_departure';
  /** pax id → flight on the transfer before the update / after it. */
  before: Map<string, string>;
  after: Map<string, string>;
}

export interface TransferUpdatesResult {
  days: any[];
  changes: TransferUpdateChange[];
}

const flightLabel = (e: any): string => [text(e?.flightNumber), text(e?.flightDate), text(e?.flightTime)].filter(Boolean).join(' · ');

/** pax id → "QR 647 · 2027-04-12 · 14:30" (empty text = no flight details), over every transport line of the day. */
function paxFlightsOfDay(day: any): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of asList(day?.transportSelections)) {
    for (const e of asList(t?._paxFlights)) {
      const id = text(e?.paxId);
      if (id && !out.has(id)) out.set(id, flightLabel(e));
    }
  }
  return out;
}

/**
 * Applies `updates` to the airport arrivals / departures in `days` (day numbers as they are in `days`). Pure — nothing
 * is mutated.
 *   • only an airport arrival / airport departure can be updated, each day once;
 *   • the pax have to be pax of the booking, a pax is listed once, flight date / time / number are validated like a new
 *     transfer's (see normalizePaxFlights);
 *   • the list goes on the transport line that already carries one, else on the first transport line of the day;
 *   • the flight fields of that line itself follow the list the same way a new transfer's do: filled only when everyone
 *     who has flight details is on the SAME flight, otherwise cleared (the list is the truth).
 */
export function applyTransferUpdates(days: any[], updates: TransferUpdateInput[], bookingPaxIds: Set<string>): TransferUpdatesResult {
  const out = [...days];
  const changes: TransferUpdateChange[] = [];
  const seenDays = new Set<number>();

  for (const u of updates) {
    const dayNumber = Math.floor(Number(u?.dayNumber));
    if (seenDays.has(dayNumber)) throw new RevisionValidationError(`Day ${dayNumber} is listed more than once in the transfer updates`);
    seenDays.add(dayNumber);

    const idx = out.findIndex((d) => Number(d?.dayNumber) === dayNumber);
    const kind = idx >= 0 ? additionalKindOfDay(out[idx]) : null;
    if (kind !== 'airport_arrival' && kind !== 'airport_departure') {
      throw new RevisionValidationError(`Day ${dayNumber} is not an airport arrival or departure, so who takes it cannot be changed`);
    }
    const day = out[idx];
    const label = `${KIND_LABEL[kind]} on day ${dayNumber}`;

    for (const e of asList(u.paxFlights)) {
      if (!bookingPaxIds.has(text(e?.paxId))) throw new RevisionValidationError('A pax placed on a flight is not on this booking');
    }
    const list = normalizePaxFlights(asList(u.paxFlights), label) ?? [];

    const lines = [...asList(day.transportSelections)];
    const pos = (() => {
      const carrying = lines.findIndex((t) => Array.isArray(t?._paxFlights) && t._paxFlights.length > 0);
      if (carrying >= 0) return carrying;
      return lines.findIndex((t) => !!(t?.vendorId || t?.serviceId));
    })();
    if (pos < 0) throw new RevisionValidationError(`${label} has no transport line`);

    const before = paxFlightsOfDay(day);
    // Whatever list the day carried (on any line) is replaced by this one.
    const cleaned = lines.map((t) => {
      if (!t || typeof t !== 'object') return t;
      const { _paxFlights: _drop, ...rest } = t;
      return rest;
    });
    const { flightNumber: _n, flightDate: _d, flightTime: _t, ...lineRest } = cleaned[pos];
    const next: any = { ...lineRest };
    if (list.length > 0) next._paxFlights = list;
    const withDetails = list.filter((e) => e.flightNumber || e.flightDate || e.flightTime);
    const distinct = new Set(withDetails.map((e) => `${(e.flightNumber ?? '').toLowerCase()}|${e.flightDate ?? ''}|${e.flightTime ?? ''}`));
    if (distinct.size === 1) {
      const f = withDetails[0];
      if (f.flightNumber) next.flightNumber = f.flightNumber;
      if (f.flightDate) next.flightDate = f.flightDate;
      if (f.flightTime) next.flightTime = f.flightTime;
    }
    cleaned[pos] = next;

    const updated = { ...day, transportSelections: cleaned };
    out[idx] = updated;
    changes.push({ dayNumber, kind, before, after: paxFlightsOfDay(updated) });
  }
  return { days: out, changes };
}

/** Plain-text lines for the amendment history: who was put on / taken off the transfer, whose flight changed. */
export function transferUpdateNotes(change: TransferUpdateChange, paxDetails: any[] | null | undefined): string[] {
  const byId = new Map<string, any>(asList(paxDetails).map((p) => [text(p?.id), p]));
  const who = (id: string) => paxCaption(byId.get(id) ?? { label: '' });
  const word = change.kind === 'airport_arrival' ? 'arrival' : 'departure';
  const lines: string[] = [];
  for (const [id, flight] of change.after) {
    const was = change.before.get(id);
    if (was === undefined) lines.push(`${who(id)}: put on the airport ${word}${flight ? ` · ${flight}` : ''}`);
    else if (was !== flight) lines.push(`${who(id)}: airport ${word} flight ${flight || 'cleared'}`);
  }
  for (const id of change.before.keys()) {
    if (!change.after.has(id)) lines.push(`${who(id)}: taken off the airport ${word}`);
  }
  return lines;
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
  /** Net change at each edge: days added minus pre / post nights removed in the same request. */
  frontDelta: number;
  backDelta: number;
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
  opts?: {
    /** True when the request only changes who sleeps in nights that already exist (see applyNightUpdates), or removes nights. */
    allowEmpty?: boolean;
    /** Pre / post nights and airport transfers taken out in the same request (see planNightRemovals): the travel dates move back by these. */
    removedFront?: number;
    removedBack?: number;
  },
): AdditionPlan {
  if (!Array.isArray(additions) || (additions.length === 0 && !opts?.allowEmpty)) {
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
      additionDateOf(day),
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
  const removedFront = opts?.removedFront ?? 0;
  const removedBack = opts?.removedBack ?? 0;
  const frontDelta = frontCount - removedFront;
  const backDelta = backCount - removedBack;
  const newDep = dep ? shiftDateString(dep, -frontDelta) : null;
  const newRet = ret ? shiftDateString(ret, backDelta) : null;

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

  return { days, mapping, newDayNumbers, added, frontCount, backCount, frontDelta, backDelta, departureDate: newDep, returnDate: newRet };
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
// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for amending a locked booking's TRIP DETAILS: travel dates,
// pax counts and the pax (traveller) details.
//
// No Nest / TypeORM imports on purpose, so every rule that protects the
// travellers' data can be unit tested in isolation.
//
// The one rule that matters most: a traveller is NEVER removed implicitly.
// Lowering the pax size only works when the caller says exactly which pax
// survive, and the survivors must be a subset of the current travellers.
// ─────────────────────────────────────────────────────────────────────────────

import { RevisionValidationError } from './booking-revision.util';
import { paxNameFields } from './pax-name.util';

export interface TripPax {
  id: string;
  label: string;
  paxName: string;
  /** Optional — only present when the name was entered as first + last name, so older pax keep exactly the same shape. */
  firstName?: string;
  lastName?: string;
  email: string | null;
  nationality: string | null;
  gender: 'male' | 'female' | 'other' | '' | null;
  dob: string | null;
  passportNo: string | null;
  passportExpiry: string | null;
  dietaryRestriction: string | null;
  /** Optional — only present when set, so older pax keep exactly the same shape. */
  maritalStatus?: string | null;
  /** Optional per-pax flight details — only present when set, so older pax keep exactly the same shape. */
  flightDate?: string | null;
  flightTime?: string | null;
  flightNumber?: string | null;
  /** Optional per-pax DEPARTURE flight (the `flight*` fields above are the arrival flight) — only present when set. */
  departureFlightDate?: string | null;
  departureFlightTime?: string | null;
  departureFlightNumber?: string | null;
  /** Keys of the itinerary airline items this pax is on (office-picked). Only present when at least one is assigned. */
  assignedFlights?: string[];
  roomTypeId: string | null;
  roomTypeName: string | null;
  /** Block bookings only (QT Generate). Left out entirely when the pax has none, so other bookings are unchanged. */
  preNight?: TripNightStay | null;
  postNight?: TripNightStay | null;
}

/** One pax's pre-night / post-night stay. Same `roomNo` on the same night = the same room. */
export interface TripNightStay {
  stay: boolean;
  roomNo: number | null;
  roomTypeId: string | null;
  roomTypeName: string | null;
}

export interface TripRoom {
  id: string;
  roomTypeId: string | null;
  roomTypeName: string | null;
  paxIds: string[];
}

export interface TripCurrent {
  departureDate: string | null;
  returnDate: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxSize: number;
  paxDetails: TripPax[];
  roomAssignments: TripRoom[];
}

export interface TripInput {
  departureDate?: string;
  returnDate?: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  /** The COMPLETE list of travellers after the amendment (survivors + any new ones). */
  paxDetails?: any[];
  roomAssignments?: any[];
}

export interface TripChangeLine {
  field: string;
  label: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

export interface TripPlan {
  departureDate: string | null;
  returnDate: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  paxSize: number;
  paxDetails: TripPax[];
  roomAssignments: TripRoom[];
  /** Whole days the departure moved (+ later, − earlier). 0 when it did not move. */
  departureShiftDays: number;
  removedPaxIds: string[];
  addedPaxIds: string[];
  changes: TripChangeLine[];
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function toIsoDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v).slice(0, 10);
  return ISO_DATE.test(s) ? s : null;
}

function utcMs(iso: string): number {
  const m = ISO_DATE.exec(iso)!;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Whole days from `a` to `b` (b − a). Both must be YYYY-MM-DD. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcMs(b) - utcMs(a)) / 86400000);
}

/** Adds whole days to a date string without any timezone drift. Keeps a time suffix ("T…") if present. */
export function shiftDateString(value: string, days: number): string {
  const day = toIsoDate(value);
  if (!day || days === 0) return value;
  const shifted = new Date(utcMs(day) + days * 86400000).toISOString().slice(0, 10);
  return shifted + String(value).slice(10);
}

/**
 * Moves every hotel check-in / check-out in the itinerary by `days`. Hotels are
 * the only place the snapshot stores absolute calendar dates (all other days are
 * "Day N" relative to departure), so this keeps them in step with a new departure.
 * Returns a new array; the input is not mutated.
 */
export function shiftItineraryDates(days: any[], delta: number): any[] {
  const list = Array.isArray(days) ? days : [];
  if (!delta) return list;
  return list.map((d) => {
    if (!d || !Array.isArray(d.hotelSelections) || d.hotelSelections.length === 0) return d;
    return {
      ...d,
      hotelSelections: d.hotelSelections.map((h: any) => {
        if (!h || typeof h !== 'object') return h;
        const next = { ...h };
        if (typeof next.checkIn === 'string' && toIsoDate(next.checkIn)) next.checkIn = shiftDateString(next.checkIn, delta);
        if (typeof next.checkOut === 'string' && toIsoDate(next.checkOut)) next.checkOut = shiftDateString(next.checkOut, delta);
        return next;
      }),
    };
  });
}

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

function normalizeNight(raw: any): TripNightStay | null {
  if (!raw || typeof raw !== 'object') return null;
  const n = Number(raw.roomNo);
  return {
    stay: raw.stay === true,
    roomNo: Number.isInteger(n) && n >= 1 ? n : null,
    roomTypeId: str(raw.roomTypeId),
    roomTypeName: str(raw.roomTypeName),
  };
}

const nightEqual = (a?: TripNightStay | null, b?: TripNightStay | null): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Itinerary-flight keys of a pax: trimmed, de-duplicated, order kept. Anything that is not a list gives []. */
function cleanFlightKeys(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.map((k) => String(k ?? '').trim()).filter(Boolean)));
}

const sameFlightKeys = (a?: string[], b?: string[]): boolean =>
  JSON.stringify(cleanFlightKeys(a)) === JSON.stringify(cleanFlightKeys(b));

function normalizePax(raw: any, fallbackLabel: string): TripPax {
  const preNight = normalizeNight(raw?.preNight);
  const postNight = normalizeNight(raw?.postNight);
  return {
    id: String(raw?.id ?? '').trim(),
    label: str(raw?.label) ?? fallbackLabel,
    // Full name (rebuilt from first + last name when those were sent; otherwise exactly as sent) and, only when
    // sent, the two parts — so a pax that never had them keeps exactly the same shape as before.
    ...paxNameFields(raw),
    email: str(raw?.email),
    nationality: str(raw?.nationality),
    gender: raw?.gender === 'male' || raw?.gender === 'female' || raw?.gender === 'other' ? raw.gender : raw?.gender === '' ? '' : null,
    dob: str(raw?.dob),
    passportNo: str(raw?.passportNo),
    passportExpiry: str(raw?.passportExpiry),
    dietaryRestriction: str(raw?.dietaryRestriction),
    roomTypeId: str(raw?.roomTypeId),
    roomTypeName: str(raw?.roomTypeName),
    // Only present when sent, so a booking that never had them keeps exactly the same pax shape as before.
    ...(str(raw?.maritalStatus) ? { maritalStatus: str(raw?.maritalStatus) } : {}),
    ...(str(raw?.flightDate) ? { flightDate: str(raw?.flightDate) } : {}),
    ...(str(raw?.flightTime) ? { flightTime: str(raw?.flightTime) } : {}),
    ...(str(raw?.flightNumber) ? { flightNumber: str(raw?.flightNumber) } : {}),
    ...(str(raw?.departureFlightDate) ? { departureFlightDate: str(raw?.departureFlightDate) } : {}),
    ...(str(raw?.departureFlightTime) ? { departureFlightTime: str(raw?.departureFlightTime) } : {}),
    ...(str(raw?.departureFlightNumber) ? { departureFlightNumber: str(raw?.departureFlightNumber) } : {}),
    ...(cleanFlightKeys(raw?.assignedFlights).length ? { assignedFlights: cleanFlightKeys(raw?.assignedFlights) } : {}),
    ...(preNight ? { preNight } : {}),
    ...(postNight ? { postNight } : {}),
  };
}

function paxEqual(a: TripPax, b: TripPax): boolean {
  return (
    a.paxName === b.paxName && (a.firstName ?? '') === (b.firstName ?? '') && (a.lastName ?? '') === (b.lastName ?? '') &&
    a.email === b.email && a.nationality === b.nationality && a.gender === b.gender &&
    a.dob === b.dob && a.passportNo === b.passportNo && a.passportExpiry === b.passportExpiry &&
    a.dietaryRestriction === b.dietaryRestriction && (a.maritalStatus ?? null) === (b.maritalStatus ?? null) &&
    (a.flightDate ?? null) === (b.flightDate ?? null) && (a.flightTime ?? null) === (b.flightTime ?? null) &&
    (a.flightNumber ?? null) === (b.flightNumber ?? null) &&
    (a.departureFlightDate ?? null) === (b.departureFlightDate ?? null) &&
    (a.departureFlightTime ?? null) === (b.departureFlightTime ?? null) &&
    (a.departureFlightNumber ?? null) === (b.departureFlightNumber ?? null) &&
    sameFlightKeys(a.assignedFlights, b.assignedFlights) &&
    nightEqual(a.preNight, b.preNight) && nightEqual(a.postNight, b.postNight)
  );
}

// ── Pax edits that ride along with an additional booking ─────────────────────

/** The traveller fields an additional booking may edit. Everything else on the stored pax is kept as it is. */
const EDITABLE_PAX_TEXT_FIELDS = [
  'paxName', 'email', 'nationality', 'gender', 'dob', 'passportNo', 'passportExpiry', 'dietaryRestriction', 'maritalStatus',
] as const;
/** Optional fields: when cleared they are removed from the pax, so a pax that never had them keeps the same shape. */
const EDITABLE_PAX_OPTIONAL_FIELDS = [
  'flightDate', 'flightTime', 'flightNumber', 'departureFlightDate', 'departureFlightTime', 'departureFlightNumber',
] as const;

export interface PaxEditPlan {
  paxDetails: TripPax[];
  changed: boolean;
  changes: TripChangeLine[];
}

/**
 * Applies traveller edits sent together with an additional booking.
 *
 * Only the details of travellers who are ALREADY on the booking can change: nobody is added or removed here (that is
 * Amend → Trip details), the order and labels stay, and the rooms / pre-night / post-night stays already stored on a
 * pax are never touched by an edit. Every traveller of the booking must be sent, so a half-empty list can never be
 * mistaken for "everybody else was deleted".
 * Throws RevisionValidationError for anything unsafe.
 */
export function planPaxEdits(currentPax: any[] | null | undefined, inputPax: any[]): PaxEditPlan {
  const before: any[] = Array.isArray(currentPax) ? currentPax : [];
  if (!Array.isArray(inputPax)) throw new RevisionValidationError('paxDetails must be a list');
  if (before.length === 0) {
    if (inputPax.length === 0) return { paxDetails: before as TripPax[], changed: false, changes: [] };
    throw new RevisionValidationError('This booking has no travellers saved yet — add them with Amend → Trip details first');
  }
  if (inputPax.length !== before.length) {
    throw new RevisionValidationError(
      'Send every traveller of the booking. Travellers are added or removed with Amend → Trip details, not here',
    );
  }

  const incoming = new Map<string, any>();
  for (const raw of inputPax) {
    const id = String(raw?.id ?? '').trim();
    if (!id) throw new RevisionValidationError('Every traveller needs an id');
    if (incoming.has(id)) throw new RevisionValidationError('Two travellers share the same id — nothing was changed');
    incoming.set(id, raw);
  }
  for (const p of before) {
    if (!incoming.has(String(p?.id ?? ''))) {
      throw new RevisionValidationError('A traveller of the booking is missing from the list — nothing was changed');
    }
  }

  const changes: TripChangeLine[] = [];
  let changed = false;
  const next = before.map((old) => {
    const raw = incoming.get(String(old?.id));
    // normalizePax gives every field the same trimming / empty-to-null treatment as Amend → Trip details.
    const edit = normalizePax(raw, String(old?.label ?? ''));
    const merged: any = { ...old };
    for (const f of EDITABLE_PAX_TEXT_FIELDS) {
      if (f === 'paxName') {
        merged.paxName = edit.paxName;
        // The two name parts travel with the full name: kept when sent, removed when not (the pax is then an old-style one).
        if (edit.firstName !== undefined || edit.lastName !== undefined) {
          merged.firstName = edit.firstName ?? '';
          merged.lastName = edit.lastName ?? '';
        } else {
          delete merged.firstName;
          delete merged.lastName;
        }
      } else if (f === 'maritalStatus') {
        if ((edit as any).maritalStatus) merged.maritalStatus = (edit as any).maritalStatus;
        else delete merged.maritalStatus;
      } else merged[f] = (edit as any)[f];
    }
    for (const f of EDITABLE_PAX_OPTIONAL_FIELDS) {
      if ((edit as any)[f]) merged[f] = (edit as any)[f];
      else delete merged[f];
    }
    // Which itinerary flights the pax is on — kept when at least one is assigned, removed when none is.
    if (edit.assignedFlights?.length) merged.assignedFlights = edit.assignedFlights;
    else delete merged.assignedFlights;
    // Both sides go through normalizePax, so a field that is missing on an older pax equals an empty one.
    if (paxEqual(normalizePax(old, String(old?.label ?? '')), normalizePax(merged, String(old?.label ?? '')))) return old as TripPax;
    changed = true;
    changes.push({
      field: 'paxEdited',
      label: 'Traveller details updated',
      oldValue: old.paxName?.trim() || `Pax ${old.label}`,
      newValue: merged.paxName?.trim() || `Pax ${old.label}`,
    });
    return merged as TripPax;
  });

  return { paxDetails: changed ? next : (before as TripPax[]), changed, changes };
}

const nonNegInt = (v: unknown, name: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new RevisionValidationError(`${name} must be a whole number of 0 or more`);
  return n;
};

/**
 * Validates an amendment request against the booking as it stands and returns
 * exactly what the booking should look like afterwards, plus the diff.
 * Throws RevisionValidationError for anything unsafe.
 */
export function planTripAmendment(current: TripCurrent, input: TripInput): TripPlan {
  const changes: TripChangeLine[] = [];

  // ── Dates ────────────────────────────────────────────────────────────────
  let departureDate = current.departureDate;
  let returnDate = current.returnDate;

  if (input.departureDate !== undefined) {
    const d = toIsoDate(input.departureDate);
    if (!d) throw new RevisionValidationError('Departure date must be a valid date (YYYY-MM-DD)');
    departureDate = d;
  }
  if (input.returnDate !== undefined) {
    const d = toIsoDate(input.returnDate);
    if (!d) throw new RevisionValidationError('Return date must be a valid date (YYYY-MM-DD)');
    returnDate = d;
  }
  if (departureDate && returnDate && daysBetween(departureDate, returnDate) < 0) {
    throw new RevisionValidationError('The return date cannot be before the departure date');
  }
  if (departureDate !== current.departureDate) {
    changes.push({ field: 'departureDate', label: 'Departure date', oldValue: current.departureDate, newValue: departureDate });
  }
  if (returnDate !== current.returnDate) {
    changes.push({ field: 'returnDate', label: 'Return date', oldValue: current.returnDate, newValue: returnDate });
  }
  const departureShiftDays =
    departureDate && current.departureDate && departureDate !== current.departureDate
      ? daysBetween(current.departureDate, departureDate)
      : 0;

  // ── Counts ───────────────────────────────────────────────────────────────
  const adultsCount = input.adultsCount !== undefined ? nonNegInt(input.adultsCount, 'Adults') : current.adultsCount;
  const childrenCount = input.childrenCount !== undefined ? nonNegInt(input.childrenCount, 'Children') : current.childrenCount;
  const infantsCount = input.infantsCount !== undefined ? nonNegInt(input.infantsCount, 'Infants') : current.infantsCount;
  // Same convention as the rest of the booking code: infants do not count towards pax size.
  const paxSize = adultsCount + childrenCount;
  if (paxSize < 1) throw new RevisionValidationError('A booking needs at least one adult or child');

  if (adultsCount !== current.adultsCount) changes.push({ field: 'adultsCount', label: 'Adults', oldValue: current.adultsCount, newValue: adultsCount });
  if (childrenCount !== current.childrenCount) changes.push({ field: 'childrenCount', label: 'Children', oldValue: current.childrenCount, newValue: childrenCount });
  if (infantsCount !== current.infantsCount) changes.push({ field: 'infantsCount', label: 'Infants', oldValue: current.infantsCount, newValue: infantsCount });
  if (paxSize !== current.paxSize) changes.push({ field: 'paxSize', label: 'Total pax', oldValue: current.paxSize, newValue: paxSize });

  // ── Travellers ───────────────────────────────────────────────────────────
  const before = current.paxDetails ?? [];
  const beforeIds = new Set(before.map((p) => p.id));
  const beforeById = new Map(before.map((p) => [p.id, p]));

  let paxDetails: TripPax[] = before;
  let removedPaxIds: string[] = [];
  let addedPaxIds: string[] = [];

  if (input.paxDetails !== undefined) {
    if (!Array.isArray(input.paxDetails)) throw new RevisionValidationError('paxDetails must be a list');
    const next = input.paxDetails.map((raw, i) => normalizePax(raw, String(i + 1)));

    const seen = new Set<string>();
    for (const p of next) {
      if (!p.id) throw new RevisionValidationError('Every traveller needs an id');
      if (seen.has(p.id)) throw new RevisionValidationError('Two travellers share the same id — nothing was changed');
      seen.add(p.id);
    }

    if (next.length > 0) {
      if (next.length !== paxSize) {
        throw new RevisionValidationError(
          `Pax size is ${paxSize} but ${next.length} traveller${next.length === 1 ? ' was' : 's were'} sent — the two must match`,
        );
      }
    } else if (before.length === 0) {
      // Legacy booking with no traveller details yet and none being added: nothing to validate.
    } else {
      // Empty list sent for a booking that has travellers: refuse rather than wipe them.
      throw new RevisionValidationError('An empty traveller list would delete everyone — choose which travellers to keep');
    }

    removedPaxIds = before.filter((p) => !seen.has(p.id)).map((p) => p.id);
    addedPaxIds = next.filter((p) => !beforeIds.has(p.id)).map((p) => p.id);

    // Removing is only allowed as part of lowering the pax size, and adding only when raising it.
    if (paxSize < before.length) {
      if (addedPaxIds.length) throw new RevisionValidationError('Travellers cannot be added while the pax size is being lowered');
      if (removedPaxIds.length !== before.length - paxSize) {
        throw new RevisionValidationError('The travellers to remove do not add up to the change in pax size');
      }
    } else {
      if (removedPaxIds.length) {
        throw new RevisionValidationError('Travellers can only be removed when the pax size is lowered');
      }
    }

    // Labels follow list order so they stay 1, 2, 3 …
    paxDetails = next.map((p, i) => ({ ...p, label: String(i + 1) }));
  } else if (before.length > paxSize) {
    // The size was lowered but nobody said who goes. Never guess.
    throw new RevisionValidationError(
      `Pax size is going down to ${paxSize} but ${before.length} travellers are on the booking — choose which ones to remove`,
    );
  }

  for (const id of removedPaxIds) {
    const p = beforeById.get(id)!;
    changes.push({ field: 'paxRemoved', label: 'Traveller removed', oldValue: p.paxName?.trim() || `Pax ${p.label}`, newValue: null });
  }
  for (const p of paxDetails) {
    if (addedPaxIds.includes(p.id)) {
      changes.push({ field: 'paxAdded', label: 'Traveller added', oldValue: null, newValue: p.paxName?.trim() || `Pax ${p.label}` });
      continue;
    }
    const old = beforeById.get(p.id);
    if (old && !paxEqual(old, p)) {
      changes.push({
        field: 'paxEdited',
        label: 'Traveller details updated',
        oldValue: old.paxName?.trim() || `Pax ${old.label}`,
        newValue: p.paxName?.trim() || `Pax ${p.label}`,
      });
    }
  }

  // ── Rooms ────────────────────────────────────────────────────────────────
  const survivors = new Set(paxDetails.map((p) => p.id));
  let roomAssignments: TripRoom[];
  if (input.roomAssignments !== undefined) {
    if (!Array.isArray(input.roomAssignments)) throw new RevisionValidationError('roomAssignments must be a list');
    const used = new Set<string>();
    roomAssignments = input.roomAssignments.map((r: any, i: number) => {
      const paxIds: string[] = Array.isArray(r?.paxIds) ? r.paxIds.map(String) : [];
      for (const pid of paxIds) {
        if (!survivors.has(pid)) throw new RevisionValidationError('A room refers to a traveller who is not on the booking');
        if (used.has(pid)) throw new RevisionValidationError('A traveller cannot be in two rooms');
        used.add(pid);
      }
      return {
        id: str(r?.id) ?? `room-${i + 1}`,
        roomTypeId: str(r?.roomTypeId),
        roomTypeName: str(r?.roomTypeName),
        paxIds,
      };
    });
  } else {
    // Keep the existing rooms, minus anyone who was removed. A room left with nobody in it is dropped.
    roomAssignments = (current.roomAssignments ?? [])
      .map((r) => ({ ...r, paxIds: (r.paxIds ?? []).filter((pid) => survivors.has(pid)) }))
      .filter((r) => r.paxIds.length > 0 || (current.roomAssignments ?? []).find((o) => o.id === r.id)?.paxIds.length === 0);
  }
  if (JSON.stringify(roomAssignments) !== JSON.stringify(current.roomAssignments ?? [])) {
    changes.push({ field: 'roomAssignments', label: 'Room sharing', oldValue: `${(current.roomAssignments ?? []).length} room(s)`, newValue: `${roomAssignments.length} room(s)` });
  }

  // When the rooms were sent, every traveller's own room type follows the room they sit in (the same stamping the
  // Edit page and the New Booking page do), so the booking page's Room line and the Rooms panel never disagree.
  if (input.roomAssignments !== undefined) {
    paxDetails = paxDetails.map((p) => {
      const room = roomAssignments.find((r) => r.paxIds.includes(p.id));
      return { ...p, roomTypeId: room?.roomTypeId ?? null, roomTypeName: room?.roomTypeName ?? null };
    });
  }

  return {
    departureDate, returnDate, adultsCount, childrenCount, infantsCount, paxSize,
    paxDetails, roomAssignments, departureShiftDays, removedPaxIds, addedPaxIds, changes,
  };
}
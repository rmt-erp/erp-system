import type { BookingPaxDetail, BookingRoomAssignment } from '@/lib/api/bookingApi';

/**
 * Pure helpers for adding / removing travellers (pax) on a booking.
 *
 * Why this exists: pax used to be resized by cutting the list at its tail, so
 * lowering Pax Size silently deleted the LAST travellers whatever the user
 * wanted. Removal is now always "these specific pax ids".
 *
 * Pax ids are stable (rooms refer to them), labels are the visible
 * "Pax 1, 2, 3…" numbers and are re-numbered after a removal so they stay
 * contiguous.
 */

// ── Pax name = first name + LAST NAME ───────────────────────────────────────
//
// `paxName` is still the one full-name string every other screen, PDF and e-mail reads, so none of them change.
// It is now built from two parts: `firstName` as typed and `lastName` in CAPITAL LETTERS ("Asha" + "RAI" → "Asha RAI").
// A pax saved before the split has only `paxName`; its two parts are worked out from it for display only and are
// written back only if somebody edits that pax's name, so old data is never rewritten behind anyone's back.

/** Full name from its two parts: first name as typed, last name in capitals, single space between, no stray spaces. */
export function composePaxName(firstName?: string | null, lastName?: string | null): string {
  const first = (firstName ?? '').replace(/\s+/g, ' ').trim();
  const last = (lastName ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  return [first, last].filter(Boolean).join(' ');
}

/** Splits an old single-field name: the last word becomes the last name, everything before it the first name. */
export function splitPaxName(full?: string | null): { firstName: string; lastName: string } {
  const words = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { firstName: words[0] ?? '', lastName: '' };
  return { firstName: words.slice(0, -1).join(' '), lastName: words[words.length - 1].toUpperCase() };
}

/** The two parts to show in the form: the saved ones when the pax has them, otherwise split from `paxName`. */
export function paxNameParts(p: Pick<BookingPaxDetail, 'paxName' | 'firstName' | 'lastName'>): { firstName: string; lastName: string } {
  if (p.firstName != null || p.lastName != null) {
    return { firstName: p.firstName ?? '', lastName: (p.lastName ?? '').toUpperCase() };
  }
  return splitPaxName(p.paxName);
}

/** Smallest unused `pax-N` id (N >= from). Never collides with an existing id. */
export function nextFreePaxId(used: Iterable<string>, from = 1): string {
  const taken = new Set(used);
  let n = Math.max(1, from);
  while (taken.has(`pax-${n}`)) n++;
  return `pax-${n}`;
}

/** Re-numbers labels 1..n in list order. Ids and every other field are untouched. */
export function relabelPax(list: BookingPaxDetail[]): BookingPaxDetail[] {
  return list.map((p, i) => (p.label === String(i + 1) ? p : { ...p, label: String(i + 1) }));
}

/**
 * Removes exactly the pax whose ids are given (unknown ids are ignored),
 * keeps everyone else's details as they are, and re-numbers the labels.
 */
export function removePaxByIds(list: BookingPaxDetail[], ids: Iterable<string>): BookingPaxDetail[] {
  const drop = new Set(ids);
  return relabelPax(list.filter((p) => !drop.has(p.id)));
}

/** True when anything beyond the blank defaults has been typed for this pax. */
export function paxHasDetails(p: BookingPaxDetail): boolean {
  return !!(
    p.paxName?.trim() ||
    p.nationality?.trim() ||
    p.gender ||
    p.dob ||
    p.passportNo?.trim() ||
    p.passportExpiry ||
    p.dietaryRestriction?.trim() ||
    p.maritalStatus?.trim() ||
    p.email?.trim() ||
    p.flightDate ||
    p.flightTime ||
    p.flightNumber?.trim() ||
    p.departureFlightDate ||
    p.departureFlightTime ||
    p.departureFlightNumber?.trim() ||
    p.preNight?.stay ||
    p.postNight?.stay
  );
}

/** One-line summary of a pax's entered details, for pickers. */
export function paxSummary(p: BookingPaxDetail): string {
  const bits = [p.nationality?.trim(), p.passportNo?.trim() ? `Passport ${p.passportNo.trim()}` : null, p.gender || null]
    .filter((b): b is string => !!b);
  return bits.length ? bits.join(' · ') : 'No other details entered';
}

/**
 * Rooms by type, biggest group first: [{ name: 'Twin', count: 2 }, { name: 'Single', count: 1 }].
 * Rooms with no room type picked yet are left out. Used by the booking page's Rooms card / panel and by the
 * itinerary's Stay columns so all of them always say the same thing.
 */
export function roomTypeCounts(rooms: BookingRoomAssignment[] | null | undefined): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rooms ?? []) {
    const n = r?.roomTypeName?.trim();
    if (!n) continue;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
}

/** "2 × Twin" lines for the rooms of a booking (rooms with no type are left out). */
export function roomTypeLines(rooms: BookingRoomAssignment[] | null | undefined): string[] {
  return roomTypeCounts(rooms).map((c) => `${c.count} × ${c.name}`);
}

/** Ids of the pax who are not in any room yet. */
export function unassignedPaxIds(list: BookingPaxDetail[], rooms: BookingRoomAssignment[] | null | undefined): string[] {
  const inRoom = new Set((rooms ?? []).flatMap((r) => r.paxIds ?? []));
  return list.filter((p) => !inRoom.has(p.id)).map((p) => p.id);
}


// ── Arrival / departure flight of a pax ─────────────────────────────────────
//
// A pax has TWO flights: the one they arrive on and the one they leave on. The arrival flight is stored in the
// original `flightDate` / `flightTime` / `flightNumber` fields (so every older booking keeps working); the
// departure flight is stored in `departureFlightDate` / `departureFlightTime` / `departureFlightNumber`.

/** One flight of a pax. Empty strings mean "not entered". */
export interface PaxFlightLeg {
  /** e.g. "QR 647" */
  number: string;
  /** yyyy-MM-dd */
  date: string;
  /** HH:mm, 24 hour */
  time: string;
}

export type PaxFlightKind = 'arrival' | 'departure';

type PaxFlightFields = Pick<
  BookingPaxDetail,
  'flightDate' | 'flightTime' | 'flightNumber' | 'departureFlightDate' | 'departureFlightTime' | 'departureFlightNumber'
>;

/** The arrival flight of a pax (the original `flight*` fields). */
export function paxArrivalFlight(p: Partial<PaxFlightFields> | null | undefined): PaxFlightLeg {
  return {
    number: (p?.flightNumber ?? '').trim(),
    date: (p?.flightDate ?? '').slice(0, 10),
    time: (p?.flightTime ?? '').trim().slice(0, 5),
  };
}

/** The departure flight of a pax (the `departureFlight*` fields). */
export function paxDepartureFlight(p: Partial<PaxFlightFields> | null | undefined): PaxFlightLeg {
  return {
    number: (p?.departureFlightNumber ?? '').trim(),
    date: (p?.departureFlightDate ?? '').slice(0, 10),
    time: (p?.departureFlightTime ?? '').trim().slice(0, 5),
  };
}

/** The flight of the given kind. */
export function paxFlightLeg(p: Partial<PaxFlightFields> | null | undefined, kind: PaxFlightKind): PaxFlightLeg {
  return kind === 'arrival' ? paxArrivalFlight(p) : paxDepartureFlight(p);
}

/** True when any of the three parts of the flight is entered. */
export const paxFlightLegHasDetails = (f: PaxFlightLeg): boolean => !!(f.number || f.date || f.time);
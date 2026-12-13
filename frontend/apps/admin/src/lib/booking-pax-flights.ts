import type { BookingPaxDetail } from "@/lib/api/bookingApi";

/**
 * Pure helpers for "which pax is on which itinerary flight".
 *
 * An itinerary flight is an item of a day's `airlineSelections` (the airline chips on the day accordion). The office
 * picks, per pax, which of those flights the pax is travelling on; the choice is stored on the pax as
 * `assignedFlights` (a list of flight keys). Nothing is ever assigned automatically — a pax with no
 * `assignedFlights` is simply on none of the itinerary flights.
 *
 * A flight is identified by its `_instanceKey` (set on every airline item added through the day accordion), so the
 * assignment keeps following the flight when its day is moved, merged or renumbered. Older items that never got an
 * `_instanceKey` fall back to a key built from the airline / sector / service and their order of appearance.
 */

export interface ItineraryFlight {
  /** Stable key stored in `BookingPaxDetail.assignedFlights`. */
  key: string;
  dayNumber: number;
  vendorName: string;
  sectorName: string | null;
  /** Departure date, yyyy-MM-dd, when the flight has one. */
  flightDate: string | null;
  /** Arrival date, yyyy-MM-dd (domestic flights), when the flight has one. */
  flightArrivalDate: string | null;
  /** 24h time, HH:mm. */
  flightTime: string | null;
  flightNumber: string | null;
  /** The raw airline selection, for callers that need more of it. */
  selection: any;
}

const clean = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return s ? s : null;
};

/**
 * Every airline item of the given days, in day order, each with its stable key. Days can be the itinerary's own
 * days, the combined days of a multi-package booking or the edited day list of the Edit page.
 */
export function collectItineraryFlights(days: any[] | null | undefined): ItineraryFlight[] {
  const out: ItineraryFlight[] = [];
  const seen = new Map<string, number>();
  const sorted = [...(days ?? [])].sort((a, b) => Number(a?.dayNumber ?? 0) - Number(b?.dayNumber ?? 0));
  for (const day of sorted) {
    for (const a of day?.airlineSelections ?? []) {
      let key: string;
      const ik = clean(a?._instanceKey);
      if (ik) {
        key = `ik:${ik}`;
      } else {
        const base = `lg:${clean(a?.vendorId) ?? ""}|${clean(a?.serviceId) ?? ""}|${clean(a?.sectorId) ?? ""}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        key = `${base}#${n}`;
      }
      out.push({
        key,
        dayNumber: Number(day?.dayNumber ?? 0),
        vendorName: clean(a?.vendorName) ?? "Flight",
        sectorName: clean(a?.sectorName),
        flightDate: clean(a?.flightDate),
        flightArrivalDate: clean(a?.flightArrivalDate),
        flightTime: clean(a?.flightTime),
        flightNumber: clean(a?.flightNumber),
        selection: a,
      });
    }
  }
  return out;
}

/** One-line label, e.g. "Buddha Air · KTM → PKR · BHA 101 · 12 Apr 2027 08:30". */
export function describeFlight(f: ItineraryFlight): string {
  const parts = [f.vendorName];
  if (f.sectorName) parts.push(f.sectorName);
  if (f.flightNumber) parts.push(f.flightNumber);
  const when = [f.flightDate, f.flightTime].filter(Boolean).join(" ");
  if (when) parts.push(when);
  return parts.join(" · ");
}

/** The flight keys a pax has that still exist in the itinerary (a removed flight is silently ignored). */
export function assignedFlightKeysOf(pax: Pick<BookingPaxDetail, "assignedFlights"> | null | undefined, flights: ItineraryFlight[]): string[] {
  const live = new Set(flights.map((f) => f.key));
  return (pax?.assignedFlights ?? []).filter((k) => live.has(k));
}

/** The itinerary flights a pax is assigned to, in itinerary order. */
export function flightsOfPax(pax: Pick<BookingPaxDetail, "assignedFlights"> | null | undefined, flights: ItineraryFlight[]): ItineraryFlight[] {
  const mine = new Set(pax?.assignedFlights ?? []);
  return flights.filter((f) => mine.has(f.key));
}

/** The pax assigned to one flight, in pax order. */
export function paxOfFlight<T extends Pick<BookingPaxDetail, "assignedFlights">>(flightKey: string, paxList: T[] | null | undefined): T[] {
  return (paxList ?? []).filter((p) => (p.assignedFlights ?? []).includes(flightKey));
}

/**
 * Returns the pax list with every `assignedFlights` entry that no longer matches an itinerary flight removed
 * (e.g. the airline was deleted from its day after being assigned). A pax that ends up with none loses the field
 * entirely, so its shape is the same as a pax that never had one. Pax that need no change are returned as they are.
 */
export function pruneAssignedFlights<T extends BookingPaxDetail>(paxList: T[], flights: ItineraryFlight[]): T[] {
  const live = new Set(flights.map((f) => f.key));
  return paxList.map((p) => {
    const cur = p.assignedFlights;
    if (!cur || cur.length === 0) {
      if (cur) {
        const { assignedFlights: _drop, ...rest } = p as any;
        return rest as T;
      }
      return p;
    }
    const kept = cur.filter((k) => live.has(k));
    if (kept.length === cur.length) return p;
    if (kept.length === 0) {
      const { assignedFlights: _drop, ...rest } = p as any;
      return rest as T;
    }
    return { ...p, assignedFlights: kept };
  });
}
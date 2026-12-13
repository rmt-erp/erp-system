import type { Booking } from '../entities/booking.entity';
import type { TicketingSectorClass } from '../entities/booking-ticketing.entity';
import { addDaysIso, dayDateOffset, toIsoDate } from './vendor-email-lines.util';

/**
 * Ticketing works on the AIRLINE lines of a booking's frozen itinerary snapshot.
 *
 * Only two kinds of sector are emailed to the airline by Ticketing:
 *   • STOL          — short take-off & landing sectors (Lukla, Jomsom, Simikot …)
 *   • INTERNATIONAL — sectors costed as an international airline
 *
 * The itinerary has no "STOL" flag, so a sector is treated as STOL when its name mentions one of the
 * STOL airports / codes below (extend the list as new STOL sectors are priced). International comes from the
 * `_selectedAirlineType` the planner chose when adding the airline to the day. Ticketing can always override the class
 * on a line, and the saved override wins.
 */

/** Names or IATA/ICAO-style codes of STOL airstrips. Lower-case; matched as whole words in the sector name. */
export const STOL_AIRPORT_KEYWORDS = [
  'lukla', 'lua',
  'jomsom', 'jmo',
  'simikot', 'smk',
  'phaplu', 'pph',
  'syangboche', 'syb',
  'manang', 'ngx', 'hongde',
  'rara', 'talcha', 'rra',
  'juphal', 'dolpa', 'dnp',
  'suketar', 'taplejung', 'tpj',
  'lamidanda', 'ldn',
  'bhojpur', 'bhr',
  'rumjatar', 'rjr',
  'tumlingtar', 'tmi',
  'ramechhap', 'manthali', 'rhp',
  'humla', 'hum',
  'chaurjahari', 'cjj',
  'sanfebagar', 'sfb',
  'darchula', 'gokuleshwar',
  'bajura', 'baj', 'kolti',
  'bajhang', 'bhj',
  'dhorpatan', 'dhp',
  'meghauli', 'mey',
];

export interface TicketingAirlineLine {
  /** "<dayNumber>:<index within that day's airlineSelections>" */
  lineKey: string;
  dayNumber: number;
  /** Position of this selection within its day. */
  indexInDay: number;
  airlineId: string | null;
  airlineName: string;
  sectorName: string | null;
  /** The airline SERVICE and the sector picked on the itinerary (used to look up the RMT price). */
  serviceId: string | null;
  sectorId: string | null;
  flightNumber: string | null;
  /** yyyy-MM-dd — booking departure date + (dayNumber − 1). */
  travelDate: string | null;
  /** The airline type chosen on the itinerary: local | foreigner | international | charter. */
  airlineType: string | null;
  /** Class worked out from the itinerary alone (a saved override on the ticketing record wins). */
  sectorClass: TicketingSectorClass;
  itineraryId: string | null;
  itineraryTitle: string | null;
  notes: string | null;
}

const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Is this sector name one of the STOL sectors? */
export function isStolSectorName(sectorName: string | null | undefined): boolean {
  if (!sectorName) return false;
  const words = new Set(wordsOf(sectorName));
  return STOL_AIRPORT_KEYWORDS.some((k) => words.has(k));
}

export function classifyAirlineSector(airlineType: string | null | undefined, sectorName: string | null | undefined): TicketingSectorClass {
  const t = (airlineType ?? '').toLowerCase();
  if (t === 'international') return 'international';
  if (t === 'charter') return 'other';
  return isStolSectorName(sectorName) ? 'stol' : 'other';
}

/** Only these two classes are emailed to the airline. */
export const isEmailedSectorClass = (c: TicketingSectorClass | string | null | undefined) => c === 'stol' || c === 'international';

export const SECTOR_CLASS_LABEL: Record<TicketingSectorClass, string> = {
  stol: 'STOL',
  international: 'International',
  other: 'Other',
};

/** Every airline line of the booking, in itinerary order. */
export function collectAirlineLines(booking: Booking): TicketingAirlineLine[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const departure = toIsoDate(booking.departureDate);
  const distinctPackages = new Set(
    days.map((d) => d?.packageItineraryId ?? d?._packageItineraryId ?? null).filter((id): id is string => !!id),
  );
  const isMulti = distinctPackages.size > 1;
  const out: TicketingAirlineLine[] = [];

  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    const dayDate = departure ? addDaysIso(departure, dayDateOffset(day, dayNumber)) : null;
    (day?.airlineSelections ?? []).forEach((a: any, i: number) => {
      const airlineType: string | null = a?._selectedAirlineType ?? a?._pricing?.airlineType ?? null;
      const sectorName: string | null = a?.sectorName ?? null;
      out.push({
        lineKey: `${dayNumber}:${i}`,
        dayNumber,
        indexInDay: i,
        airlineId: a?.vendorId ?? a?.serviceId ?? null,
        airlineName: a?.vendorName ?? 'Airline',
        sectorName,
        serviceId: a?.serviceId ?? a?.vendorId ?? null,
        sectorId: a?.sectorId ?? null,
        flightNumber: a?.flightNumber ?? null,
        travelDate: dayDate,
        airlineType,
        sectorClass: classifyAirlineSector(airlineType, sectorName),
        itineraryId: isMulti ? (day?.packageItineraryId ?? day?._packageItineraryId ?? null) : null,
        itineraryTitle: isMulti ? (day?.packageTitle ?? null) : null,
        notes: a?.notes?.toString().trim() || null,
      });
    });
  });
  return out;
}
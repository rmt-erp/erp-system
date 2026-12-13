import type { Booking } from "@/lib/api/bookingApi";
import type { ItineraryDay } from "@/lib/api/itineraryApi";
import { buildLegacyWorkingDays, normalizeDays } from "@/app/(dashboard)/bookings/[id]/edit/components/booking-days";
import { collectItineraryFlights, type ItineraryFlight } from "@/lib/booking-pax-flights";

// Reserved keys inside Booking.addedItems — the same values the booking Edit page uses.
const EDITOR_KEY = "_editor";
const INSERTED_DAYS_KEY = "_insertedDayNumbers";

/**
 * The booking's own day list as last saved — what the Edit page shows and what the itinerary is built from. Read-only,
 * never writes anything. Follows the same rules as the Edit page / latest-pricing hook: a booking saved by the current
 * Edit page keeps its days in `itinerarySnapshot`; one saved by the older layered Edit page is rebuilt from the frozen
 * snapshot plus its deleted / inserted / added days.
 */
export function bookingWorkingDays(booking: Booking | null | undefined): ItineraryDay[] {
  if (!booking) return [];
  const rawAdded: Record<string, any> = (booking as any).addedItems ?? {};
  const editor = rawAdded[EDITOR_KEY];
  const snapshot: any[] | null = Array.isArray(booking.itinerarySnapshot) ? (booking.itinerarySnapshot as any[]) : null;
  const isNewShape = editor?.version === 2 && Array.isArray(snapshot);
  if (isNewShape) {
    const corrupt = snapshot!.some((d: any) => !d || typeof d !== "object" || Array.isArray(d));
    const repaired = corrupt && Array.isArray(editor?.originalDays);
    return normalizeDays((repaired ? editor.originalDays : snapshot) as ItineraryDay[]);
  }
  if (!snapshot?.length) return [];

  const frozen = snapshot.map((d: any) => ({
    ...d,
    _packageItineraryId: d._packageItineraryId ?? d.packageItineraryId,
    _packageTitle: d._packageTitle ?? d.packageTitle,
  }));
  const parsedAdded: Record<number, ItineraryDay> = {};
  for (const [k, v] of Object.entries(rawAdded)) {
    if (k === INSERTED_DAYS_KEY || k === EDITOR_KEY) continue;
    const n = Number(k);
    if (!Number.isNaN(n) && v) parsedAdded[n] = v as ItineraryDay;
  }
  const rawInserted = rawAdded[INSERTED_DAYS_KEY];
  const insertedDayNumbers: number[] = Array.isArray(rawInserted)
    ? Array.from(new Set<number>(rawInserted.map(Number).filter((n: number) => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b)
    : [];
  return buildLegacyWorkingDays({
    frozenDays: frozen as ItineraryDay[],
    deletedDayNumbers: booking.deletedDayNumbers ?? [],
    insertedDayNumbers,
    addedDays: parsedAdded,
    departureDate: booking.departureDate ?? null,
    returnDate: booking.returnDate ?? null,
  });
}

/** Every itinerary flight (airline item) of a booking, in day order, with its key — see lib/booking-pax-flights.ts. */
export function bookingItineraryFlights(booking: Booking | null | undefined): ItineraryFlight[] {
  return collectItineraryFlights(bookingWorkingDays(booking));
}
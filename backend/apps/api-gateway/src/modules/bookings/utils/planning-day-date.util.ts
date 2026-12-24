import { toIsoDate } from './booking-trip-amend.util';

/**
 * The calendar date (yyyy-MM-dd) of one booking day, by the same rule as the booking's Itinerary table:
 *   • a day with its own chosen date (`_additionalDate`) keeps exactly that date
 *   • the last day is the return date (unless it is a post night)
 *   • otherwise departure date + day number − 1 (− 2 for a post night, which shares the last day's date)
 * Null when the booking has no travel date.
 */
export function planningDayDate(booking: any, day: any, dayNumber: number, lastDayNumber: number): string | null {
  const chosen = String(day?._additionalDate ?? '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(chosen)) return chosen;
  const start = toIsoDate(booking?.departureDate);
  if (!start) return null;
  const post = day?._nightExtension === 'post';
  const end = toIsoDate(booking?.returnDate);
  if (end && dayNumber === lastDayNumber && !post) return end;
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, dayNumber - (post ? 2 : 1)));
  return d.toISOString().slice(0, 10);
}
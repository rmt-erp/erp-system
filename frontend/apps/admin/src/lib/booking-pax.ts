import type { BookingPaxDetail } from '@/lib/api/bookingApi';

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
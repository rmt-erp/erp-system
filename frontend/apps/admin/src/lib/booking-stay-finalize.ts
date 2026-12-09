// ─────────────────────────────────────────────────────────────────────────────
// booking-stay-finalize — "Finalize Booking" of a Pre / Post night (Stay → View more).
//
// The server writes `_stayFinalized` on the night's hotel line. It remembers a SIGNATURE of the night's room list
// (`_nightRooms`); once the pax / rooms of the night change, the signature no longer matches and the night counts as not
// finalized again. This file reads that marker for the Itinerary table.
//
// `nightRoomsSignature` must give the same text as the server's (backend …/utils/stay-finalize.util.ts) — keep the two
// in step.
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient } from '@/lib/api/client';

/** Result of finalizing / re-opening a night. */
export interface FinalizeStayNightResult {
  dayNumber: number;
  hotelIndex: number;
  finalized: boolean;
  finalizedAt: string | null;
  finalizedByName: string | null;
}

/**
 * Itinerary table → Stay → View more → "Finalize Booking": finalize (or take back) ONE Pre / Post night. Once finalized,
 * the stay vendor email lists only that night's pax. `hotelIndex` = the hotel line's place among its day's hotel lines.
 */
export const finalizeStayNight = (
  bookingId: string,
  payload: { dayNumber: number; hotelIndex: number; finalized: boolean },
): Promise<FinalizeStayNightResult> =>
  apiClient.patch<FinalizeStayNightResult>(`/bookings/${bookingId}/itinerary-table/stay-finalize`, payload).then((r) => r.data);

/** Signature of "which pax sleep in which room type" — ignores room numbers and the order of rooms / pax. */
export function nightRoomsSignature(rooms: unknown): string {
  const list = (Array.isArray(rooms) ? rooms : []).map((r: any, i: number) => ({
    roomNo: Number(r?.roomNo) || i + 1,
    roomTypeName: String(r?.roomTypeName ?? '').trim(),
    paxIds: (Array.isArray(r?.paxIds) ? r.paxIds : []).filter((id: unknown): id is string => typeof id === 'string' && !!id),
  }));
  return list
    .sort((a, b) => a.roomNo - b.roomNo)
    .map((r) => `${r.roomTypeName}:${[...r.paxIds].sort().join(',')}`)
    .sort()
    .join('|');
}

export interface StayFinalizationInfo {
  /** The marker still matches the night's rooms. */
  finalized: boolean;
  /** A marker exists but the night's pax / rooms changed since — it has to be finalized again. */
  outdated: boolean;
  finalizedAt: string | null;
  finalizedByName: string | null;
}

/** Reads the `_stayFinalized` marker of a hotel line of the itinerary. */
export function stayFinalizationOf(hotel: any): StayFinalizationInfo {
  const m = hotel?._stayFinalized;
  const hasMarker = !!m && typeof m === 'object' && typeof m.signature === 'string' && !!m.signature;
  const matches = hasMarker && m.signature === nightRoomsSignature(hotel?._nightRooms);
  return {
    finalized: matches,
    outdated: hasMarker && !matches,
    finalizedAt: matches && typeof m.at === 'string' ? m.at : null,
    finalizedByName: matches && typeof m.byName === 'string' ? m.byName : null,
  };
}
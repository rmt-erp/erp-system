// ─────────────────────────────────────────────────────────────────────────────
// GroupSize — the "GROUP SIZE" / "PAX GROUP SIZE" value shared by all three Excel exports
// (Hotel, Flight, Activities), so the three sheets can never disagree.
//
//   no tour leader     →  "12"
//   with tour leader   →  "12 + 1"   (pax + number of tour leaders)
//
// Where the tour-leader number comes from:
//   • Block booking    → blockTourLeaderRooms on the booking itself.
//   • Standard booking → the booking's itinerary package(s): hasTourLeader + tourLeaderCount.
//                        A booking made of several packages uses the largest count (one leader
//                        travels the whole trip — counts are not added up across packages).
//
// Read-only: nothing is written back anywhere.
// ─────────────────────────────────────────────────────────────────────────────

import type { Booking } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';

/** itineraryId → number of tour leaders on that package (0 when it has none). */
export type TourLeaderMap = Map<string, number>;

const idsOf = (b: Booking): string[] => {
  const ids = Array.isArray(b.itineraryIds) && b.itineraryIds.length ? b.itineraryIds : b.itineraryId ? [b.itineraryId] : [];
  return ids.filter(Boolean);
};

/**
 * Looks up the tour-leader count of every itinerary the given standard bookings were made from.
 * Never throws — an itinerary that can't be read simply counts as "no tour leader".
 */
export async function loadTourLeaderCounts(bookings: Booking[]): Promise<TourLeaderMap> {
  const map: TourLeaderMap = new Map();
  const ids = new Set<string>();
  for (const b of bookings) {
    if (b.status === 'cancelled' || b.bookingType === 'block') continue;
    idsOf(b).forEach((id) => ids.add(id));
  }
  const list = Array.from(ids);
  const BATCH = 6;
  for (let i = 0; i < list.length; i += BATCH) {
    await Promise.all(
      list.slice(i, i + BATCH).map(async (id) => {
        try {
          const it = await itineraryApi.get(id);
          const n = it?.hasTourLeader ? Number(it.tourLeaderCount) || 0 : 0;
          map.set(id, n > 0 ? n : 0);
        } catch {
          map.set(id, 0);
        }
      }),
    );
  }
  return map;
}

/** Number of tour leaders travelling with this booking. */
export function tourLeaderCountOf(b: Booking, tourLeaders?: TourLeaderMap): number {
  if (b.bookingType === 'block') return Number(b.blockTourLeaderRooms) || 0;
  if (!tourLeaders) return 0;
  return idsOf(b).reduce((max, id) => Math.max(max, tourLeaders.get(id) ?? 0), 0);
}

/** "12" or "12 + 1" (pax + tour leaders). */
export function groupSizeOf(b: Booking, tourLeaders?: TourLeaderMap): string {
  const pax = b.paxSize || (b.adultsCount || 0) + (b.childrenCount || 0);
  const tl = tourLeaderCountOf(b, tourLeaders);
  return tl > 0 ? `${pax} + ${tl}` : String(pax || '');
}
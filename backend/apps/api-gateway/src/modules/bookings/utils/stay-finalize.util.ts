// ─────────────────────────────────────────────────────────────────────────────
// Stay "Finalize Booking" for Pre / Post nights.
//
// In the Stay column of the booking's Itinerary table, the "View more" window of a Pre / Post night has a
// "Finalize Booking" button. It writes a marker on that night's hotel line (`_stayFinalized` on the hotel selection of
// the itinerary day), which says: "the rooms and pax listed on this night are final".
//
// The marker remembers a SIGNATURE of the room list (`_nightRooms`) it was made for. If the pax / rooms of the night
// change afterwards, the signature no longer matches, so the night counts as NOT finalized again (and the vendor email
// goes back to listing it as before) until somebody finalizes it again. Nothing else has to clear the marker.
//
// Pure helpers — no Nest / TypeORM imports. The browser has the same signature function
// (frontend lib/booking-stay-finalize.ts); keep the two in step.
// ─────────────────────────────────────────────────────────────────────────────

export interface NightRoomLike {
  roomNo?: unknown;
  roomTypeName?: unknown;
  paxIds?: unknown;
}

/** What `_stayFinalized` holds on a hotel line. */
export interface StayFinalizedMarker {
  /** Signature of the room list the night was finalized with. */
  signature: string;
  /** ISO timestamp. */
  at: string;
  byId: string | null;
  byName: string | null;
}

const cleanRooms = (rooms: unknown): { roomNo: number; roomTypeName: string; paxIds: string[] }[] =>
  (Array.isArray(rooms) ? (rooms as NightRoomLike[]) : [])
    .map((r, i) => ({
      roomNo: Number(r?.roomNo) || i + 1,
      roomTypeName: String(r?.roomTypeName ?? '').trim(),
      paxIds: (Array.isArray(r?.paxIds) ? (r.paxIds as unknown[]) : []).filter((id): id is string => typeof id === 'string' && !!id),
    }))
    .sort((a, b) => a.roomNo - b.roomNo);

/**
 * A stable text for "which pax sleep in which room type of this night". Room numbers, the order of the rooms and the
 * order of the pax inside a room do not change it; a different pax, room type or room count does.
 */
export function nightRoomsSignature(rooms: unknown): string {
  return cleanRooms(rooms)
    .map((r) => `${r.roomTypeName}:${[...r.paxIds].sort().join(',')}`)
    .sort()
    .join('|');
}

/** True when the night has at least one pax in a room — only then is there anything to finalize. */
export function nightHasPax(h: any): boolean {
  return cleanRooms(h?._nightRooms).some((r) => r.paxIds.length > 0);
}

/** The finalized marker of a hotel line, or null when there is none or it no longer matches the night's rooms. */
export function activeStayFinalization(h: any): StayFinalizedMarker | null {
  const m = h?._stayFinalized;
  if (!m || typeof m !== 'object' || typeof m.signature !== 'string' || !m.signature) return null;
  if (m.signature !== nightRoomsSignature(h?._nightRooms)) return null;
  return {
    signature: m.signature,
    at: typeof m.at === 'string' ? m.at : '',
    byId: typeof m.byId === 'string' ? m.byId : null,
    byName: typeof m.byName === 'string' ? m.byName : null,
  };
}

/** Marks a hotel line as finalized (returns a copy; the input is not changed). */
export function withStayFinalized(h: any, by: { id?: string | null; name?: string | null }, now: Date = new Date()): any {
  const marker: StayFinalizedMarker = {
    signature: nightRoomsSignature(h?._nightRooms),
    at: now.toISOString(),
    byId: by?.id ?? null,
    byName: by?.name ?? null,
  };
  return { ...h, _stayFinalized: marker };
}

/** Removes the finalized marker from a hotel line (returns a copy). */
export function withoutStayFinalized(h: any): any {
  const { _stayFinalized: _drop, ...rest } = h ?? {};
  return rest;
}

/**
 * The rooms the vendor email lists for a FINALIZED night: only rooms that have at least one pax (a room nobody sleeps in
 * is left out) — and since each room lists its own pax, a pax who is not staying has no row at all.
 */
export function finalizedNightRooms(
  rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[],
): { roomNo: number; roomTypeName: string; paxIds: string[] }[] {
  return rooms.filter((r) => r.paxIds.length > 0);
}
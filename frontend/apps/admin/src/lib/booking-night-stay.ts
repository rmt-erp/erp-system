import type { BookingNightStay, BookingPaxDetail } from '@/lib/api/bookingApi';
import type { InventoryRoomTypeItem } from '@/lib/api/vendorApi';

/**
 * Pure helpers for the PRE-NIGHT / POST-NIGHT stay of each pax (block bookings, QT Generate).
 *
 * Each pax carries `preNight` and `postNight`: { stay, roomNo, roomTypeId, roomTypeName }.
 * Pax of the same night with the same `roomNo` share ONE room, so the number of rooms, the room types
 * and who sleeps where can all be worked out from the pax list — nothing else is stored.
 *
 * A room has one type: choosing a type for a pax changes it for everyone in that room number, and joining
 * an existing room number adopts that room's type.
 */

export type NightKey = 'preNight' | 'postNight';

export const NIGHTS: { key: NightKey; label: string; short: string }[] = [
  { key: 'preNight', label: 'Pre-night', short: 'Pre' },
  { key: 'postNight', label: 'Post-night', short: 'Post' },
];

export const nightLabel = (key: NightKey) => (key === 'preNight' ? 'Pre-night' : 'Post-night');

export const emptyNight = (): BookingNightStay => ({ stay: false, roomNo: null, roomTypeId: null, roomTypeName: null });

const night = (p: BookingPaxDetail, key: NightKey): BookingNightStay => p[key] ?? emptyNight();

/** True when this pax stays that night. */
export const staysNight = (p: BookingPaxDetail, key: NightKey): boolean => p[key]?.stay === true;

/** True when any pax stays a pre-night or a post-night. */
export const anyNightStay = (list: BookingPaxDetail[]): boolean =>
  list.some((p) => staysNight(p, 'preNight') || staysNight(p, 'postNight'));

/** The room numbers other pax already use on that night, each with its room type (if one was chosen yet). */
export function usedNightRooms(
  list: BookingPaxDetail[],
  key: NightKey,
  exceptPaxId?: string,
): Map<number, { roomTypeId: string | null; roomTypeName: string | null }> {
  const out = new Map<number, { roomTypeId: string | null; roomTypeName: string | null }>();
  for (const p of list) {
    if (p.id === exceptPaxId) continue;
    const n = p[key];
    if (!n?.stay || !n.roomNo) continue;
    const cur = out.get(n.roomNo);
    if (!cur || (!cur.roomTypeId && n.roomTypeId)) out.set(n.roomNo, { roomTypeId: n.roomTypeId, roomTypeName: n.roomTypeName });
  }
  return out;
}

/** Smallest room number (1, 2, 3 …) nobody else uses on that night. */
export function nextFreeNightRoomNo(list: BookingPaxDetail[], key: NightKey, exceptPaxId?: string): number {
  const used = usedNightRooms(list, key, exceptPaxId);
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

const withNight = (list: BookingPaxDetail[], paxId: string, key: NightKey, next: BookingNightStay): BookingPaxDetail[] =>
  list.map((p) => (p.id === paxId ? { ...p, [key]: next } : p));

/** Ticks / unticks "stays this night". Ticking puts the pax in the next free room; unticking clears the choice. */
export function setNightStay(list: BookingPaxDetail[], paxId: string, key: NightKey, stay: boolean): BookingPaxDetail[] {
  if (!stay) return withNight(list, paxId, key, emptyNight());
  const cur = list.find((p) => p.id === paxId);
  if (!cur) return list;
  const prev = night(cur, key);
  return withNight(list, paxId, key, {
    stay: true,
    roomNo: prev.roomNo ?? nextFreeNightRoomNo(list, key, paxId),
    roomTypeId: prev.roomTypeId,
    roomTypeName: prev.roomTypeName,
  });
}

/** Moves a pax to another room number of that night; an existing room's type is adopted. */
export function setNightRoomNo(list: BookingPaxDetail[], paxId: string, key: NightKey, roomNo: number): BookingPaxDetail[] {
  const cur = list.find((p) => p.id === paxId);
  if (!cur) return list;
  const existing = usedNightRooms(list, key, paxId).get(roomNo);
  const prev = night(cur, key);
  return withNight(list, paxId, key, {
    stay: true,
    roomNo,
    roomTypeId: existing?.roomTypeId ?? prev.roomTypeId,
    roomTypeName: existing?.roomTypeId ? existing.roomTypeName : prev.roomTypeName,
  });
}

/** Chooses the room type of a pax's room — everyone sharing that room number gets the same type. */
export function setNightRoomType(
  list: BookingPaxDetail[],
  paxId: string,
  key: NightKey,
  roomType: Pick<InventoryRoomTypeItem, 'id' | 'name'> | null,
): BookingPaxDetail[] {
  const cur = list.find((p) => p.id === paxId);
  if (!cur) return list;
  const roomNo = night(cur, key).roomNo;
  const typeId = roomType?.id ?? null;
  const typeName = roomType?.name ?? null;
  return list.map((p) => {
    const n = p[key];
    const sameRoom = p.id === paxId || (!!roomNo && !!n?.stay && n.roomNo === roomNo);
    return sameRoom ? { ...p, [key]: { ...night(p, key), stay: true, roomNo, roomTypeId: typeId, roomTypeName: typeName } } : p;
  });
}

export interface NightRoom {
  roomNo: number;
  roomTypeId: string | null;
  roomTypeName: string | null;
  paxIds: string[];
}

/** The rooms of one night, in room-number order, with the pax in each. */
export function nightRooms(list: BookingPaxDetail[], key: NightKey): NightRoom[] {
  const map = new Map<number, NightRoom>();
  for (const p of list) {
    const n = p[key];
    if (!n?.stay || !n.roomNo) continue;
    const room = map.get(n.roomNo) ?? { roomNo: n.roomNo, roomTypeId: null, roomTypeName: null, paxIds: [] };
    if (!room.roomTypeId && n.roomTypeId) {
      room.roomTypeId = n.roomTypeId;
      room.roomTypeName = n.roomTypeName;
    }
    room.paxIds.push(p.id);
    map.set(n.roomNo, room);
  }
  return [...map.values()].sort((a, b) => a.roomNo - b.roomNo);
}

/** Pax staying that night who have not been given a room number yet (should not happen through the form). */
const stayingWithoutRoom = (list: BookingPaxDetail[], key: NightKey) => list.filter((p) => staysNight(p, key) && !p[key]?.roomNo);

export interface NightSummary {
  key: NightKey;
  label: string;
  paxCount: number;
  roomCount: number;
  /** "2 × Twin, 1 × Single" — biggest group first. Empty when nobody stays. */
  roomMix: string;
  rooms: NightRoom[];
}

export function summariseNight(list: BookingPaxDetail[], key: NightKey): NightSummary {
  const rooms = nightRooms(list, key);
  const counts = new Map<string, number>();
  for (const r of rooms) {
    const name = (r.roomTypeName ?? '').trim() || 'Room type not set';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const roomMix = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, n]) => `${n} × ${name}`)
    .join(', ');
  return {
    key,
    label: nightLabel(key),
    paxCount: list.filter((p) => staysNight(p, key)).length,
    roomCount: rooms.length,
    roomMix,
    rooms,
  };
}

/**
 * What must be fixed before the QT can be generated. Mirrors the server (utils/block-workflow.util.ts →
 * nightStayProblems). Nobody staying a night is fine. (Like the main room section, a room over its type's
 * capacity is only warned about in the form, never blocked.)
 */
export function nightStayProblems(list: BookingPaxDetail[]): string[] {
  const out: string[] = [];
  const no = (p: BookingPaxDetail, i: number) => (p.label ?? '').trim() || String(i + 1);
  for (const { key, label } of NIGHTS) {
    const staying = list.map((p, i) => ({ p, n: no(p, i) })).filter(({ p }) => staysNight(p, key));
    if (!staying.length) continue;
    const noType = staying.filter(({ p }) => !p[key]?.roomTypeId).map(({ n }) => n);
    if (noType.length) out.push(`Choose a ${label.toLowerCase()} room type for pax ${noType.join(', ')}.`);
    if (stayingWithoutRoom(list, key).length) out.push(`Choose a ${label.toLowerCase()} room number for every pax who stays.`);
    for (const room of nightRooms(list, key)) {
      const types = new Set(
        staying.filter(({ p }) => p[key]?.roomNo === room.roomNo && p[key]?.roomTypeId).map(({ p }) => p[key]!.roomTypeId as string),
      );
      if (types.size > 1) out.push(`${label} room ${room.roomNo} has pax with different room types — a room has one type.`);
    }
  }
  return out;
}
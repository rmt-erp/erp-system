// ─────────────────────────────────────────────────────────────────────────────
// booking-night-pax — "which pax stays this night, and in which room".
//
// Used by the pax cards of Additional booking (pre night / post night). It is only a different VIEW of the data
// the night already stores, so nothing about saving changes:
//
//   • `choice.rooms`  → the rooms of one hotel line of the night: "2 × Double, 1 × Triple"
//   • `sharing`       → room key ("Double#1") → ids of the pax sleeping in it. The first id is the pax who picked the
//                       room ("owner"); the pax after them SHARE it.
//
// Two kinds of hotel line:
//   • canAdd = true  → the hotel offers room types to choose from. The rooms of the night are exactly the rooms that
//                      have at least one pax in them: a pax who picks a room type opens a new room, and a room whose
//                      last pax leaves is removed.
//   • canAdd = false → the hotel has no room rates, so the night keeps the rooms of the trip stay. Those rooms are
//                      fixed; pax can only move between them.
//
// Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import {
  autoAssignPax,
  changeNightCategory,
  defaultNightChoice,
  expandRooms,
  hasRoomChoice,
  hotelCategoryOf,
  pruneSharing,
  roomKey,
  roomOptionsOf,
  togglePaxInRoom,
  type AdditionalKind,
  type NightHotelChoice,
  type NightRoomRow,
  type PaxSharing,
  type RoomSlot,
  type RoomTypeOption,
} from '@/lib/booking-additional';

/** One hotel line of one night: its rooms and who is in them. */
export interface NightLine {
  choice: NightHotelChoice;
  sharing: PaxSharing;
}

/** Where one pax sleeps on a night. */
export interface PaxPlacement {
  slot: RoomSlot;
  /** True for the pax who picked the room (first in it); false for a pax who shares it. */
  owner: boolean;
  /** Ids of the other pax in the same room. */
  mates: string[];
  /** Pax in the room, this one included. */
  count: number;
}

/** The slots (physical rooms) of a night line. */
export const lineSlots = (options: RoomTypeOption[], choice: NightHotelChoice): RoomSlot[] => expandRooms(choice.rooms, options);

/** True when this hotel line lets the pax choose a room type (and so open new rooms). */
export const canAddRooms = (hotel: any): boolean => hasRoomChoice(hotel);

/** True when pax can be placed on this hotel line at all: it offers room types, or it carries rooms already. */
export function isPlaceable(hotel: any, line: NightLine): boolean {
  if (hasRoomChoice(hotel)) return true;
  return lineSlots(roomOptionsOf(hotel, line.choice.category), line.choice).length > 0;
}

/** A sensible room type for a pax who has just been ticked in: a double if the hotel has one, else its first type. */
export function defaultRoomTypeName(options: RoomTypeOption[]): string | null {
  return (options.find((o) => o.capacity === 2) ?? options[0])?.roomTypeName ?? null;
}

/**
 * Puts the line in order: every pax in one room only, no room above its capacity, and — for a hotel with room types —
 * no empty rooms (the rooms are renumbered per type, so "Double#2" becomes "Double#1" when the first one is gone).
 */
export function tidyLine(options: RoomTypeOption[], line: NightLine, canAdd: boolean): NightLine {
  const slots = expandRooms(line.choice.rooms, options);
  const clean = pruneSharing(slots, line.sharing);
  const capped: PaxSharing = {};
  for (const s of slots) {
    const ids = (clean[s.key] ?? []).slice(0, s.capacity);
    if (ids.length > 0) capped[s.key] = ids;
  }
  if (!canAdd) return { choice: line.choice, sharing: capped };

  const rows: NightRoomRow[] = [];
  const sharing: PaxSharing = {};
  for (const s of slots) {
    const ids = capped[s.key];
    if (!ids) continue;
    let row = rows.find((r) => r.roomTypeName === s.roomTypeName);
    if (!row) {
      row = { roomTypeName: s.roomTypeName, qty: 0 };
      rows.push(row);
    }
    row.qty += 1;
    sharing[roomKey(s.roomTypeName, row.qty)] = ids;
  }
  return { choice: { ...line.choice, rooms: rows }, sharing };
}

const withoutPax = (sharing: PaxSharing, paxId: string): PaxSharing =>
  Object.fromEntries(Object.entries(sharing).map(([k, ids]) => [k, ids.filter((id) => id !== paxId)]));

/** Where this pax sleeps, or null when they are not placed in any room of the line. */
export function paxPlacement(slots: RoomSlot[], sharing: PaxSharing, paxId: string): PaxPlacement | null {
  for (const slot of slots) {
    const ids = sharing[slot.key] ?? [];
    const i = ids.indexOf(paxId);
    if (i >= 0) return { slot, owner: i === 0, mates: ids.filter((id) => id !== paxId), count: ids.length };
  }
  return null;
}

/** How many of the pax are placed in a room of the line. */
export function placedCount(slots: RoomSlot[], sharing: PaxSharing, paxIds: string[]): number {
  const ids = new Set(paxIds);
  let n = 0;
  for (const slot of slots) for (const id of sharing[slot.key] ?? []) if (ids.has(id)) n += 1;
  return n;
}

/**
 * The rooms this pax can move into: not their own, with a free bed. For a hotel with room types, only rooms that
 * somebody already opened ("share room with Pax 1"); for a fixed-rooms hotel every room with a free bed, empty or not.
 * A room that is full is not offered — it comes back as soon as somebody leaves it.
 */
export function joinableRooms(slots: RoomSlot[], sharing: PaxSharing, paxId: string, canAdd: boolean): RoomSlot[] {
  return slots.filter((s) => {
    const ids = sharing[s.key] ?? [];
    if (ids.includes(paxId)) return false;
    if (ids.length >= s.capacity) return false;
    return canAdd ? ids.length > 0 : true;
  });
}

/** Takes the pax out of their room (and removes the room when nobody is left in it and rooms are not fixed). */
export function removePaxFromLine(options: RoomTypeOption[], line: NightLine, paxId: string, canAdd: boolean): NightLine {
  return tidyLine(options, { choice: line.choice, sharing: withoutPax(line.sharing, paxId) }, canAdd);
}

/** The pax moves into room `slotKey` (a room with a free bed). Unchanged when the room does not exist or is full. */
export function placePaxInRoom(options: RoomTypeOption[], line: NightLine, paxId: string, slotKey: string, canAdd: boolean): NightLine {
  const slot = lineSlots(options, line.choice).find((s) => s.key === slotKey);
  if (!slot) return line;
  const ids = line.sharing[slotKey] ?? [];
  if (ids.includes(paxId)) return line;
  if (ids.length >= slot.capacity) return line;
  // togglePaxInRoom takes the pax out of the room they were in and puts them here.
  return tidyLine(options, { choice: line.choice, sharing: togglePaxInRoom(line.sharing, slotKey, paxId) }, canAdd);
}

/** The pax takes a NEW room of this type (a hotel with room types only). Unchanged when the type is not offered. */
export function placePaxInNewRoom(options: RoomTypeOption[], line: NightLine, paxId: string, roomTypeName: string): NightLine {
  if (!options.some((o) => o.roomTypeName === roomTypeName)) return line;
  const base = tidyLine(options, { choice: line.choice, sharing: withoutPax(line.sharing, paxId) }, true);
  const row = base.choice.rooms.find((r) => r.roomTypeName === roomTypeName);
  const qty = (row?.qty ?? 0) + 1;
  const rooms = row ? base.choice.rooms.map((r) => (r === row ? { ...r, qty } : r)) : [...base.choice.rooms, { roomTypeName, qty: 1 }];
  return {
    choice: { ...base.choice, rooms },
    sharing: { ...base.sharing, [roomKey(roomTypeName, qty)]: [paxId] },
  };
}

/** A pax who has just been ticked in gets a starting room: a new double (or the hotel's first type), or the first free bed. */
export function placePaxByDefault(options: RoomTypeOption[], line: NightLine, paxId: string, canAdd: boolean): NightLine {
  if (canAdd) {
    const type = defaultRoomTypeName(options);
    return type ? placePaxInNewRoom(options, line, paxId, type) : line;
  }
  const slots = lineSlots(options, line.choice);
  const free = joinableRooms(slots, line.sharing, paxId, false)[0];
  return free ? placePaxInRoom(options, line, paxId, free.key, false) : line;
}

/** The starting arrangement of a night: pax fill the rooms the trip stay has, in order, up to each room's capacity. */
export function seedLine(options: RoomTypeOption[], line: NightLine, paxIds: string[], canAdd: boolean): NightLine {
  const slots = lineSlots(options, line.choice);
  return tidyLine(options, { choice: line.choice, sharing: autoAssignPax(slots, paxIds) }, canAdd);
}

/**
 * Switches the room category of the line. Pax stay in rooms whose type the new category also offers (a room above the
 * new capacity keeps only as many pax as it holds); the others are taken out of their room.
 */
export function changeLineCategory(hotel: any, line: NightLine, category: string): NightLine {
  const choice = changeNightCategory(hotel, line.choice, category);
  const options = roomOptionsOf(hotel, choice.category);
  const slots = expandRooms(choice.rooms, options);
  return tidyLine(options, { choice, sharing: pruneSharing(slots, line.sharing) }, hasRoomChoice(hotel));
}

/** Pax of `before` that are no longer in a room in `after` — to tell the user who a category change moved out. */
export function paxLeftOut(beforeSharing: PaxSharing, afterSharing: PaxSharing): string[] {
  const after = new Set(Object.values(afterSharing).flat());
  return Object.values(beforeSharing)
    .flat()
    .filter((id) => !after.has(id));
}

// ── Custom pre night / post night of ONE pax ────────────────────────────────
//
// A pax can add a night of their own (any hotel, any date, any number of nights). It is an ordinary addition of the
// list — nothing about saving changes. When another pax adds a night with the SAME kind, date, number of nights and
// hotel, it is the same night: that pax joins it, so the rooms already opened show up as "Share with Pax 1".

/** What makes two nights "the same night": kind, first date, number of nights and the hotel(s). */
export interface NightSpec {
  kind: Extract<AdditionalKind, 'pre_night' | 'post_night'>;
  /** yyyy-MM-dd of the first night. */
  date: string;
  nights: number;
  hotels: any[];
}

/** Identifies the hotel line(s) by vendor — two hotels picked separately for the same vendor are the same hotel. */
export const hotelsKey = (hotels: any[]): string => hotels.map((h) => String(h?.vendorId ?? h?.vendorName ?? '')).join('|');

/** The night of `list` that is the same night as `spec`, if there is one. */
export function findMatchingNight<T extends { kind: AdditionalKind; date: string; nights: number }>(
  list: T[],
  spec: NightSpec,
  hotelsFor: (item: T) => any[],
): T | undefined {
  if (spec.hotels.length === 0) return undefined;
  const key = hotelsKey(spec.hotels);
  return list.find((n) => n.kind === spec.kind && n.date === spec.date && n.nights === spec.nights && hotelsKey(hotelsFor(n)) === key);
}

/**
 * The starting arrangement of a night nobody sleeps in yet. A hotel with room types starts with NO rooms (a room
 * exists only while a pax is in it); a hotel without room rates starts with the rooms of the trip stay.
 */
export function startingLine(hotel: any): NightLine {
  if (canAddRooms(hotel)) return { choice: { category: hotelCategoryOf(hotel), rooms: [] }, sharing: {} };
  return { choice: defaultNightChoice(hotel), sharing: {} };
}
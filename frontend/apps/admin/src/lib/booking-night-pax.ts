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
// A room's capacity is informational only: nothing here ever refuses a pax because a room is "full" — staff can put any
// number of pax in any room, and pax are never dropped from a room just because it holds more than its beds.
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
 * Puts the line in order: every pax in one room only and — for a hotel with room types — no empty rooms (the rooms
 * are renumbered per type, so "Double#2" becomes "Double#1" when the first one is gone). A room may hold more pax than
 * its capacity: nobody is cut off.
 */
export function tidyLine(options: RoomTypeOption[], line: NightLine, canAdd: boolean): NightLine {
  const slots = expandRooms(line.choice.rooms, options);
  const capped = pruneSharing(slots, line.sharing);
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
 * The rooms this pax can move into: not their own. For a hotel with room types, only rooms that somebody already
 * opened ("share room with Pax 1"); for a fixed-rooms hotel every room, empty or not. A room is never hidden or
 * disabled because it is "full" — the number of beds is only shown, not enforced.
 */
export function joinableRooms(slots: RoomSlot[], sharing: PaxSharing, paxId: string, canAdd: boolean): RoomSlot[] {
  return slots.filter((s) => {
    const ids = sharing[s.key] ?? [];
    if (ids.includes(paxId)) return false;
    return canAdd ? ids.length > 0 : true;
  });
}

/** Takes the pax out of their room (and removes the room when nobody is left in it and rooms are not fixed). */
export function removePaxFromLine(options: RoomTypeOption[], line: NightLine, paxId: string, canAdd: boolean): NightLine {
  return tidyLine(options, { choice: line.choice, sharing: withoutPax(line.sharing, paxId) }, canAdd);
}

/** The pax moves into room `slotKey` (whatever it holds already). Unchanged when the room does not exist. */
export function placePaxInRoom(options: RoomTypeOption[], line: NightLine, paxId: string, slotKey: string, canAdd: boolean): NightLine {
  const slot = lineSlots(options, line.choice).find((s) => s.key === slotKey);
  if (!slot) return line;
  const ids = line.sharing[slotKey] ?? [];
  if (ids.includes(paxId)) return line;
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

/**
 * A pax who has just been ticked in gets a starting room: a new double (or the hotel's first type), or — in a
 * fixed-rooms hotel — the first room with a free bed, else the room with the fewest pax (never "no room left").
 */
export function placePaxByDefault(options: RoomTypeOption[], line: NightLine, paxId: string, canAdd: boolean): NightLine {
  if (canAdd) {
    const type = defaultRoomTypeName(options);
    return type ? placePaxInNewRoom(options, line, paxId, type) : line;
  }
  const slots = lineSlots(options, line.choice);
  const others = joinableRooms(slots, line.sharing, paxId, false);
  const target = others.find((s) => (line.sharing[s.key] ?? []).length < s.capacity) ?? [...others].sort((a, b) => (line.sharing[a.key] ?? []).length - (line.sharing[b.key] ?? []).length)[0];
  return target ? placePaxInRoom(options, line, paxId, target.key, false) : line;
}

/** The starting arrangement of a night: pax fill the rooms the trip stay has, in order, up to each room's capacity. */
export function seedLine(options: RoomTypeOption[], line: NightLine, paxIds: string[], canAdd: boolean): NightLine {
  const slots = lineSlots(options, line.choice);
  return tidyLine(options, { choice: line.choice, sharing: autoAssignPax(slots, paxIds) }, canAdd);
}

/**
 * Switches the room category of the line. Pax stay in rooms whose type the new category also offers; a pax whose room
 * type the new category does not offer is moved into the first room of the new category (nobody loses their bed).
 */
export function changeLineCategory(hotel: any, line: NightLine, category: string): NightLine {
  const choice = changeNightCategory(hotel, line.choice, category);
  const options = roomOptionsOf(hotel, choice.category);
  const slots = expandRooms(choice.rooms, options);
  return tidyLine(options, { choice, sharing: keepPaxInRooms(slots, line.sharing) }, hasRoomChoice(hotel));
}

/**
 * Like pruneSharing, but a pax whose room no longer exists is not dropped: they move into the first room that is left
 * (e.g. when the number of rooms is reduced, or a room type is removed). Pax who are in no room stay in no room.
 */
export function keepPaxInRooms(slots: RoomSlot[], sharing: PaxSharing): PaxSharing {
  const kept = pruneSharing(slots, sharing);
  if (slots.length === 0) return kept;
  const placed = new Set(Object.values(kept).flat());
  const orphans = Object.values(sharing)
    .flat()
    .filter((id, i, all) => !placed.has(id) && all.indexOf(id) === i);
  if (orphans.length === 0) return kept;
  const first = slots[0].key;
  return { ...kept, [first]: [...(kept[first] ?? []), ...orphans] };
}

/** Moves ONE pax into room `slotKey`, or out of every room of the line when `slotKey` is null. Nobody else is touched. */
export function movePaxToRoom(sharing: PaxSharing, paxId: string, slotKey: string | null): PaxSharing {
  const next = withoutPax(sharing, paxId);
  if (slotKey) next[slotKey] = [...(next[slotKey] ?? []), paxId];
  return Object.fromEntries(Object.entries(next).filter(([, ids]) => ids.length > 0));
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
export const hotelsKey = (hotels: any[]): string =>
  // Lines of the SAME hotel in different room categories (see placePaxInGroup) are still that one hotel.
  hotels
    .map((h) => String(h?.vendorId ?? h?.vendorName ?? ''))
    .filter((k, i, all) => all.indexOf(k) === i)
    .join('|');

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

// ── One night, several room categories ──────────────────────────────────────
//
// A hotel line of a night is booked in ONE room category. Pax of the same night may still sleep in different
// categories (Pax 1 in Super Deluxe, Pax 2 in Deluxe): the night then carries one hotel line PER category, all of the
// same hotel, each with its own rooms and its own pax. That is an ordinary night with several hotel lines, so nothing
// about saving, the itinerary or the vouchers changes. The lines of one hotel are called a "group" here; the pax cards
// show a group as ONE hotel with its categories, and the lines are created and removed for the user:
//   · a pax picks a category nobody uses yet → an empty line of the group is moved to it, else a new line is added;
//   · a line that nobody sleeps in any more is removed (a group always keeps at least one line).

/** The part of a night these helpers read and write. */
export interface NightItemLike {
  choices: NightHotelChoice[];
  sharing: PaxSharing[];
  /** The hotel line(s) of the night when they were picked / split; null or missing = the hotel of the trip. */
  customHotels?: any[] | null;
}

/** What a pax picks inside a hotel group: a NEW room of a type, or a room another pax already opened. */
export type GroupPick =
  | { kind: 'new'; category: string | null; roomTypeName: string }
  | { kind: 'share'; lineIndex: number; slotKey: string };

const hotelLineKey = (h: any): string => String(h?.vendorId ?? h?.vendorName ?? '');

/** Indexes of the hotel lines of a night, grouped by hotel (first line first). A line without a hotel id is its own group. */
export function hotelGroups(hotels: any[]): number[][] {
  const groups: number[][] = [];
  const byKey = new Map<string, number[]>();
  hotels.forEach((h, i) => {
    const key = hotelLineKey(h);
    if (!key) {
      groups.push([i]);
      return;
    }
    const g = byKey.get(key);
    if (g) g.push(i);
    else {
      const fresh = [i];
      byKey.set(key, fresh);
      groups.push(fresh);
    }
  });
  return groups;
}

const lineHasPax = (sharing: PaxSharing | undefined): boolean => Object.values(sharing ?? {}).some((ids) => ids.length > 0);

/**
 * Takes out the lines of a hotel group that nobody sleeps in, as long as another line of the group has somebody (an
 * all-empty group keeps its first line). Returns the item as it was when nothing had to go.
 */
export function pruneEmptyLines<T extends NightItemLike>(item: T, hotels: any[]): T {
  const drop = new Set<number>();
  for (const g of hotelGroups(hotels)) {
    if (g.length < 2) continue;
    const filled = g.filter((i) => lineHasPax(item.sharing[i]));
    if (filled.length === 0) g.slice(1).forEach((i) => drop.add(i));
    else g.filter((i) => !filled.includes(i)).forEach((i) => drop.add(i));
  }
  if (drop.size === 0) return item;
  const keep = (_: unknown, i: number) => !drop.has(i);
  return {
    ...item,
    choices: hotels.map((h, i) => item.choices[i] ?? defaultNightChoice(h)).filter(keep),
    sharing: hotels.map((_, i) => item.sharing[i] ?? {}).filter(keep),
    customHotels: hotels.filter(keep),
  };
}

/**
 * Puts ONE pax in a room of a hotel group, touching nobody else. The pax leaves whatever room they had in the group,
 * then:
 *   · `new`   → takes a new room of that type in `category`. A category that already has a line of the group uses it;
 *               else an empty line of the group is moved to the category (the night is simply booked in it); else the
 *               other pax keep their category and the group gets one more hotel line for this one.
 *   · `share` → joins the room another pax opened (in whichever category it is).
 * Lines nobody sleeps in any more are removed afterwards (pruneEmptyLines).
 */
export function placePaxInGroup<T extends NightItemLike>(item: T, hotels: any[], group: number[], paxId: string, pick: GroupPick): T {
  const hs = [...hotels];
  const choices = hotels.map((h, i) => item.choices[i] ?? defaultNightChoice(h));
  const sharing = hotels.map((_, i) => item.sharing[i] ?? {});

  // 1. the pax leaves their room in every line of the group
  for (const i of group) {
    const l = removePaxFromLine(roomOptionsOf(hs[i], choices[i].category), { choice: choices[i], sharing: sharing[i] }, paxId, canAddRooms(hs[i]));
    choices[i] = l.choice;
    sharing[i] = l.sharing;
  }

  // 2. the pax goes into the line of the pick
  let target = -1;
  let placed: NightLine | null = null;
  if (pick.kind === 'share') {
    target = pick.lineIndex;
    if (!group.includes(target)) return item;
    placed = placePaxInRoom(roomOptionsOf(hs[target], choices[target].category), { choice: choices[target], sharing: sharing[target] }, paxId, pick.slotKey, true);
  } else {
    const category = pick.category;
    target = group.find((i) => (choices[i].category ?? null) === (category ?? null)) ?? -1;
    if (target < 0) {
      const empty = group.find((i) => !lineHasPax(sharing[i]));
      if (empty !== undefined) {
        // Nobody else sleeps in this line, so the whole line simply moves to the category.
        target = empty;
        if (category) {
          const moved = changeLineCategory(hs[target], { choice: choices[target], sharing: sharing[target] }, category);
          choices[target] = moved.choice;
          sharing[target] = moved.sharing;
        }
      } else {
        // The others stay where they are: this pax gets a hotel line of their own in the new category, next to the group.
        const at = Math.max(...group) + 1;
        hs.splice(at, 0, { ...hs[group[0]], ...(category ? { selectedInventoryName: category } : {}) });
        choices.splice(at, 0, { category, rooms: [] });
        sharing.splice(at, 0, {});
        target = at;
      }
    }
    placed = placePaxInNewRoom(roomOptionsOf(hs[target], choices[target].category), { choice: choices[target], sharing: sharing[target] }, paxId, pick.roomTypeName);
  }
  choices[target] = placed.choice;
  sharing[target] = placed.sharing;

  const structureChanged = hs.length !== hotels.length;
  const next = { ...item, choices, sharing, ...(structureChanged ? { customHotels: hs } : {}) } as T;
  return pruneEmptyLines(next, hs);
}
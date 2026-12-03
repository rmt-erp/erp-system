'use client';

import React, { useId, useState } from 'react';
import { BedDouble, Building2, ChevronDown, Moon, Pencil, X } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import { toast } from '@/hooks/use-toast';
import {
  KIND_LABEL,
  addDaysIso,
  defaultNightChoice,
  formatIsoDate,
  hotelCategories,
  hotelRoomsText,
  isIsoDate,
  listExistingAdditions,
  roomOptionsOf,
  type AdditionalKind,
  type NightHotelChoice,
  type PaxSharing,
  type RoomSlot,
} from '@/lib/booking-additional';
import {
  canAddRooms,
  changeLineCategory,
  hotelGroups,
  isPlaceable,
  joinableRooms,
  lineSlots,
  paxLeftOut,
  paxPlacement,
  placePaxByDefault,
  placePaxInGroup,
  placePaxInNewRoom,
  placePaxInRoom,
  pruneEmptyLines,
  removePaxFromLine,
  type GroupPick,
  type NightLine,
} from '@/lib/booking-night-pax';
import { dayHotels } from '@/lib/booking-nights';

// ─────────────────────────────────────────────────────────────────────────────
// Pre night / post night, seen from the PAX.
//
//   PaxNightStays  → the bottom of ONE pax card: every night that is being added, with a tick for "this pax stays".
//                    Opening a night shows the hotel's room inventory:
//                      · Share a room      — rooms another pax already opened and that still have a free bed
//                                            ("Share with Pax 1"). A room that is full is not offered; it comes back
//                                            when somebody leaves it.
//                      · Book a new room   — every room type of the hotel (a hotel without room rates only has the
//                                            rooms of the trip stay, which are fixed).
//   NightOverview  → one compact card per night in the Additions list: the rooms and who sleeps in each.
//
// Both only read and write the same `choices` / `sharing` of the night the old room picker used (see
// lib/booking-night-pax.ts), so the save is unchanged.
//
// Nobody is ever ticked automatically: a new night starts with no pax in it, and every pax is ticked by the user.
// The pre / post nights that are ALREADY in the booking are listed in the same way, with the pax who stay in them
// ticked as they were saved; ticking / unticking a pax there (and choosing the room among the rooms already booked for
// that night) is saved as an update of that night — the hotel, the booked rooms and the price do not change.
// ─────────────────────────────────────────────────────────────────────────────

/** The part of an addition these components need. The modal's own PendingAddition fits it. */
export interface NightAddition {
  uid: string;
  kind: AdditionalKind;
  /** yyyy-MM-dd of the first night. */
  date: string;
  nights: number;
  /** One per hotel line of the night. */
  choices: NightHotelChoice[];
  sharing: PaxSharing[];
  /** The hotel line(s) of the night once they were picked or split by room category (see placePaxInGroup). */
  customHotels?: any[] | null;
}

export const paxLabel = (p: BookingPaxDetail) => (p.paxName?.trim() ? `${p.paxName.trim()} (Pax ${p.label})` : `Pax ${p.label}`);

/** "12 Apr 2027" or "12 Apr 2027 → 14 Apr 2027 · 3 nights". */
export function nightWhen(n: { date: string; nights: number }): string {
  if (!isIsoDate(n.date)) return 'Date not recorded';
  if (n.nights <= 1) return `${formatIsoDate(n.date)} · 1 night`;
  return `${formatIsoDate(n.date)} → ${formatIsoDate(addDaysIso(n.date, n.nights - 1))} · ${n.nights} nights`;
}

export const hotelNameOf = (h: any) => String(h?.vendorName ?? '').trim() || 'Hotel';

/** One hotel line of a night, with everything the screens below need to know about it. */
export interface LineView {
  index: number;
  hotel: any;
  line: NightLine;
  options: ReturnType<typeof roomOptionsOf>;
  slots: RoomSlot[];
  canAdd: boolean;
  placeable: boolean;
}

export function linesOf<T extends NightAddition>(item: T, hotels: any[]): LineView[] {
  return hotels.map((hotel, index) => {
    const choice = item.choices[index] ?? defaultNightChoice(hotel);
    const line: NightLine = { choice, sharing: item.sharing[index] ?? {} };
    const options = roomOptionsOf(hotel, choice.category);
    return {
      index,
      hotel,
      line,
      options,
      slots: lineSlots(options, choice),
      canAdd: canAddRooms(hotel),
      placeable: isPlaceable(hotel, line),
    };
  });
}

/** Writes the given lines (undefined = leave as it is) back to the addition. */
export function withLines<T extends NightAddition>(item: T, hotels: any[], next: (NightLine | undefined)[]): T {
  return {
    ...item,
    choices: hotels.map((h, j) => next[j]?.choice ?? item.choices[j] ?? defaultNightChoice(h)),
    sharing: hotels.map((_, j) => next[j]?.sharing ?? item.sharing[j] ?? {}),
  };
}

const sortNights = <T extends NightAddition>(list: T[]): T[] =>
  [...list].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'pre_night' ? -1 : 1;
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });

const selectClass =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400';

// ── One pax, one hotel line: the room inventory ─────────────────────────────

function RoomChoice({
  name,
  checked,
  disabled,
  title,
  detail,
  onSelect,
}: {
  name: string;
  checked: boolean;
  disabled: boolean;
  title: string;
  detail: string;
  onSelect: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
        checked ? 'border-blue-600 bg-blue-50/60' : 'border-slate-200 bg-white hover:bg-slate-50'
      } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
    >
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="mt-0.5 h-3.5 w-3.5" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-slate-800">{title}</span>
        <span className="block text-[11px] text-slate-500">{detail}</span>
      </span>
    </label>
  );
}

export function PaxRoomInventory({
  uid,
  view,
  showHotelName,
  pax,
  allPax,
  disabled,
  onChange,
}: {
  uid: string;
  view: LineView;
  showHotelName: boolean;
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  disabled: boolean;
  onChange: (next: NightLine) => void;
}) {
  const { hotel, line, options, slots, canAdd, index } = view;
  const categories = hotelCategories(hotel);
  const placement = paxPlacement(slots, line.sharing, pax.id);
  const labelOf = (id: string) => {
    const p = allPax.find((x) => x.id === id);
    return p ? paxLabel(p) : id;
  };
  const radioName = `${uid}-${pax.id}-${index}`;
  // Changing the category moves the whole night, so it is only offered while nobody else sleeps in its rooms.
  const othersInRooms = slots.some((sl) => (line.sharing[sl.key] ?? []).some((id) => id !== pax.id));

  // Rooms the pax can be in: the ones with a free bed, plus the one they are already in (so it shows as selected).
  const joinable = joinableRooms(slots, line.sharing, pax.id, canAdd);
  const current = placement && (!canAdd || !placement.owner) ? [placement.slot] : [];
  const rooms = [...joinable, ...current].sort((a, b) => a.roomNo - b.roomNo);

  const roomText = (slot: RoomSlot) => {
    const others = (line.sharing[slot.key] ?? []).filter((id) => id !== pax.id);
    const taken = (line.sharing[slot.key] ?? []).length;
    const beds = `${taken} of ${slot.capacity} bed${slot.capacity === 1 ? '' : 's'} taken`;
    return {
      title: others.length > 0 ? `Share with ${others.map(labelOf).join(', ')}` : `Room ${slot.roomNo} · ${slot.roomTypeName}`,
      detail: others.length > 0 ? `Room ${slot.roomNo} · ${slot.roomTypeName} · ${beds}` : `${slot.roomTypeName} · empty · ${slot.capacity} bed${slot.capacity === 1 ? '' : 's'}`,
    };
  };

  const changeCategory = (category: string) => {
    const next = changeLineCategory(hotel, line, category);
    const left = paxLeftOut(line.sharing, next.sharing);
    if (left.length > 0) {
      toast({
        title: 'Some pax lost their room',
        description: `${left.map(labelOf).join(', ')} — the ${category} category does not offer their room type. Choose a room for them again.`,
      });
    }
    onChange(next);
  };

  return (
    <div className="space-y-2.5">
      {showHotelName && <p className="text-xs font-semibold text-slate-800">{hotelNameOf(hotel)}</p>}

      {categories.length > 1 && (
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-slate-600">Room category at {hotelNameOf(hotel)} — the same for every pax on this night</span>
          <select
            value={line.choice.category ?? ''}
            disabled={disabled || othersInRooms}
            title={othersInRooms ? 'Other pax already sleep on this night in this category — a night is booked in one category, so it cannot be changed from here' : undefined}
            onChange={(e) => changeCategory(e.target.value)}
            className={selectClass}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      )}

      {rooms.length > 0 && (
        <div className="space-y-1.5" role="radiogroup" aria-label={canAdd ? 'Share a room' : 'Rooms'}>
          <p className="text-[11px] font-semibold text-slate-500">{canAdd ? 'Share a room' : 'Rooms of this stay'}</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {rooms.map((slot) => {
              const t = roomText(slot);
              return (
                <RoomChoice
                  key={slot.key}
                  name={radioName}
                  checked={placement?.slot.key === slot.key && (!canAdd ? true : !placement.owner)}
                  disabled={disabled}
                  title={t.title}
                  detail={t.detail}
                  onSelect={() => onChange(placePaxInRoom(options, line, pax.id, slot.key, canAdd))}
                />
              );
            })}
          </div>
        </div>
      )}

      {canAdd && (
        <div className="space-y-1.5" role="radiogroup" aria-label="Book a new room">
          <p className="text-[11px] font-semibold text-slate-500">Book a new room</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {options.map((o) => (
              <RoomChoice
                key={o.roomTypeName}
                name={radioName}
                checked={!!placement?.owner && placement.slot.roomTypeName === o.roomTypeName}
                disabled={disabled}
                title={o.roomTypeName}
                detail={`Sleeps ${o.capacity}`}
                onSelect={() => onChange(placePaxInNewRoom(options, line, pax.id, o.roomTypeName))}
              />
            ))}
          </div>
        </div>
      )}

      {!canAdd && rooms.length === 0 && <p className="text-[11px] text-amber-700">Every room of this stay is full.</p>}
      {!canAdd && (
        <p className="text-[11px] text-slate-400">
          This hotel has no room rates to choose from, so the night keeps the rooms of the trip stay ({hotelRoomsText(hotel) || 'as booked'}).
        </p>
      )}
    </div>
  );
}

// ── Accordion used at every level: night → hotel → room inventory ──────────

function Disclosure({
  title,
  hint,
  badge,
  icon,
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {icon && <span className="shrink-0 text-slate-400">{icon}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-slate-800">{title}</span>
          {hint && <span className="block truncate text-[11px] text-slate-500">{hint}</span>}
        </span>
        {badge}
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className="space-y-2 border-t border-slate-100 px-2.5 py-2.5">
          {children}
        </div>
      )}
    </div>
  );
}

const Pill = ({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'blue' | 'amber' }) => (
  <span
    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
      tone === 'blue' ? 'bg-blue-50 text-blue-700' : tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
    }`}
  >
    {children}
  </span>
);

const beds = (n: number) => `${n} bed${n === 1 ? '' : 's'}`;

// ── One pax, one hotel of a night: hotel → room inventory → room types / share a room ──

/**
 * ONE hotel of ONE night, for ONE pax. Opening the night shows:
 *   · the hotel's room inventories (room categories), each a dropdown — when the hotel has none, its room types are
 *     shown directly, with no inventory level;
 *   · inside an inventory: EVERY room type of it ("Sleeps 3"), and straight after them "Share room with Pax A" /
 *     "Share room with Pax B" for every room another pax already opened in THAT inventory (a full room is shown, disabled).
 * Picking a room type opens a NEW room for this pax; picking "Share room with …" puts the pax in that room, so a pax
 * can share a twin opened by Pax A and another pax a triple opened by Pax B, on the same night.
 *
 * Every pax chooses their OWN category: Pax 1 can sleep in Super Deluxe while Pax 2 sleeps in Deluxe on the same night.
 * The night then carries one hotel line per category in use (`views` = the lines of this hotel; see placePaxInGroup in
 * lib/booking-night-pax.ts, which adds and removes those lines). A pax's pick only ever changes THAT pax.
 * It writes the same `choice` / `sharing` the night always had, so the save is unchanged.
 */
function PaxHotelTree({
  uid,
  views,
  pax,
  allPax,
  disabled,
  saved = false,
  onChange,
  onPick,
}: {
  uid: string;
  /** The hotel line(s) of this hotel on the night — more than one when pax sleep in different room categories. */
  views: LineView[];
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  disabled: boolean;
  /** A night that is already in the booking: its rooms are the ones booked, so they can only be chosen from. */
  saved?: boolean;
  /** A hotel with fixed rooms: the pax moves between the rooms of its (single) line. */
  onChange: (next: NightLine) => void;
  /** A hotel with room types: the pax picks a room (see placePaxInGroup). */
  onPick: (pick: GroupPick) => void;
}) {
  const view = views[0];
  const { hotel, canAdd, index, slots, line } = view;
  const categories = hotelCategories(hotel);
  // The line this pax sleeps in, if any (a pax is in one room only).
  const mineView = views.find((v) => paxPlacement(v.slots, v.line.sharing, pax.id)) ?? null;
  const placement = mineView ? paxPlacement(mineView.slots, mineView.line.sharing, pax.id) : null;
  const radioName = `${uid}-${pax.id}-${index}`;
  const labelOf = (id: string) => {
    const p = allPax.find((x) => x.id === id);
    return p ? paxLabel(p) : id;
  };

  const placedText = placement
    ? `${categories.length > 1 && mineView?.line.choice.category ? `${mineView.line.choice.category} · ` : ''}${placement.slot.roomTypeName} · Room ${placement.slot.roomNo}${placement.mates.length ? ` · with ${placement.mates.map(labelOf).join(', ')}` : ' · alone'}`
    : 'No room chosen yet';

  // ── A hotel with fixed rooms (no room rates): the rooms of the trip stay, with the free beds in them
  if (!canAdd) {
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Building2 className="h-3.5 w-3.5 text-slate-400" />
          {hotelNameOf(hotel)}
          <span className="font-normal text-slate-500">· {placedText}</span>
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2" role="radiogroup" aria-label={`Rooms at ${hotelNameOf(hotel)}`}>
          {slots.map((slot) => {
            const ids = line.sharing[slot.key] ?? [];
            const mine = ids.includes(pax.id);
            const full = !mine && ids.length >= slot.capacity;
            const others = ids.filter((id) => id !== pax.id);
            return (
              <RoomChoice
                key={slot.key}
                name={radioName}
                checked={mine}
                disabled={disabled || full}
                title={others.length > 0 ? `Share room with ${others.map(labelOf).join(', ')}` : `Room ${slot.roomNo} · ${slot.roomTypeName}`}
                detail={`Room ${slot.roomNo} · ${slot.roomTypeName} · Sleeps ${slot.capacity} · ${ids.length} of ${slot.capacity} taken${full ? ' · Full' : ''}`}
                onSelect={() => onChange(placePaxInRoom(view.options, line, pax.id, slot.key, false))}
              />
            );
          })}
        </div>
        <p className="text-[11px] text-slate-400">
          {saved
            ? `These are the rooms booked for this night (${hotelRoomsText(hotel) || 'as booked'}). Choose which room ${paxLabel(pax)} sleeps in.`
            : `This hotel has no room rates to choose from, so the night keeps the rooms of the trip stay (${hotelRoomsText(hotel) || 'as booked'}).`}
        </p>
      </div>
    );
  }

  /** The line of the night that is booked in `category` (none while nobody uses it). */
  const lineOfCategory = (category: string | null): LineView | undefined =>
    categories.length === 0 ? views[0] : views.find((v) => (v.line.choice.category ?? null) === (category ?? null));

  /** Room types, then "Share room with …" — the list inside one inventory (or the whole hotel when it has no inventory). */
  const renderChoices = (category: string | null) => {
    const catView = lineOfCategory(category);
    const options = roomOptionsOf(hotel, category);
    const isMine = !!mineView && mineView === catView;
    const shareRooms = catView
      ? catView.slots.filter((s) => (catView.line.sharing[s.key] ?? []).some((id) => id !== pax.id)).sort((a, b) => a.roomNo - b.roomNo)
      : [];
    return (
      <div className="space-y-2" role="radiogroup" aria-label={`Room types of ${category ?? hotelNameOf(hotel)}`}>
        <p className="text-[11px] font-semibold text-slate-500">Room types — opens a new room</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {options.length === 0 && <p className="text-[11px] text-slate-400">This inventory has no room types.</p>}
          {options.map((o) => (
            <RoomChoice
              key={o.roomTypeName}
              name={radioName}
              checked={isMine && !!placement?.owner && placement.slot.roomTypeName === o.roomTypeName}
              disabled={disabled}
              title={o.roomTypeName}
              detail={`Sleeps ${o.capacity} · ${beds(o.capacity)}`}
              onSelect={() => onPick({ kind: 'new', category, roomTypeName: o.roomTypeName })}
            />
          ))}
        </div>

        <p className="text-[11px] font-semibold text-slate-500">Share a room another pax already opened</p>
        {shareRooms.length === 0 || !catView ? (
          <p className="text-[11px] text-slate-400">No room has been opened by another pax in {category ?? 'this hotel'} yet. Once a pax picks a room type, you can share it here.</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {shareRooms.map((slot) => {
              const ids = catView.line.sharing[slot.key] ?? [];
              const others = ids.filter((id) => id !== pax.id);
              const mine = ids.includes(pax.id);
              const isFull = !mine && ids.length >= slot.capacity;
              return (
                <RoomChoice
                  key={slot.key}
                  name={radioName}
                  checked={mine && !placement?.owner}
                  disabled={disabled || isFull}
                  title={`Share room with ${others.map(labelOf).join(', ')}`}
                  detail={`${slot.roomTypeName} · Room ${slot.roomNo} · ${ids.length} of ${slot.capacity} ${slot.capacity === 1 ? 'bed' : 'beds'} taken${isFull ? ' · Full' : ''}`}
                  onSelect={() => onPick({ kind: 'share', lineIndex: catView.index, slotKey: slot.key })}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ── The hotel has NO room inventories: its room types are shown directly
  if (categories.length === 0) {
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Building2 className="h-3.5 w-3.5 text-slate-400" />
          {hotelNameOf(hotel)}
          <span className="font-normal text-slate-500">· {placedText}</span>
        </p>
        {renderChoices(null)}
      </div>
    );
  }

  // ── The hotel has room inventories: one dropdown each, with its room types and the rooms to share inside
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <Building2 className="h-3.5 w-3.5 text-slate-400" />
        {hotelNameOf(hotel)}
        <span className="font-normal text-slate-500">· {placedText}</span>
      </p>
      {categories.map((category) => {
        const catView = lineOfCategory(category);
        const options = roomOptionsOf(hotel, category);
        const mineHere = !!mineView && mineView === catView;
        const stayingHere = catView ? new Set(Object.values(catView.line.sharing).flat()).size : 0;
        return (
          <Disclosure
            key={category}
            title={category}
            hint={`${options.length} room type${options.length === 1 ? '' : 's'}${stayingHere > 0 ? ` · ${stayingHere} pax staying in this category` : ''}`}
            icon={<BedDouble className="h-3.5 w-3.5" />}
            badge={mineHere ? <Pill tone="blue">Selected</Pill> : undefined}
            defaultOpen={categories.length === 1 || mineHere}
          >
            {renderChoices(category)}
          </Disclosure>
        );
      })}
    </div>
  );
}

// ── Nights that are ALREADY in the booking ──────────────────────────────────

export interface ExistingNightHotel {
  name: string;
  category: string | null;
  /** "2 × Twin" — the rooms the hotel line carries. */
  roomsText: string;
  /** Room by room, as saved: who sleeps in it. */
  rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[];
}

/** A pre / post night that is already in the booking, in the shape the pax cards edit (see `ExistingNightView`). */
export interface EditableNight extends NightAddition {
  /** Day number of the night in the booking right now. */
  dayNumber: number;
}

export interface ExistingNightView {
  dayNumber: number;
  kind: Extract<AdditionalKind, 'pre_night' | 'post_night'>;
  /** yyyy-MM-dd, or null when it cannot be known. */
  date: string | null;
  hotels: ExistingNightHotel[];
  /** The hotel line(s) of the night exactly as saved (with their booked rooms) — what "Edit" starts from. */
  lines: any[];
  /**
   * The hotel line(s) of the night, set up for editing: the rooms that were booked for the night are FIXED (no rate
   * card, so no new rooms can be opened) and a pax can only be moved between them.
   */
  editHotels: any[];
  /** The night as it is saved: who sleeps in which room. */
  baseline: EditableNight;
}

/** The rooms booked on a saved night cannot change here, so the line is shown without its rate card. */
const fixedRoomsHotel = (h: any): any => ({ ...h, hotelInventory: [], rooms: [] });

/** `_nightRooms` of a saved hotel line → the room key → pax ids map the pax cards work with. */
function savedSharing(hotel: any, choice: NightHotelChoice, paxIds: Set<string>): PaxSharing {
  const slots = lineSlots(roomOptionsOf(hotel, choice.category), choice);
  const sharing: PaxSharing = {};
  const placed = new Set<string>();
  for (const r of Array.isArray(hotel?._nightRooms) ? hotel._nightRooms : []) {
    const roomNo = Number(r?.roomNo);
    const name = String(r?.roomTypeName ?? '');
    const slot = slots.find((x) => x.roomNo === roomNo && x.roomTypeName === name) ?? slots.find((x) => x.roomNo === roomNo);
    if (!slot) continue;
    const ids = (Array.isArray(r?.paxIds) ? r.paxIds : []).filter((id: unknown): id is string => typeof id === 'string' && paxIds.has(id) && !placed.has(id));
    ids.forEach((id: string) => placed.add(id));
    if (ids.length > 0) sharing[slot.key] = ids;
  }
  return sharing;
}

/** Every pre night / post night already in the itinerary, with its hotel(s) and rooms, in day order. */
export function existingNightViews(days: any[] | null | undefined, pax: BookingPaxDetail[], departureDate?: string | null): ExistingNightView[] {
  const found = listExistingAdditions(days, pax, { departureDate });
  const byNo = new Map<number, any>((days ?? []).map((d) => [Number(d?.dayNumber), d] as [number, any]));
  const paxIds = new Set(pax.map((p) => p.id));
  return (['pre_night', 'post_night'] as const).flatMap((kind) =>
    found[kind].map((e): ExistingNightView => {
      const lines = dayHotels(byNo.get(e.dayNumber));
      const editHotels = lines.map(fixedRoomsHotel);
      const choices = editHotels.map((h) => defaultNightChoice(h));
      return {
        dayNumber: e.dayNumber,
        kind,
        date: e.date,
        hotels: lines.map((h: any) => ({
          name: hotelNameOf(h),
          category: h?.selectedInventoryName ? String(h.selectedInventoryName) : null,
          roomsText: hotelRoomsText(h),
          rooms: (Array.isArray(h?._nightRooms) ? h._nightRooms : []).map((r: any) => ({
            roomNo: Number(r?.roomNo),
            roomTypeName: String(r?.roomTypeName ?? ''),
            paxIds: Array.isArray(r?.paxIds) ? r.paxIds.filter((id: unknown) => typeof id === 'string') : [],
          })),
        })),
        lines,
        editHotels,
        baseline: {
          uid: `existing-${e.dayNumber}`,
          kind,
          date: e.date ?? '',
          nights: 1,
          dayNumber: e.dayNumber,
          choices,
          sharing: editHotels.map((h, i) => savedSharing(h, choices[i], paxIds)),
        },
      };
    }),
  );
}

/** The night as it is now: edited if the user touched it, else as saved. */
export const currentNight = (n: ExistingNightView, edits?: Record<number, EditableNight>): EditableNight => edits?.[n.dayNumber] ?? n.baseline;

const sharingKey = (list: PaxSharing[]): string =>
  JSON.stringify(
    list.map((s) =>
      Object.keys(s)
        .filter((k) => (s[k] ?? []).length > 0)
        .sort()
        .map((k) => [k, [...s[k]].sort()]),
    ),
  );

/** True when who sleeps where on this saved night differs from what is saved. */
export const nightIsChanged = (n: ExistingNightView, edits?: Record<number, EditableNight>): boolean => {
  const e = edits?.[n.dayNumber];
  return !!e && sharingKey(e.sharing) !== sharingKey(n.baseline.sharing);
};

/** One entry of the save request's `nightUpdates`: every room of the night, with the pax in it (a room may be empty). */
export interface NightUpdatePayload {
  dayNumber: number;
  hotels: { hotelIndex: number; rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[] }[];
}

/** The saved nights the user changed, in the shape the server takes. */
export function nightUpdatePayload(nights: ExistingNightView[], edits: Record<number, EditableNight>): NightUpdatePayload[] {
  return nights
    .filter((n) => nightIsChanged(n, edits))
    .map((n) => ({
      dayNumber: n.dayNumber,
      hotels: linesOf(currentNight(n, edits), n.editHotels)
        .filter((v) => v.placeable)
        .map((v) => ({
          hotelIndex: v.index,
          rooms: v.slots.map((s) => ({ roomNo: s.roomNo, roomTypeName: s.roomTypeName, paxIds: v.line.sharing[s.key] ?? [] })),
        })),
    }));
}

const existingTitle = (n: ExistingNightView) => `${KIND_LABEL[n.kind]} · ${formatIsoDate(n.date) || 'Date not recorded'}`;

/** One saved night in the Additions list: its rooms and who sleeps in each, as they will be saved. */
function ExistingNightRow({ night, edits, allPax }: { night: ExistingNightView; edits?: Record<number, EditableNight>; allPax: BookingPaxDetail[] }) {
  const item = currentNight(night, edits);
  const changed = nightIsChanged(night, edits);
  const views = linesOf(item, night.editHotels);
  const nameOf = (id: string) => {
    const p = allPax.find((x) => x.id === id);
    return p ? paxLabel(p) : 'Pax';
  };
  const hotelNames = Array.from(new Set(night.hotels.map((h) => h.name))).join(', ');
  const staying = new Set(views.flatMap((v) => Object.values(v.line.sharing).flat())).size;
  const hint = `${hotelNames || 'No hotel'} · ${staying} pax staying`;

  return (
    <Disclosure
      title={existingTitle(night)}
      hint={hint}
      icon={<Moon className="h-3.5 w-3.5" />}
      badge={changed ? <Pill tone="amber">Changed</Pill> : <Pill>In booking</Pill>}
    >
      {views.length === 0 && <p className="text-[11px] text-slate-500">This night has no hotel line.</p>}
      {views.map((v) => {
        const used = v.slots.filter((s) => (v.line.sharing[s.key] ?? []).length > 0);
        return (
          <Disclosure
            key={v.index}
            title={hotelNameOf(v.hotel)}
            hint={[v.hotel?.selectedInventoryName, hotelRoomsText(v.hotel)].filter(Boolean).join(' · ') || undefined}
            icon={<Building2 className="h-3.5 w-3.5" />}
          >
            {v.slots.length === 0 ? (
              <p className="text-[11px] text-slate-500">No rooms were saved on this night, so no pax can be assigned to it.</p>
            ) : used.length > 0 ? (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[11px]">
                {used.map((s) => (
                  <li key={s.key} className="flex items-start gap-2 px-2.5 py-1.5">
                    <span className="shrink-0 font-medium text-slate-800">
                      Room {s.roomNo} · {s.roomTypeName}
                    </span>
                    <span className="min-w-0 flex-1 text-slate-600">{(v.line.sharing[s.key] ?? []).map(nameOf).join(', ')}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-500">Nobody is placed in the rooms of this night.</p>
            )}
          </Disclosure>
        );
      })}
      <p className="text-[11px] text-slate-400">
        {changed
          ? 'Changed, not saved yet — Save applies it as a new version. The hotel, the rooms and the price stay as they were.'
          : 'Saved earlier. Tick or untick this night in a pax card above to change who stays; the hotel, the rooms and the price stay as they are.'}
      </p>
    </Disclosure>
  );
}

/** "Already in this booking" — the earlier pre / post nights, with any change made to who stays (used in the Additions section). */
export function ExistingNightsList({
  nights,
  pax,
  edits,
}: {
  nights: ExistingNightView[];
  pax: BookingPaxDetail[];
  edits?: Record<number, EditableNight>;
}) {
  if (nights.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking ({nights.length})</p>
      {nights.map((n) => (
        <ExistingNightRow key={`${n.kind}-${n.dayNumber}`} night={n} edits={edits} allPax={pax} />
      ))}
    </div>
  );
}

// ── One pax, one night ──────────────────────────────────────────────────────

/** True when the pax is placed in a room of any hotel line of the night. */
const paxStaysOn = (item: NightAddition, hotels: any[], paxId: string): boolean =>
  linesOf(item, hotels).some((v) => v.placeable && paxPlacement(v.slots, v.line.sharing, paxId));

/**
 * Ticks (`on`) or unticks the pax for the night. Ticking puts the pax in a starting room of every hotel line they are
 * not in yet (a new double, or the first free bed); unticking takes them out of their room. Only THIS pax is touched.
 */
export function setPaxStays<T extends NightAddition>(item: T, hotels: any[], paxId: string, on: boolean): T {
  const views = linesOf(item, hotels);
  const next: (NightLine | undefined)[] = hotels.map(() => undefined);
  // The lines of one hotel (one per room category in use) count as ONE hotel: a pax sleeps in one room of it only.
  for (const group of hotelGroups(hotels)) {
    const groupViews = group.map((i) => views[i]).filter((v) => v.placeable);
    if (groupViews.length === 0) continue;
    const inRoom = groupViews.filter((v) => paxPlacement(v.slots, v.line.sharing, paxId));
    if (on) {
      if (inRoom.length === 0) next[groupViews[0].index] = placePaxByDefault(groupViews[0].options, groupViews[0].line, paxId, groupViews[0].canAdd);
    } else {
      for (const v of inRoom) next[v.index] = removePaxFromLine(v.options, v.line, paxId, v.canAdd);
    }
  }
  // A room category nobody sleeps in any more is dropped from the night.
  return pruneEmptyLines(withLines(item, hotels, next), hotels);
}

/** "Edit rooms" of a saved night: opens the hotel / room inventory / room types editor of that night. */
function EditRoomsButton({ open, disabled, onClick }: { open: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={open}
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Pencil className="h-3 w-3" />
      {open ? 'Close' : 'Edit rooms'}
    </button>
  );
}

function NightStayRow<T extends NightAddition>({
  item,
  hotels,
  pax,
  allPax,
  disabled,
  loadingRooms,
  saved = false,
  changed = false,
  editSlot,
  onChange,
}: {
  item: T;
  hotels: any[];
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  disabled: boolean;
  loadingRooms: boolean;
  /** A night that is already in the booking (not one being added now). */
  saved?: boolean;
  /** A saved night whose pax were changed and not saved yet. */
  changed?: boolean;
  /**
   * A saved night only: the editor of its hotel, room inventory and room types. Given, the row gets an "Edit rooms" button
   * that opens it right here; `close` shuts it again. Without it, nothing changes.
   */
  editSlot?: (close: () => void) => React.ReactNode;
  onChange: (next: T) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editingRooms, setEditingRooms] = useState(false);
  const panelId = useId();
  const views = linesOf(item, hotels);
  const placeableViews = views.filter((v) => v.placeable);
  const stays = placeableViews.some((v) => paxPlacement(v.slots, v.line.sharing, pax.id));
  const hotelNames = Array.from(new Set(hotels.map(hotelNameOf))).join(', ');
  const title = `${KIND_LABEL[item.kind]} · ${nightWhen(item)}`;
  const badge = saved ? changed ? <Pill tone="amber">Changed</Pill> : <Pill>In booking</Pill> : undefined;

  const commit = (i: number, next: NightLine) => onChange(withLines(item, hotels, hotels.map((_, j) => (j === i ? next : undefined))));

  const toggle = (on: boolean) => {
    const next = setPaxStays(item, hotels, pax.id, on);
    if (on) {
      if (!paxStaysOn(next, hotels, pax.id)) {
        toast({
          title: 'No room is free',
          description: `${paxLabel(pax)} could not be placed in a room on this night. Free a bed in one of its rooms first.`,
        });
        return;
      }
      setExpanded(true);
    }
    onChange(next);
  };

  // "Room 2 · Triple · with Pax 1"
  const summary = placeableViews
    .map((v) => {
      const p = paxPlacement(v.slots, v.line.sharing, pax.id);
      if (!p) return null;
      const mates = p.mates
        .map((id) => allPax.find((x) => x.id === id))
        .filter(Boolean)
        .map((x) => paxLabel(x as BookingPaxDetail));
      const category = hotelCategories(v.hotel).length > 1 && v.line.choice.category ? `${v.line.choice.category} · ` : '';
      return `${placeableViews.length > 1 ? `${hotelNameOf(v.hotel)}: ` : ''}${category}Room ${p.slot.roomNo} · ${p.slot.roomTypeName}${mates.length ? ` · with ${mates.join(', ')}` : ' · alone'}`;
    })
    .filter(Boolean)
    .join(' / ');

  if (placeableViews.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs font-semibold text-slate-800">{title}</p>
          {badge}
          {saved && editSlot && (
            <EditRoomsButton open={editingRooms} disabled={disabled} onClick={() => setEditingRooms((v) => !v)} />
          )}
        </div>
        <p className="text-[11px] text-slate-500">
          {loadingRooms
            ? 'Loading the room types of this hotel…'
            : saved
              ? `${hotelNames || 'This night'} has no rooms saved on it, so pax cannot be assigned to this night here.`
              : `${hotelNames} has no room types or rooms set up, so this night keeps the rooms of the trip stay for everyone.`}
        </p>
        {saved && editSlot && editingRooms && <div className="mt-2">{editSlot(() => setEditingRooms(false))}</div>}
      </div>
    );
  }

  return (
    <div className={`rounded-lg border ${stays ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-50/60'}`}>
      <div className="flex items-start gap-2 px-2.5 py-2">
        <input
          type="checkbox"
          checked={stays}
          disabled={disabled}
          aria-label={`Pax ${pax.label} stays for ${title}`}
          onChange={(e) => toggle(e.target.checked)}
          className="mt-1 h-3.5 w-3.5 rounded border-slate-300"
        />
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 items-start gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-slate-800">{title}</span>
            <span className="block truncate text-[11px] text-slate-500">
              {hotelNames}
              {stays ? ` · ${summary}` : ' · Not staying'}
            </span>
          </span>
          {badge}
          <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
        {saved && editSlot && <EditRoomsButton open={editingRooms} disabled={disabled} onClick={() => setEditingRooms((v) => !v)} />}
      </div>

      {saved && editSlot && editingRooms && <div className="border-t border-slate-100 px-3 py-2.5">{editSlot(() => setEditingRooms(false))}</div>}

      {expanded && (
        <div id={panelId} className="space-y-3 border-t border-slate-100 px-3 py-2.5">
          {!stays && <p className="text-[11px] text-slate-500">Not staying this night. Choose a room below to add {paxLabel(pax)} to it.</p>}
          {hotelGroups(hotels).map((group) => {
            // One tree per HOTEL: its lines (one per room category in use) are shown together.
            const groupViews = group.map((i) => views[i]).filter((v) => v.placeable);
            if (groupViews.length === 0) return null;
            return (
              <PaxHotelTree
                key={groupViews[0].index}
                uid={item.uid}
                views={groupViews}
                pax={pax}
                allPax={allPax}
                disabled={disabled}
                saved={saved}
                onChange={(next) => commit(groupViews[0].index, next)}
                onPick={(pick) => onChange(placePaxInGroup(item, hotels, group, pax.id, pick))}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The bottom of one pax card: every pre night / post night — the ones already in the booking and the ones being
 * added — each with a tick for whether this pax stays, and, when opened, the room to sleep in. Nothing is ticked for
 * the user: a new night starts empty, and a saved night shows exactly who was saved in it.
 */
export function PaxNightStays<T extends NightAddition>({
  pax,
  allPax,
  nights,
  existing = [],
  existingEdits,
  onExistingChange,
  renderSavedEdit,
  hotelsFor,
  disabled,
  loadingRooms,
  onChange,
  customSlot,
  onlyKind,
}: {
  pax: BookingPaxDetail;
  /** Every pax, with their edited names — used to say who shares a room. */
  allPax: BookingPaxDetail[];
  /** The nights being added now. */
  nights: T[];
  /** The pre / post nights already in the booking — listed next to the new ones and editable. */
  existing?: ExistingNightView[];
  /** What was changed on the saved nights so far (day number → the night as edited). */
  existingEdits?: Record<number, EditableNight>;
  /** A pax was ticked / unticked / moved on a saved night. */
  onExistingChange?: (next: EditableNight) => void;
  /**
   * Opt-in. The editor of a saved night's hotel, room inventory and room types (see SavedNIghtsEditor.tsx). Given, every
   * saved night in the pax card has an "Edit rooms" button that opens it; applying it replaces the saved night by the
   * edited one, like Edit on the Pre night / Post night step. Without it, saved nights only offer who sleeps in which
   * booked room, as before.
   */
  renderSavedEdit?: (night: ExistingNightView, close: () => void) => React.ReactNode;
  hotelsFor: (item: T) => any[];
  disabled: boolean;
  loadingRooms: boolean;
  onChange: (next: T) => void;
  /** The "Custom pre / post night" form of this pax (see PaxCustomNight.tsx). Without it, no night means no section. */
  customSlot?: React.ReactNode;
  /**
   * The kind the user came here to work on. When set, ONLY that kind is listed (Pre night → pre nights only, saved and
   * new; Post night → post nights only). Without it, the kinds being added decide (both kinds when nothing is added).
   */
  onlyKind?: 'pre_night' | 'post_night' | null;
}) {
  if (nights.length === 0 && existing.length === 0 && !customSlot) return null;
  const sorted = sortNights(onlyKind ? nights.filter((n) => n.kind === onlyKind) : nights);
  const staysIn = (n: T) => paxStaysOn(n, hotelsFor(n), pax.id);
  const staysInSaved = (e: ExistingNightView) => paxStaysOn(currentNight(e, existingEdits), e.editHotels, pax.id);
  const stayCount = sorted.filter(staysIn).length;

  // The kinds being added decide which groups show (pre night → pre nights, post night → post nights); with nothing
  // being added yet, both kinds of the booking's earlier nights are listed.
  const addingKinds = new Set(sorted.map((n) => n.kind));
  const groups = (
    [
      { kind: 'pre_night', label: 'Pre night' },
      { kind: 'post_night', label: 'Post night' },
    ] as const
  )
    .filter((g) => (onlyKind ? g.kind === onlyKind : addingKinds.size === 0 || addingKinds.has(g.kind)))
    .map((g) => ({
      ...g,
      added: sorted.filter((n) => n.kind === g.kind),
      before: existing.filter((e) => e.kind === g.kind),
    }))
    .filter((g) => g.added.length > 0 || g.before.length > 0);

  /** Ticks / unticks this pax on EVERY night of the group (saved and new), as the user asked — never on its own. */
  const setGroup = (g: (typeof groups)[number], on: boolean) => {
    for (const n of g.added) onChange(setPaxStays(n, hotelsFor(n), pax.id, on));
    for (const e of g.before) {
      if (e.editHotels.length === 0) continue;
      onExistingChange?.(setPaxStays(currentNight(e, existingEdits), e.editHotels, pax.id, on));
    }
  };

  return (
    <div className="space-y-2 border-t border-dashed border-slate-300 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Moon className="h-3 w-3 text-slate-500" />
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {groups.length === 1 ? `${groups[0].label} stay` : 'Pre night & post night stays'}
        </p>
        {sorted.length > 0 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {stayCount} of {sorted.length} new {sorted.length === 1 ? 'night' : 'nights'} selected
          </span>
        )}
      </div>
      {groups.length === 0 && (
        <p className="text-[11px] text-slate-400">
          {onlyKind === 'pre_night' ? 'There is no pre night in this booking and none is being added yet.' : onlyKind === 'post_night' ? 'There is no post night in this booking and none is being added yet.' : 'No pre night or post night is being added yet.'}{' '}
          Use the button below to add one for this pax.
        </p>
      )}
      {groups.map((g) => {
        // Earlier nights and new nights of this kind, in date order.
        const rows = [
          ...g.before.map((e) => ({
            date: e.date ?? '9999-12-31',
            order: 0,
            key: `e-${e.dayNumber}`,
            node: (
              <NightStayRow
                item={currentNight(e, existingEdits)}
                hotels={e.editHotels}
                pax={pax}
                allPax={allPax}
                disabled={disabled}
                loadingRooms={false}
                saved
                changed={nightIsChanged(e, existingEdits)}
                editSlot={renderSavedEdit ? (close) => renderSavedEdit(e, close) : undefined}
                onChange={(next) => onExistingChange?.(next)}
              />
            ),
          })),
          ...g.added.map((n) => ({
            date: n.date,
            order: 1,
            key: n.uid,
            node: (
              <NightStayRow item={n} hotels={hotelsFor(n)} pax={pax} allPax={allPax} disabled={disabled} loadingRooms={loadingRooms} onChange={onChange} />
            ),
          })),
        ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
        const savedSelected = g.before.filter(staysInSaved).length;
        const newSelected = g.added.filter(staysIn).length;
        const counts = [
          g.before.length > 0 ? `${savedSelected} of ${g.before.length} saved` : '',
          g.added.length > 0 ? `${newSelected} of ${g.added.length} new` : '',
        ].filter(Boolean);
        return (
          <div key={g.kind} className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold text-slate-700">
                {g.label}s
                <span className="ml-1.5 font-normal text-slate-400">{counts.length > 0 ? `${counts.join(' · ')} selected` : ''}</span>
              </p>
              <span className="flex-1" />
              {rows.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setGroup(g, true)}
                    className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setGroup(g, false)}
                    className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
            {rows.map((r) => (
              <React.Fragment key={r.key}>{r.node}</React.Fragment>
            ))}
          </div>
        );
      })}
      {customSlot}
    </div>
  );
}

// ── The night as a whole ────────────────────────────────────────────────────

/** One night in the Additions list: its rooms and who sleeps in each. The pax are chosen in their own cards. */
export function NightOverview<T extends NightAddition>({
  item,
  hotels,
  pax,
  disabled,
  loadingRooms,
  onRemove,
}: {
  item: T;
  hotels: any[];
  pax: BookingPaxDetail[];
  disabled: boolean;
  loadingRooms: boolean;
  onRemove: (uid: string) => void;
}) {
  const views = linesOf(item, hotels);
  const nameOf = (id: string) => {
    const p = pax.find((x) => x.id === id);
    return p ? paxLabel(p) : id;
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 px-4 py-3">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">
          <Moon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{KIND_LABEL[item.kind]}</p>
          <p className="text-[11px] text-slate-500">
            {nightWhen(item)} · {Array.from(new Set(hotels.map(hotelNameOf))).join(', ')}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Remove ${KIND_LABEL[item.kind]} ${formatIsoDate(item.date)}`}
          onClick={() => onRemove(item.uid)}
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {views.map((v) => {
        if (!v.placeable) {
          return (
            <p key={v.index} className="text-[11px] text-slate-500">
              {loadingRooms
                ? 'Loading the room types of this hotel…'
                : `${hotelNameOf(v.hotel)} has no room types or rooms set up, so the night keeps the rooms of the trip stay.`}
            </p>
          );
        }
        const used = v.slots.filter((s) => (v.line.sharing[s.key] ?? []).length > 0 || !v.canAdd);
        // Pax of the same hotel may sleep in different room categories (one line each): "not staying" means in none of them.
        const group = hotelGroups(hotels).find((g) => g.includes(v.index)) ?? [v.index];
        const placed = new Set(group.flatMap((i) => Object.values(views[i]?.line.sharing ?? {}).flat()));
        const notStaying = pax.filter((p) => !placed.has(p.id));
        const firstOfGroup = group[0] === v.index;
        const category = group.length > 1 && v.line.choice.category ? ` · ${v.line.choice.category}` : '';
        return (
          <div key={v.index} className="space-y-1.5">
            {hotels.length > 1 && (
              <p className="text-xs font-semibold text-slate-800">
                {hotelNameOf(v.hotel)}
                {category}
              </p>
            )}
            {placed.size === 0 ? (
              <p className="text-[11px] text-red-700">Nobody is staying this night yet. Tick the night in a pax card above.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[11px]">
                {used.map((s) => {
                  const ids = v.line.sharing[s.key] ?? [];
                  return (
                    <li key={s.key} className="flex items-start gap-2 px-2.5 py-1.5">
                      <span className="shrink-0 font-medium text-slate-800">
                        Room {s.roomNo} · {s.roomTypeName}
                      </span>
                      <span className="min-w-0 flex-1 text-slate-600">
                        {ids.length > 0 ? ids.map(nameOf).join(', ') : <span className="text-slate-400">Empty</span>}
                        <span className="text-slate-400">
                          {' '}
                          ({ids.length}/{s.capacity})
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {placed.size > 0 && notStaying.length > 0 && firstOfGroup && (
              <p className="text-[11px] text-slate-500">Not staying: {notStaying.map(paxLabel).join(', ')}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
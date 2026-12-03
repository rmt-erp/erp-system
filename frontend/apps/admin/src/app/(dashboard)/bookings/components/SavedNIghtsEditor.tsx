'use client';

import React, { useState } from 'react';
import { Building2, Check, Moon, Pencil, Plus, RotateCcw, Trash2, Loader2, X } from 'lucide-react';
import { DateField, selectClass } from './FlightFields';
import { HotelCard } from './AdditionalHotelPicker';
import { hotelNameOf, paxLabel, type ExistingNightView } from './PaxNightStays';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import {
  KIND_LABEL,
  MAX_ROOMS_PER_TYPE,
  changeNightCategory,
  defaultNightChoice,
  expandRooms,
  formatIsoDate,
  hasRoomChoice,
  hotelCategories,
  hotelRoomsText,
  isIsoDate,
  renameRoomType,
  roomOptionsOf,
  withVendorInventory,
  type NightHotelChoice,
  type PaxSharing,
} from '@/lib/booking-additional';
import { hotelGroups, keepPaxInRooms, movePaxToRoom } from '@/lib/booking-night-pax';

// ─────────────────────────────────────────────────────────────────────────────
// The pre nights / post nights that are ALREADY in the booking, on the Pre night / Post night step.
//
//   Edit   → the hotel (Update to search another), the room inventory (category), the room types / number of rooms and
//            WHO SLEEPS WHERE (move a pax to another room, share a room, take a pax out). A room's beds are shown but
//            never enforced — any number of pax can share a room.
//            "Save changes" replaces the saved night by its edited version in the booking AT ONCE (one version).
//            Pax who slept in the night stay in it when the hotel is the same; a pax whose room is removed moves to the
//            first room that is left (nobody is dropped).
//   Delete → asks "Delete?" and then removes the night from the booking AT ONCE (one version).
//
// The server refuses a removal when the night has a valid voucher or a price on the invoice (it says which).
// ─────────────────────────────────────────────────────────────────────────────

/** What "Apply" hands back for one saved night. */
export interface SavedNightEdit {
  /** yyyy-MM-dd — the date of the night as edited (the saved date unless the user changed it). */
  date: string;
  /** The hotel line(s) of the new night (carrying their rate card), without the old pax-in-room lists. */
  hotels: any[];
  choices: NightHotelChoice[];
  sharing: PaxSharing[];
}

/** The old per-room pax lists must not travel with the edited night — the new ones are written from `sharing`. */
function cleanLine(h: any): any {
  const { _nightRooms: _a, _nightRoomSharing: _b, ...rest } = h ?? {};
  return rest;
}

const slotsOf = (hotel: any, choice: NightHotelChoice) => expandRooms(choice.rooms, roomOptionsOf(hotel, choice.category));

/** Room inventory (category) + room types and number of rooms of ONE hotel line. Pax stay with their room. */
function RoomsFields({
  hotel,
  choice,
  sharing,
  disabled,
  onChange,
}: {
  hotel: any;
  choice: NightHotelChoice;
  sharing: PaxSharing;
  disabled: boolean;
  onChange: (next: NightHotelChoice, nextSharing: PaxSharing) => void;
}) {
  const categories = hotelCategories(hotel);
  const options = roomOptionsOf(hotel, choice.category);
  const name = hotelNameOf(hotel);

  if (!hasRoomChoice(hotel)) {
    return (
      <p className="text-[11px] text-slate-500">
        {name} has no room rates to choose from, so the night keeps its rooms ({hotelRoomsText(hotel) || 'as booked'}). You can still change the hotel.
      </p>
    );
  }

  const commit = (next: NightHotelChoice, nextSharing: PaxSharing = sharing) => onChange(next, keepPaxInRooms(slotsOf(hotel, next), nextSharing));
  const used = new Set(choice.rooms.map((r) => r.roomTypeName));
  const nextFree = options.find((o) => !used.has(o.roomTypeName));

  return (
    <div className="space-y-2">
      {categories.length > 0 && (
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-slate-600">Room inventory at {name}</span>
          <select
            value={choice.category ?? ''}
            disabled={disabled}
            onChange={(e) => commit(changeNightCategory(hotel, choice, e.target.value))}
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

      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_1.75rem] items-end gap-2 text-[11px] font-medium text-slate-600">
        <span>Room type</span>
        <span>No. of rooms</span>
        <span />
      </div>
      {choice.rooms.map((row, i) => (
        <div key={row.roomTypeName} className="grid grid-cols-[minmax(0,1fr)_5.5rem_1.75rem] items-center gap-2">
          <select
            value={row.roomTypeName}
            disabled={disabled}
            aria-label={`Room type ${i + 1} at ${name}`}
            onChange={(e) =>
              commit(
                { ...choice, rooms: choice.rooms.map((r, j) => (j === i ? { ...r, roomTypeName: e.target.value } : r)) },
                renameRoomType(sharing, row.roomTypeName, e.target.value),
              )
            }
            className={selectClass}
          >
            {options
              .filter((o) => o.roomTypeName === row.roomTypeName || !used.has(o.roomTypeName))
              .map((o) => (
                <option key={o.roomTypeName} value={o.roomTypeName}>
                  {o.roomTypeName} ({o.capacity} pax)
                </option>
              ))}
          </select>
          <input
            type="number"
            min={1}
            max={MAX_ROOMS_PER_TYPE}
            value={row.qty}
            disabled={disabled}
            aria-label={`Number of ${row.roomTypeName} rooms`}
            onChange={(e) => {
              const n = Math.floor(Number(e.target.value));
              const qty = Number.isFinite(n) ? Math.max(1, Math.min(MAX_ROOMS_PER_TYPE, n)) : 1;
              commit({ ...choice, rooms: choice.rooms.map((r, j) => (j === i ? { ...r, qty } : r)) });
            }}
            className={selectClass}
          />
          <button
            type="button"
            disabled={disabled || choice.rooms.length <= 1}
            aria-label={`Remove ${row.roomTypeName}`}
            onClick={() => commit({ ...choice, rooms: choice.rooms.filter((_, j) => j !== i) })}
            className="flex h-9 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      {nextFree && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => commit({ ...choice, rooms: [...choice.rooms, { roomTypeName: nextFree.roomTypeName, qty: 1 }] })}
          className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
        >
          <Plus className="h-3 w-3" />
          Add another room type
        </button>
      )}
    </div>
  );
}

/**
 * Who sleeps in which room of ONE hotel line: one dropdown per pax ("Not staying" or any room). Moving a pax to a room
 * that already has pax in it makes them share it; a room is never refused for being "full".
 */
function PaxRoomAssign({
  hotel,
  choice,
  sharing,
  pax,
  disabled,
  onAssign,
}: {
  hotel: any;
  choice: NightHotelChoice;
  sharing: PaxSharing;
  pax: BookingPaxDetail[];
  disabled: boolean;
  onAssign: (paxId: string, slotKey: string | null) => void;
}) {
  const slots = slotsOf(hotel, choice);
  if (pax.length === 0 || slots.length === 0) return null;
  const roomOf = new Map<string, string>();
  for (const s of slots) for (const id of sharing[s.key] ?? []) if (!roomOf.has(id)) roomOf.set(id, s.key);
  const countIn = (key: string) => (sharing[key] ?? []).length;

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-slate-600">Who sleeps where</p>
      <ul className="space-y-1.5">
        {pax.map((p) => (
          <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-2">
            <span className="truncate text-[11px] font-medium text-slate-700">{paxLabel(p)}</span>
            <select
              value={roomOf.get(p.id) ?? ''}
              disabled={disabled}
              aria-label={`Room of ${paxLabel(p)} at ${hotelNameOf(hotel)}`}
              onChange={(e) => onAssign(p.id, e.target.value || null)}
              className={selectClass}
            >
              <option value="">Not staying</option>
              {slots.map((s) => (
                <option key={s.key} value={s.key}>
                  Room {s.roomNo} · {s.roomTypeName} ({countIn(s.key)} pax · {s.capacity} bed{s.capacity === 1 ? '' : 's'})
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The editor of ONE saved night. Starts from the night as saved; "Apply" hands the result to the modal. */
export function SavedNightEditPanel({
  night,
  inventoryByVendor,
  nprPerUsd,
  disabled,
  pax = [],
  onApply,
  onCancel,
}: {
  night: ExistingNightView;
  inventoryByVendor: Map<string, any[]>;
  nprPerUsd?: number | null;
  disabled: boolean;
  /** The booking's pax (as edited) — used to choose who sleeps in which room of the night. */
  pax?: BookingPaxDetail[];
  onApply: (edit: SavedNightEdit) => void;
  onCancel: () => void;
}) {
  // The saved line(s), with the vendor's rate card added when the saved line did not carry one.
  const original = night.lines.map((h) => cleanLine(withVendorInventory(h, inventoryByVendor.get(String(h?.vendorId)))));
  const originalChoices = original.map((h) => defaultNightChoice(h));
  const originalSharing = night.baseline.sharing;

  // The date of the night is editable too; it starts as saved.
  const [date, setDate] = useState<string>(isIsoDate(night.date) ? night.date : '');
  const [hotels, setHotels] = useState<any[]>(original);
  const [picked, setPicked] = useState(false);
  const [choices, setChoices] = useState<NightHotelChoice[]>(originalChoices);
  const [sharing, setSharing] = useState<PaxSharing[]>(originalSharing);
  const label = KIND_LABEL[night.kind].toLowerCase();

  // A different hotel: pax are not carried over (their rooms belonged to the old hotel).
  const pickHotel = (lines: any[]) => {
    const fresh = lines.map(cleanLine);
    setHotels(fresh);
    setPicked(true);
    setChoices(fresh.map((h) => defaultNightChoice(h)));
    setSharing(fresh.map(() => ({})));
  };
  const resetHotel = () => {
    setHotels(original);
    setPicked(false);
    setChoices(originalChoices);
    setSharing(originalSharing);
  };

  // Puts ONE pax in a room of hotel line `i` (or out of it). A pax sleeps in one room of a hotel only, so they leave
  // the other lines of the same hotel.
  const assign = (i: number, paxId: string, slotKey: string | null) =>
    setSharing((all) => {
      const group = hotelGroups(hotels).find((g) => g.includes(i)) ?? [i];
      return hotels.map((_, j) => {
        const cur = all[j] ?? {};
        if (j === i) return movePaxToRoom(cur, paxId, slotKey);
        return slotKey && group.includes(j) ? movePaxToRoom(cur, paxId, null) : cur;
      });
    });

  const missingRooms = hotels.some((h, i) => hasRoomChoice(h) && (choices[i]?.rooms.length ?? 0) === 0);
  const carried = new Set(sharing.flatMap((s) => Object.values(s).flat())).size;

  return (
    <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50/60 px-3 py-3">
      <div className="max-w-[14rem]">
        <DateField id={`saved-night-date-${night.dayNumber}`} label="Date" value={date} onChange={setDate} disabled={disabled} />
      </div>

      <HotelCard
        label={label}
        hotels={hotels}
        isCustom={picked}
        nprPerUsd={nprPerUsd}
        disabled={disabled}
        onPick={pickHotel}
        onReset={resetHotel}
      />

      {hotels.map((h, i) => (
        <div key={`${h?.vendorId}-${i}`} className="space-y-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Building2 className="h-3.5 w-3.5 text-slate-400" />
            {hotelNameOf(h)}
          </p>
          <RoomsFields
            hotel={h}
            choice={choices[i] ?? defaultNightChoice(h)}
            sharing={sharing[i] ?? {}}
            disabled={disabled}
            onChange={(c, s) => {
              setChoices((all) => hotels.map((hh, j) => (j === i ? c : (all[j] ?? defaultNightChoice(hh)))));
              setSharing((all) => hotels.map((_, j) => (j === i ? s : (all[j] ?? {}))));
            }}
          />
          <PaxRoomAssign
            hotel={h}
            choice={choices[i] ?? defaultNightChoice(h)}
            sharing={sharing[i] ?? {}}
            pax={pax}
            disabled={disabled}
            onAssign={(paxId, slotKey) => assign(i, paxId, slotKey)}
          />
        </div>
      ))}

      <p className="text-[11px] text-slate-500">
        {picked
          ? 'A different hotel: the pax of this night are not carried over — choose who sleeps where above, or tick them again in their card.'
          : carried > 0
            ? `${carried} pax stay in their rooms (a pax whose room is removed moves to the first room that is left).`
            : 'Nobody is placed in this night yet; choose who sleeps where above, or tick them in the pax cards.'}{' '}
        “Save changes” replaces the saved night in the booking right away.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={disabled || missingRooms || hotels.length === 0 || !isIsoDate(date)}
          title={!isIsoDate(date) ? 'Choose a date first' : missingRooms ? 'Choose at least one room type' : undefined}
          onClick={() => onApply({ date, hotels, choices, sharing })}
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          <Check className="h-3.5 w-3.5" />
          Save changes
        </button>
      </div>
    </div>
  );
}

/**
 * The pax of ONE saved night: for each hotel, room by room (room number + type), which pax sleep in it — so it is clear
 * who shares with whom. Read-only; to change who stays, use the pax cards. Nothing is shown for a booking with no pax details.
 */
function SavedNightPaxDetails({ night, pax }: { night: ExistingNightView; pax: BookingPaxDetail[] }) {
  if (pax.length === 0) return null;
  const nameOf = (id: string) => {
    const p = pax.find((x) => x.id === id);
    return p ? paxLabel(p) : 'Pax';
  };
  const stayingIds = new Set(night.hotels.flatMap((h) => h.rooms.flatMap((r) => r.paxIds)));
  const staying = pax.filter((p) => stayingIds.has(p.id)).length;
  const notStaying = pax.filter((p) => !stayingIds.has(p.id));
  const hasRooms = night.hotels.some((h) => h.rooms.length > 0);

  return (
    <div className="border-t border-slate-100 px-4 py-2.5 space-y-2">
      <p className="text-[11px] font-semibold text-slate-700">
        Pax details <span className="font-normal text-slate-500">· {staying} of {pax.length} pax staying</span>
      </p>
      {!hasRooms ? (
        <p className="text-[11px] text-slate-500">No rooms were saved on this night, so no pax are assigned to it.</p>
      ) : (
        night.hotels.map((h, hi) => (
          <div key={`${h.name}-${hi}`} className="space-y-1">
            {night.hotels.length > 1 && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <Building2 className="h-3 w-3 text-slate-400" />
                {h.name}
              </p>
            )}
            {h.rooms.length === 0 ? (
              <p className="text-[11px] text-slate-500">No rooms were saved for {h.name}.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[11px]">
                {h.rooms.map((r) => (
                  <li key={`${r.roomNo}-${r.roomTypeName}`} className="flex items-start gap-2 px-2.5 py-1.5">
                    <span className="w-40 shrink-0 font-medium text-slate-800">
                      Room {r.roomNo} · {r.roomTypeName}
                    </span>
                    <span className="min-w-0 flex-1 text-slate-600">
                      {r.paxIds.length > 0 ? (
                        <>
                          {r.paxIds.map(nameOf).join(', ')}
                          {r.paxIds.length > 1 && <span className="text-slate-400"> — sharing</span>}
                        </>
                      ) : (
                        <span className="text-slate-400">Empty</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}
      {hasRooms && notStaying.length > 0 && (
        <p className="text-[11px] text-slate-400">Not staying this night: {notStaying.map(paxLabel).join(', ')}</p>
      )}
    </div>
  );
}

/**
 * "Already in this booking" for the Pre night / Post night step: every saved night of that kind, each with Edit and
 * Delete. Both are saved at once (the modal sends them as soon as they are confirmed).
 */
export function SavedNightsEditor({
  kind,
  nights,
  inventoryByVendor,
  nprPerUsd,
  disabled,
  loadingRooms,
  pax = [],
  onDelete,
  onApply,
}: {
  kind: 'pre_night' | 'post_night';
  /** Every saved pre / post night of the booking (this component picks the ones of `kind`). */
  nights: ExistingNightView[];
  inventoryByVendor: Map<string, any[]>;
  nprPerUsd?: number | null;
  disabled: boolean;
  loadingRooms: boolean;
  /** The booking's pax — used to show, for each saved night, which pax sleep in which room. */
  pax?: BookingPaxDetail[];
  onDelete: (dayNumber: number) => void;
  onApply: (night: ExistingNightView, edit: SavedNightEdit) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const list = nights.filter((n) => n.kind === kind);
  const label = KIND_LABEL[kind].toLowerCase();

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking ({list.length})</p>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          {`No ${label} has been added to this booking yet.`}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const dateKnown = isIsoDate(n.date);
            const title = dateKnown ? formatIsoDate(n.date) : 'Date not recorded';
            const stay = n.hotels
              .map((h) => [h.name, h.category, h.roomsText].filter(Boolean).join(' · '))
              .filter(Boolean)
              .join(' / ');
            const open = editing === n.dayNumber;
            const asking = confirming === n.dayNumber;
            return (
              <li key={n.dayNumber} className="rounded-xl border border-slate-200 bg-white">
                <div className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className="mt-0.5 text-slate-400">
                    <Moon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">{title}</span>
                    <span className="block truncate text-xs text-slate-600">{stay || n.baseline.kind}</span>
                  </span>
                  {asking ? (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-xs font-medium text-red-700">Delete from the booking?</span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setConfirming(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setConfirming(null);
                          onDelete(n.dayNumber);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {disabled && <Loader2 className="h-3 w-3 animate-spin" />}
                        Yes, delete
                      </button>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={disabled || !dateKnown}
                        title={dateKnown ? undefined : 'This night has no recorded date, so it cannot be edited here — delete it and add it again'}
                        aria-expanded={open}
                        onClick={() => setEditing(open ? null : n.dayNumber)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {open ? <RotateCcw className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                        {open ? 'Close' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Delete ${label} ${title}`}
                        onClick={() => {
                          setEditing(null);
                          setConfirming(n.dayNumber);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </span>
                  )}
                </div>

                <SavedNightPaxDetails night={n} pax={pax} />

                {open && (
                  <div className="border-t border-slate-100 px-4 py-3">
                    {loadingRooms ? (
                      <p className="text-[11px] text-slate-500">Loading the room types of this hotel…</p>
                    ) : (
                      <SavedNightEditPanel
                        night={n}
                        inventoryByVendor={inventoryByVendor}
                        nprPerUsd={nprPerUsd}
                        disabled={disabled}
                        pax={pax}
                        onCancel={() => setEditing(null)}
                        onApply={(edit) => {
                          setEditing(null);
                          onApply(n, edit);
                        }}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
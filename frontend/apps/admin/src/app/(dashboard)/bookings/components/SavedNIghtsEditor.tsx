'use client';

import React, { useState } from 'react';
import { Building2, Check, Moon, Pencil, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { selectClass } from './FlightFields';
import { HotelCard } from './AdditionalHotelPicker';
import { hotelNameOf, type ExistingNightView } from './PaxNightStays';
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
  pruneSharing,
  renameRoomType,
  roomOptionsOf,
  withVendorInventory,
  type NightHotelChoice,
  type PaxSharing,
} from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// The pre nights / post nights that are ALREADY in the booking, on the Pre night / Post night step.
//
//   Edit   → the hotel (Update to search another), the room inventory (category) and the room types / number of rooms.
//            "Apply" does not touch the saved night: it puts a NEW version of the night on the "To be added" list and
//            marks the saved one "to be removed". Both are saved together, in ONE version of the booking.
//            Pax who slept in the night stay in it when the hotel is the same and their room type still exists.
//   Delete → marks the night "to be removed". Undo brings it back. Nothing is saved until Save is pressed.
//
// The server refuses a removal when the night has a valid voucher or a price on the invoice (it says which).
// ─────────────────────────────────────────────────────────────────────────────

/** What "Apply" hands back for one saved night. */
export interface SavedNightEdit {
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

  const commit = (next: NightHotelChoice, nextSharing: PaxSharing = sharing) => onChange(next, pruneSharing(slotsOf(hotel, next), nextSharing));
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

/** The editor of ONE saved night. Starts from the night as saved; "Apply" hands the result to the modal. */
export function SavedNightEditPanel({
  night,
  inventoryByVendor,
  nprPerUsd,
  disabled,
  onApply,
  onCancel,
}: {
  night: ExistingNightView;
  inventoryByVendor: Map<string, any[]>;
  nprPerUsd?: number | null;
  disabled: boolean;
  onApply: (edit: SavedNightEdit) => void;
  onCancel: () => void;
}) {
  // The saved line(s), with the vendor's rate card added when the saved line did not carry one.
  const original = night.lines.map((h) => cleanLine(withVendorInventory(h, inventoryByVendor.get(String(h?.vendorId)))));
  const originalChoices = original.map((h) => defaultNightChoice(h));
  const originalSharing = night.baseline.sharing;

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

  const missingRooms = hotels.some((h, i) => hasRoomChoice(h) && (choices[i]?.rooms.length ?? 0) === 0);
  const carried = new Set(sharing.flatMap((s) => Object.values(s).flat())).size;

  return (
    <div className="space-y-3 rounded-lg border border-slate-300 bg-slate-50/60 px-3 py-3">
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
        </div>
      ))}

      <p className="text-[11px] text-slate-500">
        {picked
          ? 'A different hotel: the pax of this night are not carried over — tick them again in their card.'
          : carried > 0
            ? `${carried} pax stay in their rooms (a pax whose room type is changed away stays with that room).`
            : 'Nobody is placed in this night yet; choose who stays in the pax cards.'}{' '}
        Nothing is saved until you press Save — the saved night is replaced by this one.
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
          disabled={disabled || missingRooms || hotels.length === 0}
          title={missingRooms ? 'Choose at least one room type' : undefined}
          onClick={() => onApply({ hotels, choices, sharing })}
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          <Check className="h-3.5 w-3.5" />
          Apply changes
        </button>
      </div>
    </div>
  );
}

/**
 * "Already in this booking" for the Pre night / Post night step: every saved night of that kind, each with Edit and
 * Delete. A night that was edited shows as replaced (its new version waits in "To be added"); a deleted one shows as
 * "to be removed". Both can be undone until Save.
 */
export function SavedNightsEditor({
  kind,
  nights,
  removed,
  replaced,
  inventoryByVendor,
  nprPerUsd,
  disabled,
  loadingRooms,
  onDelete,
  onRestore,
  onApply,
}: {
  kind: 'pre_night' | 'post_night';
  /** Every saved pre / post night of the booking (this component picks the ones of `kind`). */
  nights: ExistingNightView[];
  /** Day numbers marked "to be removed" (deleted, or replaced by an edited version). */
  removed: number[];
  /** Day numbers whose edited version is on the "To be added" list. */
  replaced: number[];
  inventoryByVendor: Map<string, any[]>;
  nprPerUsd?: number | null;
  disabled: boolean;
  loadingRooms: boolean;
  onDelete: (dayNumber: number) => void;
  /** Undo a delete or an edit of this saved night. */
  onRestore: (dayNumber: number) => void;
  onApply: (night: ExistingNightView, edit: SavedNightEdit) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  // A deleted (or replaced) night leaves the list at once — it is no longer shown crossed out. It is removed from the
  // booking when Save is pressed; until then "Undo" is on the pax details window ("Saved nights to be removed").
  const all = nights.filter((n) => n.kind === kind);
  const list = all.filter((n) => !removed.includes(n.dayNumber));
  const label = KIND_LABEL[kind].toLowerCase();

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking ({list.length})</p>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          {all.length > 0 ? `Every saved ${label} was deleted. It is removed from the booking when you save.` : `No ${label} has been added to this booking yet.`}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const isRemoved = removed.includes(n.dayNumber);
            const isReplaced = replaced.includes(n.dayNumber);
            const dateKnown = isIsoDate(n.date);
            const title = dateKnown ? formatIsoDate(n.date) : 'Date not recorded';
            const stay = n.hotels
              .map((h) => [h.name, h.category, h.roomsText].filter(Boolean).join(' · '))
              .filter(Boolean)
              .join(' / ');
            const open = editing === n.dayNumber && !isRemoved;
            return (
              <li key={n.dayNumber} className={`rounded-xl border ${isRemoved ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className="mt-0.5 text-slate-400">
                    <Moon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-medium ${isRemoved ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{title}</span>
                    <span className={`block truncate text-xs ${isRemoved ? 'text-slate-400 line-through' : 'text-slate-600'}`}>{stay || n.baseline.kind}</span>
                    {isReplaced && <span className="block text-[11px] font-medium text-amber-700">Edited — the new version is in “To be added”. This saved night is replaced when you save.</span>}
                    {isRemoved && !isReplaced && <span className="block text-[11px] font-medium text-amber-700">Will be removed when you save.</span>}
                  </span>
                  {isRemoved ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRestore(n.dayNumber)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Undo2 className="h-3 w-3" />
                      {isReplaced ? 'Undo edit' : 'Undo'}
                    </button>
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
                          onDelete(n.dayNumber);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </span>
                  )}
                </div>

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
'use client';

import React, { useState } from 'react';
import { CalendarDays, Moon, Plus, X } from 'lucide-react';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';
import { toast } from '@/hooks/use-toast';
import { MAX_EXTRA_NIGHTS, clampNights } from '@/lib/booking-nights';
import { KIND_LABEL, addDaysIso, formatIsoDate, isIsoDate, type NightHotelChoice, type PaxSharing } from '@/lib/booking-additional';
import { findMatchingNight, hotelGroups, hotelsKey, paxPlacement, startingLine } from '@/lib/booking-night-pax';
import { HotelCard } from './AdditionalHotelPicker';
import { PaxRoomInventory, hotelNameOf, linesOf, nightWhen, paxLabel, withLines, type NightAddition } from './PaxNightStays';

// ─────────────────────────────────────────────────────────────────────────────
// "Custom pre night / post night" — a night added from the card of ONE pax.
//
//   Kind · hotel (the trip's hotel, "Update" to search another) · first date · number of nights · room
//
// The room is chosen from the hotel's room inventory, exactly like a night that is already on the list:
//   · Book a new room — every room type of the hotel
//   · Share a room    — rooms another pax already opened on THE SAME NIGHT (same kind, date, number of nights and
//                       hotel). Another pax who enters the same date and hotel therefore sees "Share with Pax 1".
//
// Adding puts an ordinary night on the "To be added" list with this pax in the chosen room (or, when the same night
// is already on the list, puts this pax in it), so the save is unchanged. Add as many as you need.
// ─────────────────────────────────────────────────────────────────────────────

type NightKindOption = 'pre_night' | 'post_night';

/** What the modal needs to make a new night out of the form. */
export interface CustomNightSpec {
  kind: NightKindOption;
  date: string;
  nights: number;
  /** The hotel line(s) picked with "Update"; null = the hotel of the trip. */
  customHotels: any[] | null;
  choices: NightHotelChoice[];
  sharing: PaxSharing[];
}

const inputClass =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400';

export function PaxCustomNight<T extends NightAddition>({
  defaultKind = 'pre_night',
  pax,
  allPax,
  nights,
  hotelsFor,
  tripHotels,
  nprPerUsd,
  daysLeft,
  disabled,
  loadingRooms,
  onCreate,
  onUpdate,
}: {
  /** The kind the form starts with (the kind the user is working on). */
  defaultKind?: NightKindOption;
  pax: BookingPaxDetail;
  allPax: BookingPaxDetail[];
  /** Every pre night / post night already on the list. */
  nights: T[];
  hotelsFor: (item: T) => any[];
  /** The hotel line(s) of the trip a pre / post night extends. */
  tripHotels: (kind: NightKindOption) => any[];
  nprPerUsd?: number | null;
  /** How many more days the list can take. */
  daysLeft: number;
  disabled: boolean;
  loadingRooms: boolean;
  onCreate: (spec: CustomNightSpec) => void;
  onUpdate: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<NightKindOption>(defaultKind);
  const [date, setDate] = useState('');
  const [nightsText, setNightsText] = useState('1');
  const [picked, setPicked] = useState<any[] | null>(null);
  // The rooms chosen in the form, tied to the night they were chosen for (they are dropped when the night changes).
  const [edit, setEdit] = useState<{ key: string; choices: NightHotelChoice[]; sharing: PaxSharing[] } | null>(null);

  const label = KIND_LABEL[kind].toLowerCase();
  const hotels = picked ?? tripHotels(kind);
  const count = clampNights(Number(nightsText));
  const dateOk = isIsoDate(date);

  // The same night, when another pax (or an earlier add) already has it on the list.
  const match = dateOk && hotels.length > 0 ? findMatchingNight(nights, { kind, date, nights: count, hotels }, hotelsFor) : undefined;
  const key = `${kind}|${date}|${count}|${hotelsKey(hotels)}|${match?.uid ?? 'new'}`;

  const base: NightAddition = match ?? {
    uid: 'custom-draft',
    kind,
    date,
    nights: count,
    choices: hotels.map((h) => startingLine(h).choice),
    sharing: hotels.map(() => ({})),
  };
  const working: NightAddition = edit && edit.key === key ? { ...base, choices: edit.choices, sharing: edit.sharing } : base;
  const hotelLines = match ? hotelsFor(match as T) : hotels;
  const views = linesOf(working, hotelLines);
  const placeable = views.filter((v) => v.placeable);
  const stays = placeable.some((v) => paxPlacement(v.slots, v.line.sharing, pax.id));
  const hotelNames = Array.from(new Set(hotelLines.map(hotelNameOf))).join(', ');
  // A night whose pax sleep in different room categories has one hotel line per category: this form only knows a single
  // line per hotel, so such a night is joined from the night's own row in the pax card.
  const splitNight = !!match && hotelGroups(hotelLines).some((g) => g.length > 1);

  const reason =
    hotels.length === 0
      ? 'There is no hotel on the trip to extend — choose one with Update'
      : !dateOk
        ? 'Choose a date first'
        : splitNight
          ? 'This night already has pax in different room categories — tick it in the list above and choose the room there'
        : !match && daysLeft < count
          ? `At most ${daysLeft} more day${daysLeft === 1 ? '' : 's'} can be added`
          : placeable.length === 0 && loadingRooms
            ? 'Loading the room types of this hotel…'
            : placeable.length > 0 && !stays
              ? `Choose a room for ${paxLabel(pax)} below`
              : null;

  const close = () => {
    setOpen(false);
    setDate('');
    setNightsText('1');
    setPicked(null);
    setEdit(null);
  };

  const add = () => {
    if (reason || disabled) return;
    if (match) {
      onUpdate({ ...match, choices: working.choices, sharing: working.sharing });
    } else {
      onCreate({ kind, date, nights: count, customHotels: picked, choices: working.choices, sharing: working.sharing });
    }
    toast({
      title: match ? `${paxLabel(pax)} added to a ${label} that was already on the list` : `${KIND_LABEL[kind]} added for ${paxLabel(pax)}`,
      description: `${nightWhen({ date, nights: count })} · ${hotelNames}`,
    });
    close();
  };

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Moon className="h-3 w-3" />
        <Plus className="h-3 w-3" />
        Custom pre / post night
      </button>
    );
  }

  const idBase = `custom-night-${pax.id}`;

  return (
    <div className="space-y-3 rounded-xl border border-slate-300 bg-slate-50/60 px-3 py-3" role="group" aria-label={`Custom pre or post night for ${paxLabel(pax)}`}>
      <div className="flex items-center gap-2">
        <Moon className="h-3.5 w-3.5 text-slate-500" />
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">Custom pre / post night for {paxLabel(pax)}</p>
        <button type="button" onClick={close} aria-label="Cancel custom night" className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="Pre night or post night">
        {(['pre_night', 'post_night'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            disabled={disabled}
            onClick={() => {
              setKind(k);
              setPicked(null); // the other kind extends another day of the trip, so it starts from that hotel
            }}
            className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${kind === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <HotelCard label={label} hotels={hotels} isCustom={!!picked} nprPerUsd={nprPerUsd} disabled={disabled} onPick={(lines) => setPicked(lines)} onReset={() => setPicked(null)} />

      <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3">
        <label htmlFor={`${idBase}-date`} className="block space-y-1">
          <span className="text-[11px] font-medium text-slate-600">{count > 1 ? 'First night' : 'Date'}</span>
          <span className="relative block">
            <CalendarDays className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              id={`${idBase}-date`}
              type="date"
              value={date}
              disabled={disabled}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </span>
        </label>
        <label htmlFor={`${idBase}-nights`} className="block space-y-1">
          <span className="text-[11px] font-medium text-slate-600">Nights</span>
          <input
            id={`${idBase}-nights`}
            type="number"
            min={1}
            max={MAX_EXTRA_NIGHTS}
            value={nightsText}
            disabled={disabled}
            onChange={(e) => setNightsText(e.target.value)}
            className={`${inputClass} font-semibold`}
          />
        </label>
      </div>
      {dateOk && count > 1 && <p className="text-[11px] text-slate-500">Last night: {formatIsoDate(addDaysIso(date, count - 1))}</p>}

      {match && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-800">
          This night is already on the list ({KIND_LABEL[match.kind]} · {nightWhen(match)} · {hotelNames}). {paxLabel(pax)} joins it — pick a room below, or share one that is already open.
        </p>
      )}

      {hotels.length > 0 && dateOk && !splitNight && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          {placeable.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              {loadingRooms
                ? 'Loading the room types of this hotel…'
                : `${hotelNames} has no room types or rooms set up, so this night keeps the rooms of the trip stay for everyone.`}
            </p>
          ) : (
            placeable.map((v) => (
              <PaxRoomInventory
                key={`${key}-${v.index}`}
                uid={`custom-${pax.id}`}
                view={v}
                showHotelName={placeable.length > 1}
                pax={pax}
                allPax={allPax}
                disabled={disabled}
                onChange={(next) => {
                  const w = withLines(working, hotelLines, hotelLines.map((_, j) => (j === v.index ? next : undefined)));
                  setEdit({ key, choices: w.choices, sharing: w.sharing });
                }}
              />
            ))
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {reason && <span className="text-[11px] text-amber-700">{reason}</span>}
        <button
          type="button"
          onClick={close}
          className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!!reason || disabled}
          title={reason ?? undefined}
          onClick={add}
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          <Plus className="h-3.5 w-3.5" />
          {match ? `Put ${paxLabel(pax)} in this night` : `Add ${label}`}
        </button>
      </div>
    </div>
  );
}
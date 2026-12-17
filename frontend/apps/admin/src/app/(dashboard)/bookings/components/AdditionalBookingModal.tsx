'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  CalendarCheck,
  CalendarDays,
  Loader2,
  Moon,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { bookingApi, type Booking, type BookingPaxDetail, type CreateAdditionalBookingPayload } from '@/lib/api/bookingApi';
import { Modal } from '@/components/ui/modal';
// HotelCard is only used by the "update hotel" card of AddNights, which is hidden for now (commented out below).
// import { HotelCard } from './AdditionalHotelPicker';
import {
  ExistingNightsList,
  NightOverview,
  PaxNightStays,
  currentNight,
  existingNightViews,
  nightIsChanged,
  nightUpdatePayload,
  type EditableNight,
  type ExistingNightView,
  type NightUpdatePayload,
} from './PaxNightStays';
import { PaxCustomNight, type CustomNightSpec } from './PaxCustomNight';
import { SavedNightEditPanel, SavedNightsEditor, type SavedNightEdit } from './SavedNIghtsEditor';
import {
  ExistingTransfersList,
  PaxTransportStays,
  TransferOverview,
  currentTransfer,
  transferIsChanged,
  transferUpdatePayload,
  type EditableTransfer,
  type TransferUpdatePayload,
} from './PaxTransportStays';
import { PaxCustomTransport, type CustomTransferSpec } from './PaxCustomTransport';
import { SavedTransfersEditor, type SavedTransferEdit } from './SavedTransfersEditor';
import { AirportServicePicker } from './AirportServicePicker';
import { DateField, FlightFields, selectClass } from './FlightFields';
import { PaxDetailsForm } from '../new/[itineraryId]/components/PaxDetailsForm';
import { toast } from '@/hooks/use-toast';
import { MAX_EXTRA_NIGHTS, clampNights } from '@/lib/booking-nights';
import { isBookingLocked } from '@/lib/booking-lock';
import { vendorApi } from '@/lib/api/vendorApi';
import { buildHotelInventoryFromVendor } from '@/app/(dashboard)/itinerary/components/PriceVerify';
import { fetchInventoryRoomTypes } from '@/app/(dashboard)/itinerary/plan/[id]/components/planHelpers';
import {
  KIND_LABEL,
  MAX_ROOMS_PER_TYPE,
  addDaysIso,
  autoAssignPax,
  buildAirportItem,
  buildNightItems,
  buildOtherTransportItem,
  changeNightCategory,
  defaultNightChoice,
  defaultPaxFlights,
  defaultPaxFlightsForKind,
  emptyFlight,
  expandRooms,
  formatIsoDate,
  hasRoomChoice,
  hotelCategories,
  hotelRoomsText,
  includedPaxIds,
  isIsoDate,
  listExistingTransfers,
  nightSourceHotels,
  paxRoomMap,
  renameRoomType,
  roomOptionsOf,
  togglePaxInRoom,
  transferLabel,
  withVendorInventory,
  type AdditionalKind,
  type AirportService,
  type ExistingTransfer,
  type FlightInfo,
  type NightHotelChoice,
  type PaxFlights,
  type PaxSharing,
  type RoomSlot,
} from '@/lib/booking-additional';
import { isPlaceable, keepPaxInRooms, lineSlots, placedCount, startingLine } from '@/lib/booking-night-pax';

// ─────────────────────────────────────────────────────────────────────────────
// "Additional booking" on a LOCKED booking.
//
// PART 1 — what and when
//   Pre booked ─┬─ Pre night   → hotel (automatic, "Update" to search another) → ANY date + number of nights → "Add"
//               ├─ Post night  → same as pre night
//               │   Nights already in the booking are listed by DATE, each with Edit (hotel, room inventory, room types, who sleeps where)
//               │   and Delete (see SavedNIghtsEditor.tsx). Both are saved AT ONCE (one version each): Delete sends
//               │   `removeDayNumbers`; Edit sends `removeDayNumbers` + the new version of the night as an addition.
//               │   Add as many as needed; "Next" is always open.
//               └─ Transport ─┬─ Airport arrival   → its own step (arrival only)
//                             └─ Airport departure → its own step (departure only)
//                             The step shows, at the TOP, every transfer of that kind already in the booking, each with
//                             Edit (date, transport service) and Delete (see SavedTransfersEditor.tsx). Edit puts a NEW
//                             version of the transfer on "To be added" (same pax, same flights) and marks the saved one
//                             "to be removed"; Delete marks it "to be removed". Undo until Save. Below that: "To be added",
//                             then the form to add a transfer (transport service + date). "Next" opens the pax window,
//                             where each pax ticks the transfers they take (saved or new) and enters their flight.
//               └─ Other transport → every transport service that is NOT an airport arrival / departure one (those are in
//                             Transport). Choose where it goes (start or end of the itinerary), the service and a date. It works
//                             like Transport — saved ones can be edited / deleted, pax tick who takes it — but it has NO flight.
//                             It is saved with the airport kinds (start = arrival, end = departure) plus `_otherTransport: true`.
//   Ground sales (not available yet)
//   Every "Add" only puts the addition on the "To be added" list. "Next" opens part 2.
//
// PART 2 — its own window (like Amend → Trip details): one EDITABLE card per pax, then the details of each addition
//   Pax cards  → every pax of the booking in its own card, details editable. Nobody is added or removed here
//                (that stays in Amend → Trip details). Edits are saved together with the additions.
//                The bottom of each card lists every pre night / post night being added, with a tick for whether THIS
//                pax stays. Opening a night shows the hotel's room inventory: the first pax picks a room type, the next
//                pax can "share with Pax 1" — a room's beds are shown but never enforced (see PaxNightStays.tsx).
//                The pre / post nights ALREADY in the booking are listed there too, with the pax who were saved in them
//                ticked; ticking / unticking a pax or choosing another of the night's booked rooms is saved as an update of
//                that night (the hotel, the booked rooms and the price do not change).
//                Nobody starts in a night: each pax ticks it, then opens the hotel → room inventory → room types and picks one,
//                or "Share room with Pax 1" (a room another pax opened — any number of pax may share it). The pre / post nights
//                already in the booking are listed there too, read-only.
//                "Custom pre / post night" (also in each card): this pax adds a night of their own — kind, hotel (Update
//                to search another), any date, number of nights and a room from the hotel's inventory. When another pax
//                enters the SAME kind, date, nights and hotel, it is the same night and they can share Pax 1's room
//                (see PaxCustomNight.tsx). Add as many as needed; each one is an ordinary night on the list.
//   Night      → a booking with no pax details has no cards, so there the night keeps the old room picker: number of
//                rooms and room type (the selected hotel's own)
//   Transport  → for EACH pax: whether they take the transfer, and their own flight number, flight date and
//                flight time (24 hour). Pax can share a flight or fly different ones. A booking with no pax
//                details falls back to one flight for the whole transfer.
//                NOBODY is ticked for the user: each pax ticks the transfers they take (as with the nights), with
//                "Select all" / "Clear" per kind. The pax card lists the transfers ALREADY in the booking next to the
//                new ones (see PaxTransportStays.tsx); ticking / unticking a pax or changing a flight on a saved
//                transfer is saved as an update of that transfer (`transferUpdates`). "Custom transport" (also in each
//                card) adds a transfer of the pax's own: kind, transport service, date and their flight
//                (see PaxCustomTransport.tsx). In a transport flow the pre / post night section is hidden, and in a
//                night flow the transport section is.
//   Only "Save" is offered here. It sends the additions AND the pax edits in ONE request, which becomes ONE new
//   version of the booking (POST /bookings/:id/revisions/additional). The server puts each new day in its place
//   and renumbers the rest.
// ─────────────────────────────────────────────────────────────────────────────

type Step = 'type' | 'prebooked' | 'pre_night' | 'post_night' | 'transport' | 'airport_arrival' | 'airport_departure' | 'other_transport' | 'details';

/** Where the pax window was opened from: the step the user pressed Next on. */
type ReturnStep = Step;

const MAX_PENDING = 30;

/** One thing waiting to be saved. A night entry covers `nights` consecutive nights starting on `date`. */
interface PendingAddition {
  uid: string;
  kind: AdditionalKind;
  /** yyyy-MM-dd — the (first) night. Empty for a transfer: it has no date of its own (the pax enter their flight dates). */
  date: string;
  /** Number of nights (always 1 for transport). */
  nights: number;
  /** Transport only. */
  service?: AirportService;
  /** Transport only: "Other transport" (a service that is not an airport arrival / departure one). Has a date and no flight. */
  other?: boolean;
  /**
   * Night only: the hotel line(s) the user picked with "Update" when this night was added. null = the hotel of the
   * trip (resolved live, so its room types can still arrive after the night was added).
   */
  customHotels?: any[] | null;
  /** Night only: one per hotel line of the trip stay being extended. */
  choices: NightHotelChoice[];
  /** Night only: one per hotel line — which pax share the rooms of each room type. */
  sharing: PaxSharing[];
  /** Transport only: one flight for the whole transfer — used only when the booking has no pax to assign. */
  flight: FlightInfo;
  /** Transport only: each pax's own flight (pax id → who takes the transfer and on which flight). */
  paxFlights: PaxFlights;
}

const isNight = (k: AdditionalKind) => k === 'pre_night' || k === 'post_night';
/** Days an entry adds to the booking. */
const daysOf = (p: PendingAddition) => (isNight(p.kind) ? p.nights : 1);
let uidCounter = 0;
const nextUid = () => `add-${Date.now().toString(36)}-${++uidCounter}`;

const errMsg = (e: any, fallback: string) =>
  e?.response?.data?.message
    ? Array.isArray(e.response.data.message)
      ? e.response.data.message.join(', ')
      : String(e.response.data.message)
    : e?.message || fallback;

/** "12 Apr 2027" or "12 Apr 2027 → 14 Apr 2027 · 3 nights" of something waiting to be saved. */
function pendingWhen(p: PendingAddition): string {
  if (!isNight(p.kind)) return formatIsoDate(p.date);
  if (p.nights <= 1) return `${formatIsoDate(p.date)} · 1 night`;
  return `${formatIsoDate(p.date)} → ${formatIsoDate(addDaysIso(p.date, p.nights - 1))} · ${p.nights} nights`;
}

const STEP_TITLE: Record<Step, string> = {
  type: 'Additional booking',
  prebooked: 'Pre booked',
  pre_night: 'Pre night',
  post_night: 'Post night',
  transport: 'Transport',
  airport_arrival: 'Airport arrival',
  airport_departure: 'Airport departure',
  other_transport: 'Other transport',
  details: 'Pax details',
};

const PARENT: Record<Step, Step | null> = {
  type: null,
  prebooked: 'type',
  pre_night: 'prebooked',
  post_night: 'prebooked',
  transport: 'prebooked',
  airport_arrival: 'transport',
  airport_departure: 'transport',
  other_transport: 'prebooked',
  details: null, // Back from the details goes to the step the user pressed Next on (see returnStep)
};

const KIND_ICON: Record<AdditionalKind, React.ReactNode> = {
  pre_night: <Moon className="w-3.5 h-3.5" />,
  post_night: <Moon className="w-3.5 h-3.5" />,
  airport_arrival: <PlaneLanding className="w-3.5 h-3.5" />,
  airport_departure: <PlaneTakeoff className="w-3.5 h-3.5" />,
};

function OptionCard({
  icon,
  title,
  description,
  onClick,
  disabled,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick?: () => void;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        disabled
          ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-70'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          {title}
          {badge && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{badge}</span>
          )}
        </span>
        <span className="block text-xs text-slate-500 mt-0.5">{description}</span>
      </span>
    </button>
  );
}

const paxCaption = (p: BookingPaxDetail) => `Pax ${p.label}${p.paxName ? ` · ${p.paxName}` : ''}`;
const paxShort = (p: BookingPaxDetail) => (p.paxName?.trim() ? `${p.paxName} (Pax ${p.label})` : `Pax ${p.label}`);

/** The rooms of a night entry for one hotel, one by one — the same list the picker, the save and the checks use. */
function slotsOf(hotel: any, choice: NightHotelChoice): RoomSlot[] {
  return expandRooms(choice.rooms, roomOptionsOf(hotel, choice.category));
}

/**
 * Room category · room type(s) · number of rooms · and, room by room, which pax sleep in it — for ONE hotel of the
 * night. The room types come from the selected hotel only.
 */
function HotelRoomsPicker({
  hotel,
  choice,
  sharing,
  pax,
  disabled,
  loadingRooms,
  onChange,
}: {
  hotel: any;
  choice: NightHotelChoice;
  sharing: PaxSharing;
  pax: BookingPaxDetail[];
  disabled: boolean;
  loadingRooms: boolean;
  onChange: (next: NightHotelChoice, nextSharing: PaxSharing) => void;
}) {
  const categories = hotelCategories(hotel);
  const options = roomOptionsOf(hotel, choice.category);
  const hotelName = String(hotel?.vendorName ?? 'Hotel');
  const canChooseRooms = hasRoomChoice(hotel);
  const slots = slotsOf(hotel, choice);

  if (!canChooseRooms && slots.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <p className="text-xs font-semibold text-slate-800">{hotelName}</p>
        <p className="text-[11px] text-slate-500">
          {loadingRooms
            ? 'Loading the room types of this hotel…'
            : `This hotel has no room categories or room types set up, so the night keeps the rooms of the trip stay${hotelRoomsText(hotel) ? ` (${hotelRoomsText(hotel)})` : ''}.`}
        </p>
      </div>
    );
  }

  const commit = (next: NightHotelChoice, nextSharing: PaxSharing = sharing) =>
    onChange(next, keepPaxInRooms(slotsOf(hotel, next), nextSharing));
  const setRow = (index: number, patch: Partial<NightHotelChoice['rooms'][number]>) =>
    commit({ ...choice, rooms: choice.rooms.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const changeType = (index: number, roomTypeName: string) => {
    const from = choice.rooms[index].roomTypeName;
    // The pax stay with the room when its type changes.
    commit({ ...choice, rooms: choice.rooms.map((r, i) => (i === index ? { ...r, roomTypeName } : r)) }, renameRoomType(sharing, from, roomTypeName));
  };
  const removeRow = (index: number) => commit({ ...choice, rooms: choice.rooms.filter((_, i) => i !== index) });
  const used = new Set(choice.rooms.map((r) => r.roomTypeName));
  const nextFree = options.find((o) => !used.has(o.roomTypeName));
  const totalRooms = choice.rooms.reduce((sum, r) => sum + r.qty, 0);

  const where = paxRoomMap(slots, sharing);
  const placedCount = pax.filter((p) => where.has(p.id)).length;
  const roomLabel = (slot: RoomSlot) => `Room ${slot.roomNo} · ${slot.roomTypeName}`;

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs font-semibold text-slate-800">{hotelName}</p>

      {/* 1 · Number of rooms — room types of THIS hotel only */}
      {canChooseRooms ? (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">1 · Rooms</p>
          {categories.length > 0 && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Room category at {hotelName}</span>
              <select
                value={choice.category ?? ''}
                disabled={disabled}
                onChange={(e) => {
                  const next = changeNightCategory(hotel, choice, e.target.value);
                  commit(next);
                }}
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
                aria-label={`Room type ${i + 1} of ${hotelName}`}
                onChange={(e) => changeType(i, e.target.value)}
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
                  setRow(i, { qty: Number.isFinite(n) ? Math.max(1, Math.min(MAX_ROOMS_PER_TYPE, n)) : 1 });
                }}
                className={selectClass}
              />
              <button
                type="button"
                disabled={disabled || choice.rooms.length <= 1}
                aria-label={`Remove ${row.roomTypeName}`}
                onClick={() => removeRow(i)}
                className="flex h-9 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {choice.rooms.length === 0 && <p className="text-[11px] text-amber-700">Choose at least one room type.</p>}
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
      ) : (
        <p className="text-[11px] text-slate-500">
          This hotel line has no room rates to choose from, so the night keeps the rooms of the trip stay ({hotelRoomsText(hotel)}).
        </p>
      )}

      {/* 2 · Room by room: who sleeps where */}
      {slots.length > 0 && pax.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              2 · Assign pax to each room ({totalRooms} room{totalRooms === 1 ? '' : 's'})
            </p>
            <span className="flex-1" />
            <button
              type="button"
              disabled={disabled}
              onClick={() => commit(choice, autoAssignPax(slots, pax.map((p) => p.id)))}
              className="text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-50"
            >
              Auto-fill
            </button>
            <button
              type="button"
              disabled={disabled || placedCount === 0}
              onClick={() => commit(choice, {})}
              className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
            >
              Clear
            </button>
          </div>

          {slots.map((slot) => {
            const picked = sharing[slot.key] ?? [];
            return (
              <div key={slot.key} className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-800">{roomLabel(slot)}</span>
                  <span className="text-[11px] text-slate-500">
                    {picked.length} pax · {slot.capacity} bed{slot.capacity === 1 ? '' : 's'}
                  </span>
                  {picked.length > 1 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                      <Users className="h-3 w-3" />
                      Shared by {picked.length}
                    </span>
                  )}
                  {picked.length === 1 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">One pax</span>}
                  {picked.length === 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Empty</span>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pax.map((p) => {
                    const on = picked.includes(p.id);
                    const inRoom = where.get(p.id);
                    const elsewhere = !on && !!inRoom;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={disabled}
                        aria-pressed={on}
                        title={elsewhere ? `In Room ${inRoom!.roomNo} — ticking moves them here` : undefined}
                        onClick={() => commit(choice, togglePaxInRoom(sharing, slot.key, p.id))}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed ${
                          on
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : elsewhere
                              ? 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {paxCaption(p)}
                        {elsewhere && <span className="ml-1 font-normal opacity-80">· Room {inRoom!.roomNo}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* 3 · Summary: every pax and their room */}
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">3 · Who is in which room</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[11px]">
              {pax.map((p) => {
                const slot = where.get(p.id);
                const mates = slot ? pax.filter((o) => o.id !== p.id && (sharing[slot.key] ?? []).includes(o.id)) : [];
                return (
                  <li key={p.id} className="flex items-center gap-2 px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{paxShort(p)}</span>
                    {slot ? (
                      <span className="text-slate-600">
                        Room {slot.roomNo} · {slot.roomTypeName}
                        <span className="text-slate-400">{mates.length ? ` — shared with ${mates.map(paxShort).join(', ')}` : ' — alone'}</span>
                      </span>
                    ) : (
                      <span className="font-medium text-amber-700">Not placed in a room</span>
                    )}
                  </li>
                );
              })}
            </ul>
            {placedCount < pax.length && (
              <p className="text-[11px] text-amber-700">
                {pax.length - placedCount} of {pax.length} pax {pax.length - placedCount === 1 ? 'has' : 'have'} no room on this night yet.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Part 1 — pre night / post night: the date and the number of nights. */
function AddNights({
  kind,
  hotels,
  // isCustomHotel, nprPerUsd, onPickHotel and onResetHotel only feed the "update hotel" card, which is hidden for now.
  defaultDate,
  disabledReason,
  onAdd,
}: {
  kind: 'pre_night' | 'post_night';
  /** The hotel line(s) the next added night will use: the one picked with Update, else the trip's own. */
  hotels: any[];
  isCustomHotel: boolean;
  nprPerUsd?: number | null;
  /**
   * The date the form starts on (yyyy-MM-dd, or '' for none): for a pre night the day before the arrival date — or before
   * the earliest pre night already in the booking / on the "To be added" list; for a post night the day after the departure
   * date — or after the last post night. It follows that list until the user picks a date of their own.
   */
  defaultDate: string;
  disabledReason: string | null;
  onPickHotel: (lines: any[]) => void;
  onResetHotel: () => void;
  onAdd: (date: string, nights: number) => void;
}) {
  const [date, setDate] = useState(defaultDate);
  // True once the user has typed / picked a date themselves; the automatic date then stops overwriting it.
  const [dateTouched, setDateTouched] = useState(false);
  const [value, setValue] = useState('1');

  useEffect(() => {
    if (!dateTouched) setDate(defaultDate);
  }, [defaultDate, dateTouched]);
  const label = KIND_LABEL[kind].toLowerCase();
  const hotelNames = Array.from(new Set(hotels.map((h) => String(h?.vendorName ?? '').trim()).filter(Boolean)));

  const dateOk = isIsoDate(date);
  const blockedReason = disabledReason ?? (!dateOk ? 'Choose a date first' : null);
  const disabled = hotels.length === 0 || !!blockedReason;
  const nights = clampNights(Number(value));
  const lastNight = dateOk && nights > 1 ? formatIsoDate(addDaysIso(date, nights - 1)) : '';

  const submit = () => {
    if (disabled) return;
    onAdd(date, nights);
    setValue('1');
    // The next night starts from the automatic date again (it moves on past the night just added).
    setDateTouched(false);
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add {label}</p>
      <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-3">
        {/* Update hotel — hidden for now (kept so it can be switched back on):
        <HotelCard
          label={label}
          hotels={hotels}
          isCustom={isCustomHotel}
          nprPerUsd={nprPerUsd}
          disabled={!!disabledReason}
          onPick={onPickHotel}
          onReset={onResetHotel}
        />
        */}
        <p className="text-xs text-slate-500">
          {hotelNames.length > 0
            ? `Add as many ${label}s as you need, each on any date, at ${hotelNames.join(', ')}. You can press Next at any time; the rooms and who shares them are set in the next step.`
            : 'There is no hotel on the trip to extend.'}
        </p>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3 items-end">
          <DateField
            id={`additional-${kind}-date`}
            label={nights > 1 ? 'First night' : 'Date'}
            value={date}
            onChange={(next) => {
              setDateTouched(true);
              setDate(next);
            }}
            disabled={hotels.length === 0 || !!disabledReason}
          />
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-600">Nights</span>
            <input
              type="number"
              min={1}
              max={MAX_EXTRA_NIGHTS}
              value={value}
              disabled={hotels.length === 0 || !!disabledReason}
              aria-label={`Number of ${label}s`}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          {lastNight && <span className="text-[11px] text-slate-500">Last night: {lastNight}</span>}
          <button
            type="button"
            disabled={disabled}
            title={blockedReason ?? undefined}
            onClick={submit}
            className="ml-auto flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3 py-2 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {label}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Part 1 — airport arrival / departure: the transport service. A transfer has no date of its own; each pax enters their flight date. */
function AddTransfer({
  kind,
  disabledReason,
  onAdd,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  disabledReason: string | null;
  onAdd: (service: AirportService) => void;
}) {
  const [service, setService] = useState<AirportService | null>(null);
  const label = KIND_LABEL[kind].toLowerCase();
  const blockedReason = disabledReason ?? (!service ? 'Choose a transport service first' : null);

  const submit = () => {
    if (blockedReason || !service) return;
    onAdd(service);
    setService(null);
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add {label}</p>
      <div className="space-y-3 rounded-xl border border-slate-200 px-4 py-3">
        <p className="text-xs text-slate-500">
          Choose the transport service. Add as many as you need. You can press Next at any time; who takes each transfer, and
          their flight number, date and time, are set in the next step.
        </p>
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-600">Transport service</p>
          <AirportServicePicker kind={kind} value={service} disabled={!!disabledReason} onPick={setService} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!!blockedReason}
            title={blockedReason ?? undefined}
            onClick={submit}
            className="ml-auto flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3 py-2 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {label}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Part 1 — other transport: where it goes (start / end of the itinerary), a transport service that is NOT an airport
 * arrival / departure one, and a date. There is no flight: who takes it is set in the next step.
 */
function AddOtherTransport({
  defaultStart,
  defaultEnd,
  disabledReason,
  onAdd,
}: {
  /** yyyy-MM-dd (or '') the date starts on when the transport goes at the start / at the end of the itinerary. */
  defaultStart: string;
  defaultEnd: string;
  disabledReason: string | null;
  onAdd: (kind: 'airport_arrival' | 'airport_departure', service: AirportService, date: string) => void;
}) {
  const [placement, setPlacement] = useState<'airport_arrival' | 'airport_departure'>('airport_arrival');
  const [service, setService] = useState<AirportService | null>(null);
  const autoDate = placement === 'airport_arrival' ? defaultStart : defaultEnd;
  const [date, setDate] = useState(autoDate);
  // True once the user has picked a date themselves; switching start / end then no longer overwrites it.
  const [dateTouched, setDateTouched] = useState(false);

  useEffect(() => {
    if (!dateTouched) setDate(autoDate);
  }, [autoDate, dateTouched]);

  const blockedReason = disabledReason ?? (!service ? 'Choose a transport service first' : !isIsoDate(date) ? 'Choose a date first' : null);

  const submit = () => {
    if (blockedReason || !service) return;
    onAdd(placement, service, date);
    setService(null);
    setDateTouched(false);
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add other transport</p>
      <div className="space-y-3 rounded-xl border border-slate-200 px-4 py-3">
        <p className="text-xs text-slate-500">
          Choose a transport service that is not an airport arrival / departure one, where it goes and its date. Add as many as you need. You can press
          Next at any time; who takes each one is set in the next step.
        </p>

        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-600">Where it goes</p>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="radiogroup" aria-label="Start or end of the itinerary">
            {(
              [
                { k: 'airport_arrival', label: 'Start of itinerary' },
                { k: 'airport_departure', label: 'End of itinerary' },
              ] as const
            ).map(({ k, label }) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={placement === k}
                disabled={!!disabledReason}
                onClick={() => setPlacement(k)}
                className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${placement === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-600">Transport service</p>
          <AirportServicePicker kind={placement} other value={service} disabled={!!disabledReason} onPick={setService} />
        </div>

        <DateField
          id="additional-other-transport-date"
          label="Date"
          value={date}
          onChange={(next) => {
            setDateTouched(true);
            setDate(next);
          }}
          disabled={!!disabledReason}
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!!blockedReason}
            title={blockedReason ?? undefined}
            onClick={submit}
            className="ml-auto flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3 py-2 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add other transport
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Part 2 ───────────────────────────────────────────────────────────────────

/** The traveller fields this window can edit. Rooms and night stays are not edited on a pax card here. */
const EDITABLE_PAX_KEYS = [
  'paxName', 'nationality', 'gender', 'dob', 'passportNo', 'passportExpiry', 'dietaryRestriction', 'maritalStatus',
  'flightDate', 'flightTime', 'flightNumber', 'departureFlightDate', 'departureFlightTime', 'departureFlightNumber',
] as const;

const normField = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

/** True when any editable field differs. Empty, null and missing all count as the same. */
function paxEdited(a: BookingPaxDetail, b: BookingPaxDetail): boolean {
  return EDITABLE_PAX_KEYS.some((k) => normField((a as any)[k]) !== normField((b as any)[k]));
}

/** What is sent for one edited pax: id + the editable fields only. The server keeps everything else as stored. */
function paxPayload(p: BookingPaxDetail): BookingPaxDetail {
  const pick = (k: (typeof EDITABLE_PAX_KEYS)[number]) => {
    const v = normField((p as any)[k]);
    return v === '' ? null : v;
  };
  return {
    id: p.id,
    label: p.label,
    paxName: p.paxName ?? '',
    // Sent only when the pax has them (a pax saved before the name was split has just `paxName`), so old data stays as it is.
    ...(p.firstName != null || p.lastName != null ? { firstName: p.firstName ?? '', lastName: (p.lastName ?? '').toUpperCase() } : {}),
    email: p.email || null,
    nationality: pick('nationality'),
    gender: (p.gender as BookingPaxDetail['gender']) ?? null,
    dob: pick('dob'),
    passportNo: pick('passportNo'),
    passportExpiry: pick('passportExpiry'),
    dietaryRestriction: pick('dietaryRestriction'),
    maritalStatus: pick('maritalStatus'),
    flightDate: pick('flightDate'),
    flightTime: pick('flightTime'),
    flightNumber: pick('flightNumber'),
    departureFlightDate: pick('departureFlightDate'),
    departureFlightTime: pick('departureFlightTime'),
    departureFlightNumber: pick('departureFlightNumber'),
    roomTypeId: p.roomTypeId ?? null,
    roomTypeName: p.roomTypeName ?? null,
  } as BookingPaxDetail;
}

/** Part 2 — the card of one addition: rooms + sharing for a night, flight details for a transport day. */
function AdditionDetails({
  item,
  hotels,
  pax,
  disabled,
  loadingRooms,
  onChange,
}: {
  item: PendingAddition;
  hotels: any[];
  pax: BookingPaxDetail[];
  disabled: boolean;
  loadingRooms: boolean;
  onChange: (next: PendingAddition) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 px-4 py-3">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-slate-400">{item.other ? <Bus className="w-3.5 h-3.5" /> : KIND_ICON[item.kind]}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{isNight(item.kind) ? KIND_LABEL[item.kind] : item.service?.name || transferLabel(item.kind, item.other)}</p>
          <p className="text-[11px] text-slate-500">
            {isNight(item.kind) ? pendingWhen(item) : `${transferLabel(item.kind, item.other)}${item.other && item.date ? ` · ${formatIsoDate(item.date)}` : ''}`}
          </p>
        </div>
      </div>

      {isNight(item.kind) ? (
        hotels.map((h, i) => (
          <HotelRoomsPicker
            key={h?._instanceKey ?? `${h?.vendorId}-${i}`}
            hotel={h}
            choice={item.choices[i] ?? defaultNightChoice(h)}
            sharing={item.sharing[i] ?? {}}
            pax={pax}
            disabled={disabled}
            loadingRooms={loadingRooms}
            onChange={(choice, sharing) =>
              onChange({
                ...item,
                choices: hotels.map((hh, j) => (j === i ? choice : (item.choices[j] ?? defaultNightChoice(hh)))),
                sharing: hotels.map((_, j) => (j === i ? sharing : (item.sharing[j] ?? {}))),
              })
            }
          />
        ))
      ) : item.other ? (
        <p className="text-[11px] text-slate-500">This booking has no pax details, so nobody is put on this transport.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500">This booking has no pax details, so one flight is saved for the whole transfer.</p>
          <FlightFields idPrefix={item.uid} flight={item.flight} disabled={disabled} onChange={(flight) => onChange({ ...item, flight })} />
        </div>
      )}
    </div>
  );
}

export function AdditionalBookingModal({
  booking,
  open,
  onClose,
}: {
  booking: Booking;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('type');
  const [returnStep, setReturnStep] = useState<ReturnStep>('type');
  const [pending, setPending] = useState<PendingAddition[]>([]);
  // The hotel picked with "Update" for the NEXT night added of each kind (null = the trip's own hotel).
  const [pickedHotels, setPickedHotels] = useState<Record<'pre_night' | 'post_night', any[] | null>>({ pre_night: null, post_night: null });
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days: any[] = useMemo(
    () => (Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : []),
    [booking.itinerarySnapshot],
  );
  const pax: BookingPaxDetail[] = useMemo(() => (Array.isArray(booking.paxDetails) ? booking.paxDetails : []), [booking.paxDetails]);
  // The pax as edited in the pax cards of part 2. Starts as the booking's own pax; the window is mounted fresh on every
  // opening, so it always starts from the live booking.
  const [editedPax, setEditedPax] = useState<BookingPaxDetail[]>(pax);
  const editedPaxIds = useMemo(() => editedPax.filter((p, i) => pax[i] && paxEdited(pax[i], p)).map((p) => p.id), [editedPax, pax]);
  const paxChanged = editedPaxIds.length > 0;
  // A pax that had a name must keep one.
  const blankNamePax = editedPax.find((p, i) => normField(pax[i]?.paxName) !== '' && normField(p.paxName) === '');
  // Every airport arrival / departure already in the booking (with who takes it and on which flight).
  const existingTransfers = useMemo(() => listExistingTransfers(days, pax, { departureDate: booking.departureDate }), [days, pax, booking.departureDate]);
  // Every pre night / post night already in the booking (read-only), shown next to the ones being added.
  const existingNights = useMemo(() => existingNightViews(days, pax, booking.departureDate), [days, pax, booking.departureDate]);
  // What was changed on those saved nights (day number → the night with its pax as edited). Empty until the user ticks,
  // unticks or moves a pax on a saved night; the saved nights themselves are never changed in the browser.
  const [nightEdits, setNightEdits] = useState<Record<number, EditableNight>>({});
  const updateExistingNight = (next: EditableNight) => setNightEdits((prev) => ({ ...prev, [next.dayNumber]: next }));
  // Deleting or editing a SAVED night / transfer is not staged: it is saved at once, as its own version of the booking
  // (see `commitNow`). So the saved nights listed here are always exactly what the booking has.
  const liveNights = existingNights;
  const nightUpdates: NightUpdatePayload[] = useMemo(() => nightUpdatePayload(liveNights, nightEdits), [liveNights, nightEdits]);
  // Same for the saved airport transfers: what was changed on them (day number → the transfer with its pax as edited).
  const [transferEdits, setTransferEdits] = useState<Record<number, EditableTransfer>>({});
  const updateExistingTransfer = (next: EditableTransfer) => setTransferEdits((prev) => ({ ...prev, [next.dayNumber]: next }));
  const liveTransfers = existingTransfers;
  const transferUpdates: TransferUpdatePayload[] = useMemo(
    () => transferUpdatePayload(liveTransfers, transferEdits, pax.map((x) => x.id)),
    [liveTransfers, transferEdits, pax],
  );
  /** The saved transfers as they stand now (with what was changed on them), for the Airport arrival / departure steps. */
  const shownTransfers: ExistingTransfer[] = useMemo(
    () => existingTransfers.map((t) => ({ ...t, paxFlights: currentTransfer(t, transferEdits).paxFlights })),
    [existingTransfers, transferEdits],
  );
  const rawPreHotels = useMemo(() => nightSourceHotels(days, 'pre_night'), [days]);
  const rawPostHotels = useMemo(() => nightSourceHotels(days, 'post_night'), [days]);

  // The room types offered for a night are the SELECTED hotel's own. A hotel line that does not carry its rate card
  // gets it from the vendor record (same rebuild the itinerary plan page uses), so its rooms can still be chosen.
  const savedNightLines = useMemo(() => existingNights.flatMap((n) => n.lines), [existingNights]);
  const vendorIdsNeedingRooms = useMemo(
    () => [...new Set([...rawPreHotels, ...rawPostHotels, ...savedNightLines].filter((h) => h?.vendorId && !hasRoomChoice(h)).map((h) => String(h.vendorId)))],
    [rawPreHotels, rawPostHotels, savedNightLines],
  );
  const vendorRoomQueries = useQueries({
    queries: vendorIdsNeedingRooms.map((id) => ({
      queryKey: ['booking-additional-hotel-rooms', id],
      enabled: open,
      staleTime: 5 * 60 * 1000,
      retry: false,
      queryFn: async () => {
        const [vendor, roomTypes] = await Promise.all([vendorApi.get(id), fetchInventoryRoomTypes().catch(() => [])]);
        return buildHotelInventoryFromVendor(vendor, roomTypes as any[]) ?? [];
      },
    })),
  });
  const roomsLoading = vendorRoomQueries.some((q) => q.isLoading);
  const inventoryByVendor = useMemo(() => {
    const m = new Map<string, any[]>();
    vendorIdsNeedingRooms.forEach((id, i) => {
      const data = vendorRoomQueries[i]?.data;
      if (Array.isArray(data) && data.length > 0) m.set(id, data);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorIdsNeedingRooms, vendorRoomQueries.map((q) => q.dataUpdatedAt).join(',')]);
  const preHotels = useMemo(() => rawPreHotels.map((h) => withVendorInventory(h, inventoryByVendor.get(String(h?.vendorId)))), [rawPreHotels, inventoryByVendor]);
  const postHotels = useMemo(() => rawPostHotels.map((h) => withVendorInventory(h, inventoryByVendor.get(String(h?.vendorId)))), [rawPostHotels, inventoryByVendor]);
  /** The hotel line(s) the NEXT night of this kind gets: the picked hotel, else the trip's own. */
  const hotelsOf = (kind: AdditionalKind) =>
    kind === 'pre_night' || kind === 'post_night' ? (pickedHotels[kind] ?? (kind === 'pre_night' ? preHotels : postHotels)) : [];
  /** The hotel line(s) of an addition that is already on the list. */
  const hotelsFor = (p: PendingAddition) => p.customHotels ?? (p.kind === 'pre_night' ? preHotels : p.kind === 'post_night' ? postHotels : []);
  const inventoriesFor = (p: PendingAddition) => hotelsFor(p).map((h) => (Array.isArray(h?.hotelInventory) ? h.hotelInventory : null));
  // Exchange rate of the trip's own hotel line, so a hotel picked with Update is priced the same way.
  const nprPerUsd = useMemo(() => {
    const n = Number([...rawPreHotels, ...rawPostHotels].find((h) => Number(h?._nprPerUsd) > 0)?._nprPerUsd);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [rawPreHotels, rawPostHotels]);

  const pendingByService = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pending) {
      if (p.service?.id) m.set(p.service.id, (m.get(p.service.id) ?? 0) + 1);
    }
    return m;
  }, [pending]);

  const reset = () => {
    setStep('type');
    setReturnStep('type');
    setPending([]);
    setEditedPax(pax);
    setNightEdits({});
    setTransferEdits({});
    setPickedHotels({ pre_night: null, post_night: null });
    setReason('');
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (next || saving) return;
    onClose();
    reset();
  };

  const usedDays = pending.reduce((sum, p) => sum + daysOf(p), 0);
  const room = MAX_PENDING - usedDays;
  const limitReason = room < 1 ? `At most ${MAX_PENDING} days can be added at once` : null;

  const addNights = (kind: 'pre_night' | 'post_night', date: string, nights: number) => {
    const hotels = hotelsOf(kind);
    if (hotels.length === 0 || room < 1 || !isIsoDate(date)) return;
    setError(null);
    // A new night starts with NOBODY in it. A booking without pax details has nobody to choose, so there the night
    // starts with the hotel's default rooms and keeps the old room picker.
    const lines = pax.length > 0 ? hotels.map((h) => startingLine(h)) : null;
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind,
        date,
        nights: Math.min(nights, room),
        customHotels: pickedHotels[kind],
        choices: lines ? lines.map((l) => l.choice) : hotels.map(defaultNightChoice),
        sharing: lines ? lines.map((l) => l.sharing) : hotels.map(() => ({})),
        flight: emptyFlight(),
        paxFlights: {},
      },
    ]);
  };

  const addAirport = (kind: 'airport_arrival' | 'airport_departure', service: AirportService) => {
    if (room < 1) return;
    setError(null);
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind,
        date: '',
        nights: 1,
        service,
        choices: [],
        sharing: [],
        flight: emptyFlight(),
        // NOBODY starts on the transfer: the user ticks the pax who take it in the next step. A pax that already has an
        // arrival flight (airport arrival) / departure flight (airport departure) saved starts with that flight once
        // ticked, so it is shown and not wiped when the transfer is saved.
        paxFlights: defaultPaxFlightsForKind(pax, kind === 'airport_arrival' ? 'arrival' : 'departure'),
      },
    ]);
  };

  const addOtherTransport = (kind: 'airport_arrival' | 'airport_departure', service: AirportService, date: string) => {
    if (room < 1 || !isIsoDate(date)) return;
    setError(null);
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind,
        date,
        nights: 1,
        service,
        other: true,
        choices: [],
        sharing: [],
        flight: emptyFlight(),
        // NOBODY starts on it: the user ticks the pax who take it in the next step. No flight is kept for other transport.
        paxFlights: defaultPaxFlights(pax.map((x) => x.id), date),
      },
    ]);
  };

  const removePending = (uid: string) => setPending((p) => p.filter((x) => x.uid !== uid));
  const updatePending = (next: PendingAddition) => setPending((p) => p.map((x) => (x.uid === next.uid ? next : x)));

  // ── Saved pre / post nights and airport transfers: delete and edit are saved AT ONCE ───────────────────────────
  // (They used to be staged until "Save", which made a deleted night disappear from this window while it stayed in the
  // booking's itinerary.) Each one is ONE request = ONE new version of the booking:
  //   Delete → removeDayNumbers: [day]
  //   Edit   → removeDayNumbers: [day] + additions: [the new version of the same night / transfer]
  // The server refuses a removal while the day has a valid voucher, a Confirmed line or a price on the invoice, and says
  // which; the saved day then simply stays as it is.
  const hasUnsavedWork = paxChanged || nightUpdates.length > 0 || transferUpdates.length > 0;

  /** Sends ONE change of a saved day, waits until the booking on the page is the saved one, then tidies this window. */
  const commitNow = async (payload: CreateAdditionalBookingPayload, what: { done: string; description: string }): Promise<boolean> => {
    if (saving) return false;
    // Day numbers move when a day is taken out, so anything typed against the old numbers cannot be kept.
    if (
      hasUnsavedWork &&
      !window.confirm('Deleting or editing a saved night / transfer is saved right away. Your unsaved pax changes on saved nights, transfers and travellers in this window will be discarded. Continue?')
    ) {
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await bookingApi.createAdditional(booking.id, { ...payload, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      // invalidateQueries resolves when the active queries (the booking itself) have been refetched.
      await queryClient.invalidateQueries({
        predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
      });
      // Everything keyed by a day number is stale now, and the travellers may have been re-synced by the server.
      setNightEdits({});
      setTransferEdits({});
      setEditedPax(Array.isArray(result.booking?.paxDetails) ? result.booking.paxDetails : pax);
      toast({
        title: `${what.done} — saved as version ${result.revision.revisionNumber}`,
        description: `${what.description} The price was not changed — amend the invoice separately if it should change.`,
      });
      return true;
    } catch (e: any) {
      const message = errMsg(e, 'Failed to save the change');
      setError(message);
      toast({ title: 'Nothing was changed', description: message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteSavedNight = (dayNumber: number) => {
    const night = existingNights.find((n) => n.dayNumber === dayNumber);
    void commitNow(
      { additions: [], removeDayNumbers: [dayNumber] },
      { done: 'Removed', description: `The ${night ? KIND_LABEL[night.kind].toLowerCase() : 'night'} was removed from the booking and its itinerary.` },
    );
  };

  /** "Save changes" of the editor: the saved night is replaced by a new version — the date, hotel and rooms as edited. */
  const applySavedNightEdit = (night: ExistingNightView, edit: SavedNightEdit) => {
    if (!isIsoDate(night.date)) return;
    // The date can be changed in the editor; fall back to the saved one if it is somehow not a valid date.
    const newDate = isIsoDate(edit.date) ? edit.date : (night.date as string);
    const dateChanged = newDate !== night.date;
    const items = buildNightItems(days, night.kind, 1, edit.choices, {
      startDate: newDate,
      sharing: edit.sharing,
      inventories: edit.hotels.map((h) => (Array.isArray(h?.hotelInventory) ? h.hotelInventory : null)),
      hotels: edit.hotels,
    });
    void commitNow(
      { additions: items.map(({ kind, day }) => ({ kind, day })), removeDayNumbers: [night.dayNumber] },
      {
        done: 'Updated',
        description: dateChanged
          ? `The ${KIND_LABEL[night.kind].toLowerCase()} of ${formatIsoDate(night.date as string)} was moved to ${formatIsoDate(newDate)} and replaced by its edited version in the booking.`
          : `The ${KIND_LABEL[night.kind].toLowerCase()} of ${formatIsoDate(night.date as string)} was replaced by its edited version in the booking.`,
      },
    );
  };

  const deleteSavedTransfer = (dayNumber: number) => {
    const transfer = existingTransfers.find((t) => t.dayNumber === dayNumber);
    void commitNow(
      { additions: [], removeDayNumbers: [dayNumber] },
      { done: 'Removed', description: `The ${transfer ? (transfer.other ? 'other transport' : KIND_LABEL[transfer.kind].toLowerCase()) : 'transfer'} was removed from the booking and its itinerary.` },
    );
  };

  /**
   * "Save changes" of the editor: the saved transfer is replaced by a new version — the transport service as edited,
   * the same pax on it and the same flights (as they stand now).
   */
  const applySavedTransfer = (transfer: ExistingTransfer, edit: SavedTransferEdit) => {
    // A transfer has no date of its own: the pax and their flights (with their flight dates) are carried over as they are.
    // Other transport keeps its date and has no flight.
    const item = transfer.other
      ? buildOtherTransportItem(transfer.kind, edit.service, { date: transfer.date, paxFlights: transfer.paxFlights, paxIds: pax.map((x) => x.id) })
      : buildAirportItem(transfer.kind, edit.service, {
          flight: transfer.flight,
          paxFlights: transfer.paxFlights,
          paxIds: pax.map((x) => x.id),
        });
    void commitNow(
      { additions: [{ kind: item.kind, day: item.day }], removeDayNumbers: [transfer.dayNumber] },
      { done: 'Updated', description: `The ${transfer.other ? 'other transport' : KIND_LABEL[transfer.kind].toLowerCase()} was changed to ${edit.service.name} in the booking.` },
    );
  };
  // A transfer made from the "Custom transport" form of a pax card. Only that pax is on it; nobody else is.
  const addCustomTransfer = (spec: CustomTransferSpec) => {
    if (room < 1) return;
    setError(null);
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind: spec.kind,
        date: '',
        nights: 1,
        service: spec.service,
        choices: [],
        sharing: [],
        flight: emptyFlight(),
        paxFlights: {
          ...defaultPaxFlightsForKind(editedPax, spec.kind === 'airport_arrival' ? 'arrival' : 'departure'),
          [spec.paxId]: { ...spec.flight, included: true },
        },
      },
    ]);
  };

  // A night made from the "Custom pre / post night" form of a pax card. Only that pax is placed in its rooms (the
  // form needs a room before it can add); nobody else is added to it.
  const addCustomNight = (spec: CustomNightSpec) => {
    if (room < spec.nights) return;
    setError(null);
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind: spec.kind,
        date: spec.date,
        nights: spec.nights,
        customHotels: spec.customHotels,
        choices: spec.choices,
        sharing: spec.sharing,
        flight: emptyFlight(),
        paxFlights: {},
      },
    ]);
  };

  const goNext = () => {
    setError(null);
    const hasPax = pax.length > 0;
    setPending((all) =>
      all.map((x) => {
        if (!isNight(x.kind)) return x;
        const hotels = hotelsFor(x);
        if (!hasPax) {
          // Nothing to choose between pax: fill in the rooms of a night added before its hotel's room types loaded.
          return { ...x, choices: hotels.map((h, i) => (x.choices[i]?.rooms.length ? x.choices[i] : defaultNightChoice(h))) };
        }
        // A night nobody has been ticked into yet is re-read from its hotel, so rooms that arrived late are there.
        // This only ever sets up EMPTY rooms: pax are never placed here, and a night with somebody in it is left alone.
        const someoneIn = x.sharing.some((line) => Object.values(line).some((ids) => ids.length > 0));
        if (someoneIn) return x;
        const lines = hotels.map((h) => startingLine(h));
        return { ...x, choices: lines.map((l) => l.choice), sharing: lines.map((l) => l.sharing) };
      }),
    );
    setReturnStep(step);
    setStep('details');
  };

  // A hotel that offers room types needs at least one room chosen on every night entry.
  const roomsMissing = pending.some(
    (p) => isNight(p.kind) && hotelsFor(p).some((h, i) => hasRoomChoice(h) && (p.choices[i]?.rooms.length ?? 0) === 0),
  );

  // A room's beds are shown but never enforced: any number of pax may share a room, so nothing blocks Save here.

  // What the user came to the pax cards to work on. Only that family is shown there, so the section of the other one
  // (pre / post night rooms ↔ airport transport) stays out of the way:
  //   Pre night / Post night            → night flow     → the night section; NO transport section
  //   Transport / Airport arrival / dep → transport flow → the transport section; NO pre / post night section
  //   anything else (the first steps)   → both, but only where there is something to show
  const transportFlow =
    returnStep === 'transport' || returnStep === 'airport_arrival' || returnStep === 'airport_departure' || returnStep === 'other_transport';
  const nightFlow = returnStep === 'pre_night' || returnStep === 'post_night';
  // Only the kind the user pressed Next on is listed in the pax cards: Pre night → pre nights, Airport arrival → arrivals.
  const onlyKind: 'pre_night' | 'post_night' | null = nightFlow ? (returnStep as 'pre_night' | 'post_night') : null;
  const onlyTransferKind: 'airport_arrival' | 'airport_departure' | null =
    returnStep === 'airport_arrival' || returnStep === 'airport_departure' ? returnStep : null;
  // Other transport is its own family: its step lists ONLY other transport, the airport steps ONLY airport transfers.
  const onlyOther: boolean | null = returnStep === 'other_transport' ? true : (onlyTransferKind || returnStep === 'transport') ? false : null;

  // What the pax cards of part 2 show depends on what is being added:
  const hasNightAdds = pending.some((p) => isNight(p.kind));
  const hasTransferAdds = pending.some((p) => !isNight(p.kind));
  // Only a real airport transfer puts a flight on the pax; other transport carries none.
  const hasAirportAdds = pending.some((p) => !isNight(p.kind) && !p.other);
  const showNights = nightFlow || (!transportFlow && (hasNightAdds || existingNights.length > 0));
  const showTransfers = transportFlow || (!nightFlow && (hasTransferAdds || existingTransfers.length > 0));

  // A transfer that has pax to choose from needs at least one of them on it.
  const noPaxOnTransferText = useMemo(() => {
    if (pax.length === 0) return null;
    const ids = pax.map((p) => p.id);
    const bad = pending.find((p) => !isNight(p.kind) && includedPaxIds(p.paxFlights, ids).length === 0);
    if (!bad) return null;
    const what = `${transferLabel(bad.kind, bad.other)}${bad.service ? ` · ${bad.service.name}` : ''}`;
    const where = bad.other ? 'Other transport' : KIND_LABEL[bad.kind];
    const outOfView = (onlyOther !== null && !!bad.other !== onlyOther) || (!!onlyTransferKind && bad.kind !== onlyTransferKind);
    // The transport section is not in the pax cards of a night flow, so say where to go instead.
    return !showTransfers || outOfView
      ? `${what}: nobody takes it yet — press Back, open ${where} and press Next to choose who takes it, or remove this ${bad.other ? 'transport' : 'transfer'} from the Additions list`
      : `${what}: tick at least one pax in their card, or remove this ${bad.other ? 'transport' : 'transfer'}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, pax, showTransfers, onlyTransferKind, onlyOther]);
  const blankNameText = blankNamePax ? `Pax ${blankNamePax.label} needs a name — the name cannot be left empty` : null;

  // A night needs at least one pax staying in it (a booking without pax details has nobody to choose, so it is exempt).
  const nobodyStaysText = useMemo(() => {
    if (pax.length === 0) return null;
    const ids = pax.map((x) => x.id);
    for (const p of pending) {
      if (!isNight(p.kind)) continue;
      const hotels = hotelsFor(p);
      for (let i = 0; i < hotels.length; i++) {
        const choice = p.choices[i] ?? defaultNightChoice(hotels[i]);
        const sharing = p.sharing[i] ?? {};
        if (!isPlaceable(hotels[i], { choice, sharing })) continue;
        if (placedCount(lineSlots(roomOptionsOf(hotels[i], choice.category), choice), sharing, ids) === 0) {
          return !showNights || (onlyKind && p.kind !== onlyKind)
            ? `${KIND_LABEL[p.kind]} · ${pendingWhen(p)}: nobody stays yet — press Back, open ${KIND_LABEL[p.kind]} and press Next to choose who stays, or remove this night from the Additions list`
            : `${KIND_LABEL[p.kind]} · ${pendingWhen(p)}: tick at least one pax in their card, or remove this night`;
        }
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, preHotels, postHotels, pax, onlyKind, showNights]);
  const blockingText = blankNameText ?? nobodyStaysText ?? noPaxOnTransferText;

  // Nothing to save until something is added, removed, or the pax of a saved night / transfer are changed.
  const nothingToSave = pending.length === 0 && nightUpdates.length === 0 && transferUpdates.length === 0;

  const save = async () => {
    if (nothingToSave || saving || roomsMissing || blockingText) return;
    setSaving(true);
    setError(null);
    try {
      // The server appends each new day at the edge of the trip in the order it receives them, so earlier
      // dates go first (a stable sort: same-date entries keep the order they were added in).
      const ordered = [...pending].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const additions = ordered.flatMap((p) =>
        isNight(p.kind)
          ? buildNightItems(days, p.kind as 'pre_night' | 'post_night', p.nights, p.choices, {
            startDate: p.date,
            sharing: p.sharing,
            inventories: inventoriesFor(p),
            hotels: p.customHotels,
          })
          : [
            p.other
              ? buildOtherTransportItem(p.kind as 'airport_arrival' | 'airport_departure', p.service!, {
                // Other transport has the date chosen when it was added and no flight.
                date: p.date,
                paxFlights: p.paxFlights,
                paxIds: pax.map((x) => x.id),
              })
              : buildAirportItem(p.kind as 'airport_arrival' | 'airport_departure', p.service!, {
                // A transfer has no date of its own: each pax keeps the flight date they entered (or none).
                flight: p.flight,
                paxFlights: p.paxFlights,
                paxIds: pax.map((x) => x.id),
              }),
          ],
      );
      if (additions.length === 0 && nightUpdates.length === 0 && transferUpdates.length === 0) throw new Error('Nothing could be added — the booking has no hotel to extend.');

      const payload: CreateAdditionalBookingPayload = {
        additions: additions.map(({ kind, day }) => ({ kind, day })),
        // Who stays in which room of the nights that were already in the booking (same version as the additions).
        ...(nightUpdates.length > 0 ? { nightUpdates } : {}),
        // Who takes the airport transfers that were already in the booking, and on which flight (same version).
        ...(transferUpdates.length > 0 ? { transferUpdates } : {}),
        // Pax edits travel in the same request, so they are saved in the same version as the additions.
        ...(paxChanged ? { paxDetails: editedPax.map(paxPayload) } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };
      const result = await bookingApi.createAdditional(booking.id, payload);
      void queryClient.invalidateQueries({
        predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
      });
      const notes = ['The price was not changed — amend the invoice separately if it should change.'];
      if (nightUpdates.length > 0) {
        notes.unshift(`Who stays was updated on ${nightUpdates.length} saved ${nightUpdates.length === 1 ? 'night' : 'nights'}.`);
      }
      if (transferUpdates.length > 0) {
        notes.unshift(`Who takes the transfer was updated on ${transferUpdates.length} saved ${transferUpdates.length === 1 ? 'transfer' : 'transfers'}.`);
      }
      if (paxChanged) notes.unshift(`Traveller details of ${editedPaxIds.length} pax were updated in the same version.`);
      if (additions.length > 0) {
        notes.push(
          isBookingLocked(booking)
            ? 'The booking is open again (Tentative): the new lines are waiting for their department on the Itinerary tab, and it is confirmed again once every line is Confirmed.'
            : 'The new lines are waiting for their department on the Itinerary tab. The booking keeps its status.',
        );
      }
      toast({
        title:
          additions.length > 0
            ? `Additional booking saved as version ${result.revision.revisionNumber}`
            : `Pax changes saved as version ${result.revision.revisionNumber}`,
        description: notes.join(' '),
      });
      onClose();
      reset();
    } catch (e: any) {
      setError(errMsg(e, 'Failed to save the additional booking'));
    } finally {
      setSaving(false);
    }
  };

  // The additions waiting to be saved. Shown at the TOP of the Pre night / Post night / Airport steps, right under the
  // ones already in the booking, so a night that was just added appears where the saved nights are listed.
  /** A pre / post night waiting to be added, written like the saved nights: the hotel, its room category and the rooms picked. */
  const pendingNightStay = (p: PendingAddition): string =>
    hotelsFor(p)
      .map((h, i) => {
        const choice = p.choices[i] ?? defaultNightChoice(h);
        const rooms = choice.rooms.length > 0 ? choice.rooms.map((r) => `${r.qty} × ${r.roomTypeName}`).join(', ') : hotelRoomsText(h);
        const category = rooms ? (choice.category ?? (h?.selectedInventoryName ? String(h.selectedInventoryName) : '')) : '';
        return [String(h?.vendorName ?? '').trim(), category, rooms].filter(Boolean).join(' · ');
      })
      .filter(Boolean)
      .join(' / ');
  /** Date title of a night waiting to be added: "12 Apr 2027", or "12 Apr 2027 → 14 Apr 2027 · 3 nights" for several nights. */
  const pendingNightTitle = (p: PendingAddition): string =>
    p.nights <= 1 ? formatIsoDate(p.date) : `${formatIsoDate(p.date)} → ${formatIsoDate(addDaysIso(p.date, p.nights - 1))} · ${p.nights} nights`;

  /**
   * The date the Pre night / Post night form starts on. Pre night: the day before the arrival date, or before the earliest
   * pre night already in the booking or on the "To be added" list. Post night: the departure date itself, or the day after the
   * last night of the latest post night in the booking / on the list. (Arrival date = booking.departureDate, departure date =
   * booking.returnDate.)
   */
  const defaultNightDate = (kind: 'pre_night' | 'post_night'): string => {
    const day = (v: unknown) => String(v ?? '').slice(0, 10);
    const spans: { date: string; nights: number }[] = [
      ...existingNights.filter((n) => n.kind === kind && isIsoDate(n.date)).map((n) => ({ date: n.date as string, nights: 1 })),
      ...pending.filter((p) => p.kind === kind && isIsoDate(p.date)).map((p) => ({ date: p.date, nights: Math.max(1, p.nights) })),
    ];
    if (kind === 'pre_night') {
      const earliest = spans.map((s) => s.date).sort()[0] ?? (isIsoDate(day(booking.departureDate)) ? day(booking.departureDate) : '');
      return earliest ? addDaysIso(earliest, -1) : '';
    }
    const latest = spans.map((s) => addDaysIso(s.date, s.nights - 1)).sort().pop();
    if (latest) return addDaysIso(latest, 1);
    // The first post night starts ON the departure date.
    return isIsoDate(day(booking.returnDate)) ? day(booking.returnDate) : '';
  };

  const pendingList =
    pending.length > 0 ? (
      <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3">
        <p className="text-xs font-semibold text-slate-800">To be added ({pending.length})</p>
        <ul className="space-y-2">
          {pending.map((p) =>
            isNight(p.kind) ? (
              <li key={p.uid} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
                <span className="mt-0.5 text-slate-400">
                  <Moon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-800">{pendingNightTitle(p)}</span>
                  <span className="block truncate text-xs text-slate-600">{pendingNightStay(p) || KIND_LABEL[p.kind]}</span>
                  <span className="block text-[11px] text-slate-400">
                    {KIND_LABEL[p.kind]}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${KIND_LABEL[p.kind]} ${pendingNightTitle(p)}`}
                  onClick={() => removePending(p.uid)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ) : (
              <li key={p.uid} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
                <span className="mt-0.5 text-slate-400">{p.other ? <Bus className="h-3.5 w-3.5" /> : KIND_ICON[p.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{p.service?.name || transferLabel(p.kind, p.other)}</span>
                  <span className="block text-[11px] text-slate-400">
                    {transferLabel(p.kind, p.other)}
                    {p.other && p.date ? ` · ${formatIsoDate(p.date)}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${transferLabel(p.kind, p.other)} ${p.service?.name ?? ''}`}
                  onClick={() => removePending(p.uid)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ),
          )}
        </ul>
      </div>
    ) : null;

  const parent = PARENT[step];
  const onDetails = step === 'details';

  return (
    <>
    <Modal
      isOpen={open && !onDetails}
      onClose={handleOpenChange}
      closeOnOutsideClick={false}
      size="lg"
      className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:p-6 [&>*]:min-w-0"
      title={STEP_TITLE[step]}
      description={
        step === 'type'
          ? `${booking.bookingNumber} ${isBookingLocked(booking) ? 'is confirmed and locked' : 'is not confirmed yet'}. An additional booking adds new days to it and is saved as a new version.`
          : 'Add as many as you need, each on its own date; they are saved when you press Save. Edit and Delete on a night or transfer that is already in the booking are saved right away.'
      }
    >
      {/* The window never grows past the screen: the steps scroll in the middle, while the error line and the
          Back / Next / Save buttons stay pinned at the bottom, always reachable. */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4">
        <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain pr-1">
        {step === 'type' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<CalendarCheck className="w-4 h-4" />}
              title="Pre booked"
              description="Pre night, post night, airport arrival / departure transport, or other transport."
              onClick={() => setStep('prebooked')}
            />
            <OptionCard
              icon={<ShoppingBag className="w-4 h-4" />}
              title="Ground sales"
              description="Not available yet."
              badge="Coming soon"
              disabled
            />
          </div>
        )}

        {step === 'prebooked' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<Moon className="w-4 h-4" />}
              title="Pre night"
              description="Extra hotel night(s) before the trip, on a date you choose."
              onClick={() => setStep('pre_night')}
            />
            <OptionCard
              icon={<Moon className="w-4 h-4" />}
              title="Post night"
              description="Extra hotel night(s) after the trip, on a date you choose."
              onClick={() => setStep('post_night')}
            />
            <OptionCard
              icon={<Bus className="w-4 h-4" />}
              title="Transport"
              description="Airport arrival or airport departure transport, added as its own day."
              onClick={() => setStep('transport')}
            />
            <OptionCard
              icon={<Bus className="w-4 h-4" />}
              title="Other transport"
              description="Any other transport service (not an airport arrival / departure one), added as its own day at the start or end of the itinerary."
              onClick={() => {
                setError(null);
                setStep('other_transport');
              }}
            />
          </div>
        )}

        {step === 'pre_night' && (
          <>
            <SavedNightsEditor
              kind="pre_night"
              nights={existingNights}
              inventoryByVendor={inventoryByVendor}
              nprPerUsd={nprPerUsd}
              disabled={saving}
              loadingRooms={roomsLoading}
              pax={editedPax}
              onDelete={deleteSavedNight}
              onApply={applySavedNightEdit}
            />
            {pendingList}
            <AddNights
              kind="pre_night"
              defaultDate={defaultNightDate('pre_night')}
              hotels={hotelsOf('pre_night')}
              isCustomHotel={!!pickedHotels.pre_night}
              nprPerUsd={nprPerUsd}
              disabledReason={limitReason}
              onPickHotel={(lines) => setPickedHotels((h) => ({ ...h, pre_night: lines }))}
              onResetHotel={() => setPickedHotels((h) => ({ ...h, pre_night: null }))}
              onAdd={(d, n) => addNights('pre_night', d, n)}
            />
          </>
        )}

        {step === 'post_night' && (
          <>
            <SavedNightsEditor
              kind="post_night"
              nights={existingNights}
              inventoryByVendor={inventoryByVendor}
              nprPerUsd={nprPerUsd}
              disabled={saving}
              loadingRooms={roomsLoading}
              pax={editedPax}
              onDelete={deleteSavedNight}
              onApply={applySavedNightEdit}
            />
            {pendingList}
            <AddNights
              kind="post_night"
              defaultDate={defaultNightDate('post_night')}
              hotels={hotelsOf('post_night')}
              isCustomHotel={!!pickedHotels.post_night}
              nprPerUsd={nprPerUsd}
              disabledReason={limitReason}
              onPickHotel={(lines) => setPickedHotels((h) => ({ ...h, post_night: lines }))}
              onResetHotel={() => setPickedHotels((h) => ({ ...h, post_night: null }))}
              onAdd={(d, n) => addNights('post_night', d, n)}
            />
          </>
        )}

        {step === 'transport' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<PlaneLanding className="w-4 h-4" />}
              title="Airport arrival"
              description="Choose the transport service. Adds a new day at the start of the itinerary."
              onClick={() => {
                setError(null);
                setStep('airport_arrival');
              }}
            />
            <OptionCard
              icon={<PlaneTakeoff className="w-4 h-4" />}
              title="Airport departure"
              description="Choose the transport service. Adds a new day at the end of the itinerary."
              onClick={() => {
                setError(null);
                setStep('airport_departure');
              }}
            />
          </div>
        )}

        {(step === 'airport_arrival' || step === 'airport_departure') && (
          <>
            {/* The transfers already in the booking come FIRST: each can be edited (date, service) or deleted. */}
            <SavedTransfersEditor
              kind={step}
              transfers={shownTransfers}
              pax={editedPax}
              disabled={saving}
              onDelete={deleteSavedTransfer}
              onApply={applySavedTransfer}
            />
            {pendingList}
            <AddTransfer key={step} kind={step} disabledReason={limitReason} onAdd={(s) => addAirport(step, s)} />
          </>
        )}

        {step === 'other_transport' && (
          <>
            {/* The other transport already in the booking comes FIRST: each can be edited (service) or deleted. */}
            <SavedTransfersEditor
              other
              transfers={shownTransfers}
              pax={editedPax}
              disabled={saving}
              onDelete={deleteSavedTransfer}
              onApply={applySavedTransfer}
            />
            {pendingList}
            <AddOtherTransport
              defaultStart={String(booking.departureDate ?? '').slice(0, 10)}
              defaultEnd={String(booking.returnDate ?? '').slice(0, 10)}
              disabledReason={limitReason}
              onAdd={addOtherTransport}
            />
          </>
        )}

        {/* Part 1 — what is waiting to be saved: on the Pre night / Post night / Airport steps it sits at the TOP, under
            the saved ones (see `pendingList`); on the other steps it stays here at the bottom. */}
        {(step === 'type' || step === 'prebooked' || step === 'transport') && pendingList}

        </div>

        {error && <p className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {parent ? (
            <button
              type="button"
              onClick={() => setStep(parent)}
              className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors"
            >
              Cancel
            </button>
          )}

          <button
            type="button"
            disabled={roomsLoading}
            title={roomsLoading ? 'Loading the rooms of the hotel…' : undefined}
            onClick={goNext}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            Next
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </Modal>

    {/* PART 2 — its own window, like Amend → Trip details: one editable card per pax, then each addition. */}
    <Modal
      isOpen={open && onDetails}
      onClose={handleOpenChange}
      closeOnOutsideClick={false}
      size="xl"
      className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:p-6 sm:max-w-6xl [&>*]:min-w-0"
      title="Additional booking — pax details"
      description="Check and edit each pax, choose which pre / post nights each pax stays (new ones and the ones already in the booking) and in which room, and which airport arrivals / departures each pax takes (new ones and the ones already in the booking) with their own flight number, date and time. Nobody is selected for you. Everything is saved together, as one version. Nothing is saved until you press Save."
    >
      <div className="flex min-h-0 min-w-0 flex-col gap-4">
        <div className="min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden overscroll-contain pr-1">
          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-slate-700">Pax details ({editedPax.length})</p>
              {paxChanged && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  {editedPaxIds.length} pax edited
                </span>
              )}
              <span className="flex-1" />
              {paxChanged && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditedPax(pax)}
                  className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                >
                  Undo pax edits
                </button>
              )}
            </div>
            {editedPax.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
                No traveller details are saved on this booking, so rooms cannot be shared between pax. Add them through Amend → Trip details.
              </p>
            ) : (
              <>
                <p className="text-[11px] text-slate-500">
                  Change anything that is wrong or missing. Travellers are not added or removed here (use Amend → Trip details for that).
                  {hasAirportAdds &&
                    ' A flight entered for an airport transfer below is saved as that pax’s arrival or departure flight and replaces the flight shown in the card.'}
                </p>
                <fieldset disabled={saving} className="min-w-0 border-0 p-0">
                  <PaxDetailsForm
                    paxList={editedPax}
                    onChange={setEditedPax}
                    hideFlights={!hasAirportAdds || transportFlow}
                    hideRoom
                    /* Pre night, post night and transport never need these, so they are not shown here. */
                    hideIdentity
                    hideDietary
                    renderPaxExtra={(p) => (
                      <>
                        {showNights && (
                          <PaxNightStays
                            pax={p}
                            allPax={editedPax}
                            nights={pending.filter((x) => isNight(x.kind))}
                            existing={liveNights}
                            existingEdits={nightEdits}
                            onExistingChange={updateExistingNight}
                            renderSavedEdit={(n, close) =>
                              !isIsoDate(n.date) ? (
                                <p className="text-[11px] text-slate-500">This night has no recorded date, so it cannot be edited here — delete it and add it again.</p>
                              ) : roomsLoading ? (
                                <p className="text-[11px] text-slate-500">Loading the room types of this hotel…</p>
                              ) : (
                                <SavedNightEditPanel
                                  /* Starts from the night as it stands now, so who was ticked in it is carried over. */
                                  night={{ ...n, baseline: currentNight(n, nightEdits) }}
                                  inventoryByVendor={inventoryByVendor}
                                  nprPerUsd={nprPerUsd}
                                  disabled={saving}
                                  pax={editedPax}
                                  onCancel={close}
                                  onApply={(edit) => {
                                    close();
                                    applySavedNightEdit(n, edit);
                                  }}
                                />
                              )
                            }
                            onlyKind={onlyKind}
                            hotelsFor={hotelsFor}
                            disabled={saving}
                            loadingRooms={roomsLoading}
                            onChange={updatePending}
                            customSlot={
                              <PaxCustomNight
                                defaultKind={onlyKind ?? 'pre_night'}
                                pax={p}
                                allPax={editedPax}
                                nights={pending.filter((x) => isNight(x.kind))}
                                hotelsFor={hotelsFor}
                                tripHotels={(k) => (k === 'pre_night' ? preHotels : postHotels)}
                                nprPerUsd={nprPerUsd}
                                daysLeft={room}
                                disabled={saving}
                                loadingRooms={roomsLoading}
                                onCreate={addCustomNight}
                                onUpdate={updatePending}
                              />
                            }
                          />
                        )}
                        {showTransfers && (
                          <PaxTransportStays
                            pax={p}
                            allPax={editedPax}
                            transfers={pending.filter((x) => !isNight(x.kind))}
                            existing={liveTransfers}
                            existingEdits={transferEdits}
                            onExistingChange={updateExistingTransfer}
                            onlyKind={onlyTransferKind}
                            onlyOther={onlyOther}
                            disabled={saving}
                            onChange={updatePending}
                            customSlot={
                              /* "Custom transport" is for airport transfers (it asks for a flight), so it is not offered on the Other transport step. */
                              onlyOther === true ? undefined : (
                                <PaxCustomTransport
                                  defaultKind={onlyTransferKind ?? 'airport_arrival'}
                                  lockKind={!!onlyTransferKind}
                                  pax={p}
                                  transfers={pending.filter((x) => !isNight(x.kind) && !x.other)}
                                  daysLeft={room}
                                  disabled={saving}
                                  onCreate={addCustomTransfer}
                                  onUpdate={updatePending}
                                />
                              )
                            }
                          />
                        )}
                      </>
                    )}
                  />
                </fieldset>
              </>
            )}
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Additions ({pending.length})</p>
            {pending.map((p) =>
              isNight(p.kind) && pax.length > 0 ? (
                <NightOverview key={p.uid} item={p} hotels={hotelsFor(p)} pax={editedPax} disabled={saving} loadingRooms={roomsLoading} onRemove={removePending} />
              ) : !isNight(p.kind) && pax.length > 0 ? (
                <TransferOverview key={p.uid} item={p} pax={editedPax} disabled={saving} onRemove={removePending} />
              ) : (
                <AdditionDetails key={p.uid} item={p} hotels={hotelsFor(p)} pax={pax} disabled={saving} loadingRooms={roomsLoading} onChange={updatePending} />
              ),
            )}
            <ExistingNightsList
              nights={liveNights.filter((n) => {
                if (onlyKind) return n.kind === onlyKind || nightIsChanged(n, nightEdits);
                const kinds = new Set(pending.filter((x) => isNight(x.kind)).map((x) => x.kind));
                return kinds.size === 0 || kinds.has(n.kind) || nightIsChanged(n, nightEdits);
              })}
              pax={editedPax}
              edits={nightEdits}
            />
            <ExistingTransfersList
              transfers={liveTransfers.filter((t) => {
                const changed = transferIsChanged(t, transferEdits, pax.map((x) => x.id));
                if (onlyTransferKind) return (t.kind === onlyTransferKind && !t.other) || changed;
                if (onlyOther === true) return !!t.other || changed;
                if (nightFlow) return changed;
                // The Transport step (both airport kinds) does not list other transport unless it was changed.
                if (onlyOther === false && t.other) return changed;
                const kinds = new Set(pending.filter((x) => !isNight(x.kind)).map((x) => `${x.kind}|${x.other ? 'other' : 'airport'}`));
                return kinds.size === 0 || kinds.has(`${t.kind}|${t.other ? 'other' : 'airport'}`) || changed;
              })}
              pax={editedPax}
              edits={transferEdits}
            />
            {nothingToSave && (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
                Nothing has been added, changed or removed yet. Tick a pax on a night or a transfer in their card, use “Custom pre / post night” or “Custom transport”, or press Back and add a pre night, post night or transfer — there is nothing to save until you do. (Edit and Delete of saved ones are already saved when you use them.)
              </p>
            )}
          </section>

          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={2000}
            placeholder="Reason (optional) — shown in the version history"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-slate-400"
          />
        </div>

        {blockingText && <p className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{blockingText}.</p>}
        {error && <p className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setStep(returnStep)}
            disabled={saving}
            className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors disabled:opacity-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            disabled={nothingToSave || saving || roomsMissing || !!blockingText}
            title={blockingText ?? (roomsMissing ? 'Choose at least one room type for every night' : (nothingToSave ? 'Add a pre night, post night or transfer, or change who stays on a saved night, first' : undefined))}
            onClick={save}
            className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {pending.length === 0 ? 'Save night changes' : paxChanged ? 'Save additions & pax edits' : 'Save'}
          </button>
        </div>
      </div>
    </Modal>
    </>
  );
}
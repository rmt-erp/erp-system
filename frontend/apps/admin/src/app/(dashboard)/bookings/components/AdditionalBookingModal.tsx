'use client';

import React, { useMemo, useState } from 'react';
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
import { HotelCard } from './AdditionalHotelPicker';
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
  changeNightCategory,
  defaultNightChoice,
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
  overCapacityRooms,
  paxRoomMap,
  pruneSharing,
  renameRoomType,
  roomOptionsOf,
  togglePaxInRoom,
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
import { isPlaceable, lineSlots, placedCount, startingLine } from '@/lib/booking-night-pax';

// ─────────────────────────────────────────────────────────────────────────────
// "Additional booking" on a LOCKED booking.
//
// PART 1 — what and when
//   Pre booked ─┬─ Pre night   → hotel (automatic, "Update" to search another) → ANY date + number of nights → "Add"
//               ├─ Post night  → same as pre night
//               │   Nights already in the booking are listed by DATE, each with Edit (hotel, room inventory, room types)
//               │   and Delete (see SavedNIghtsEditor.tsx). Edit puts a NEW version of the night on "To be added" and
//               │   marks the saved one "to be removed"; Delete marks it "to be removed". Undo until Save. The save sends
//               │   `removeDayNumbers` with the additions, so it is still ONE version.
//               │   Add as many as needed; "Next" is always open.
//               └─ Transport ─┬─ Airport arrival   → its own step (arrival only)
//                             └─ Airport departure → its own step (departure only)
//                             The step shows, at the TOP, every transfer of that kind already in the booking, each with
//                             Edit (date, transport service) and Delete (see SavedTransfersEditor.tsx). Edit puts a NEW
//                             version of the transfer on "To be added" (same pax, same flights) and marks the saved one
//                             "to be removed"; Delete marks it "to be removed". Undo until Save. Below that: "To be added",
//                             then the form to add a transfer (transport service + date). "Next" opens the pax window,
//                             where each pax ticks the transfers they take (saved or new) and enters their flight.
//   Ground sales (not available yet)
//   Every "Add" only puts the addition on the "To be added" list. "Next" opens part 2.
//
// PART 2 — its own window (like Amend → Trip details): one EDITABLE card per pax, then the details of each addition
//   Pax cards  → every pax of the booking in its own card, details editable. Nobody is added or removed here
//                (that stays in Amend → Trip details). Edits are saved together with the additions.
//                The bottom of each card lists every pre night / post night being added, with a tick for whether THIS
//                pax stays. Opening a night shows the hotel's room inventory: the first pax picks a room type, the next
//                pax can "share with Pax 1" until the room is full (see PaxNightStays.tsx).
//                The pre / post nights ALREADY in the booking are listed there too, with the pax who were saved in them
//                ticked; ticking / unticking a pax or choosing another of the night's booked rooms is saved as an update of
//                that night (the hotel, the booked rooms and the price do not change).
//                Nobody starts in a night: each pax ticks it, then opens the hotel → room inventory → room types and picks one,
//                or "Share room with Pax 1" (a room another pax opened and that still has a free bed). The pre / post nights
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

type Step = 'type' | 'prebooked' | 'pre_night' | 'post_night' | 'transport' | 'airport_arrival' | 'airport_departure' | 'details';

/** Where the pax window was opened from: the step the user pressed Next on. */
type ReturnStep = Step;

const MAX_PENDING = 30;

/** One thing waiting to be saved. A night entry covers `nights` consecutive nights starting on `date`. */
interface PendingAddition {
  uid: string;
  kind: AdditionalKind;
  /** yyyy-MM-dd — the (first) night, or the day of the transfer. */
  date: string;
  /** Number of nights (always 1 for transport). */
  nights: number;
  /** Transport only. */
  service?: AirportService;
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
    onChange(next, pruneSharing(slotsOf(hotel, next), nextSharing));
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
  const full = (slot: RoomSlot) => (sharing[slot.key] ?? []).length >= slot.capacity;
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
            const over = picked.length > slot.capacity;
            const isFull = full(slot);
            return (
              <div key={slot.key} className={`space-y-1.5 rounded-lg border p-2 ${over ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/70'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-800">{roomLabel(slot)}</span>
                  <span className="text-[11px] text-slate-500">
                    {picked.length}/{slot.capacity} pax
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
                    const blocked = !on && isFull;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={disabled || blocked}
                        aria-pressed={on}
                        title={
                          blocked
                            ? `${roomLabel(slot)} is full (${slot.capacity} pax)`
                            : elsewhere
                              ? `In Room ${inRoom!.roomNo} — ticking moves them here`
                              : undefined
                        }
                        onClick={() => commit(choice, togglePaxInRoom(sharing, slot.key, p.id))}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed ${
                          on
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : blocked
                              ? 'border-slate-200 bg-slate-100 text-slate-300'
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
                {over && (
                  <p className="text-[11px] text-red-700">
                    {picked.length} pax are in this room but a {slot.roomTypeName} holds {slot.capacity}. Move someone or add a room.
                  </p>
                )}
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
  isCustomHotel,
  nprPerUsd,
  disabledReason,
  onPickHotel,
  onResetHotel,
  onAdd,
}: {
  kind: 'pre_night' | 'post_night';
  /** The hotel line(s) the next added night will use: the one picked with Update, else the trip's own. */
  hotels: any[];
  isCustomHotel: boolean;
  nprPerUsd?: number | null;
  disabledReason: string | null;
  onPickHotel: (lines: any[]) => void;
  onResetHotel: () => void;
  onAdd: (date: string, nights: number) => void;
}) {
  const [date, setDate] = useState('');
  const [value, setValue] = useState('1');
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
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add {label}</p>
      <div className="rounded-xl border border-slate-200 px-4 py-3 space-y-3">
        <HotelCard
          label={label}
          hotels={hotels}
          isCustom={isCustomHotel}
          nprPerUsd={nprPerUsd}
          disabled={!!disabledReason}
          onPick={onPickHotel}
          onReset={onResetHotel}
        />
        <p className="text-xs text-slate-500">
          {hotelNames.length > 0
            ? `Add as many ${label}s as you need, each on any date, at ${hotelNames.join(', ')}. You can press Next at any time; the rooms and who shares them are set in the next step.`
            : 'Choose a hotel with Update first — there is no hotel on the trip to extend.'}
        </p>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3 items-end">
          <DateField
            id={`additional-${kind}-date`}
            label={nights > 1 ? 'First night' : 'Date'}
            value={date}
            onChange={setDate}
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

/** Part 1 — airport arrival / departure: the transport service and the date of the transfer. */
function AddTransfer({
  kind,
  disabledReason,
  onAdd,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  disabledReason: string | null;
  onAdd: (date: string, service: AirportService) => void;
}) {
  const [date, setDate] = useState('');
  const [service, setService] = useState<AirportService | null>(null);
  const label = KIND_LABEL[kind].toLowerCase();
  const dateOk = isIsoDate(date);
  const blockedReason = disabledReason ?? (!service ? 'Choose a transport service first' : !dateOk ? 'Choose a date first' : null);

  const submit = () => {
    if (blockedReason || !service) return;
    onAdd(date, service);
    // The service stays selected, so several transfers with the same service only need a new date.
    setDate('');
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Add {label}</p>
      <div className="space-y-3 rounded-xl border border-slate-200 px-4 py-3">
        <p className="text-xs text-slate-500">
          Choose the transport service and the date of the transfer. Add as many as you need. You can press Next at any time; who takes each transfer, and
          their flight number, date and time, are set in the next step.
        </p>
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-600">Transport service</p>
          <AirportServicePicker kind={kind} value={service} disabled={!!disabledReason} onPick={setService} />
        </div>
        <div className="max-w-xs">
          <DateField id={`additional-${kind}-date`} label="Date of the transfer" value={date} disabled={!!disabledReason} onChange={setDate} />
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
        <span className="mt-0.5 text-slate-400">{KIND_ICON[item.kind]}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{KIND_LABEL[item.kind]}</p>
          <p className="text-[11px] text-slate-500">
            {pendingWhen(item)}
            {item.service ? ` · ${item.service.name}` : ''}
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
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500">This booking has no pax details, so one flight is saved for the whole transfer.</p>
          <FlightFields idPrefix={item.uid} flight={item.flight} disabled={disabled} hideDate onChange={(flight) => onChange({ ...item, flight: { ...flight, date: item.date } })} />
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
  // Saved nights that will be removed when Save is pressed (deleted, or replaced by an edited version), and, for an
  // edited one, the uid of its new version on the "To be added" list (day number → uid).
  const [removedDays, setRemovedDays] = useState<number[]>([]);
  const [replacedBy, setReplacedBy] = useState<Record<number, string>>({});
  // The saved nights that stay: these are what the pax cards list and what "who stays" updates are sent for.
  const liveNights = useMemo(() => existingNights.filter((n) => !removedDays.includes(n.dayNumber)), [existingNights, removedDays]);
  const nightUpdates: NightUpdatePayload[] = useMemo(() => nightUpdatePayload(liveNights, nightEdits), [liveNights, nightEdits]);
  // Same for the saved airport transfers: what was changed on them (day number → the transfer with its pax as edited).
  // Day numbers are unique across nights and transfers, so `removedDays` / `replacedBy` above serve both.
  const [transferEdits, setTransferEdits] = useState<Record<number, EditableTransfer>>({});
  const updateExistingTransfer = (next: EditableTransfer) => setTransferEdits((prev) => ({ ...prev, [next.dayNumber]: next }));
  const liveTransfers = useMemo(() => existingTransfers.filter((t) => !removedDays.includes(t.dayNumber)), [existingTransfers, removedDays]);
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
    setRemovedDays([]);
    setReplacedBy({});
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

  const addAirport = (kind: 'airport_arrival' | 'airport_departure', date: string, service: AirportService) => {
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
        choices: [],
        sharing: [],
        flight: emptyFlight(date),
        // NOBODY starts on the transfer: the user ticks the pax who take it in the next step. A pax that already has an
        // arrival flight (airport arrival) / departure flight (airport departure) saved starts with that flight once
        // ticked, so it is shown and not wiped when the transfer is saved.
        paxFlights: defaultPaxFlightsForKind(pax, kind === 'airport_arrival' ? 'arrival' : 'departure', date),
      },
    ]);
  };

  // Taking an edited night's new version off the list brings the saved night back (nothing was changed yet).
  const removePending = (uid: string) => {
    setPending((p) => p.filter((x) => x.uid !== uid));
    const day = Object.entries(replacedBy).find(([, u]) => u === uid)?.[0];
    if (day !== undefined) {
      setReplacedBy(({ [Number(day)]: _gone, ...rest }) => rest);
      setRemovedDays((l) => l.filter((n) => n !== Number(day)));
    }
  };
  const updatePending = (next: PendingAddition) => setPending((p) => p.map((x) => (x.uid === next.uid ? next : x)));

  // ── Saved pre / post nights: delete, undo, edit ───────────────────────────
  const deleteSavedNight = (dayNumber: number) => {
    setError(null);
    setRemovedDays((l) => (l.includes(dayNumber) ? l : [...l, dayNumber]));
    setNightEdits(({ [dayNumber]: _gone, ...rest }) => rest);
  };
  /** Undo a delete, or undo an edit (the edited version leaves the "To be added" list). */
  const restoreSavedNight = (dayNumber: number) => {
    const uid = replacedBy[dayNumber];
    if (uid) setPending((p) => p.filter((x) => x.uid !== uid));
    setReplacedBy(({ [dayNumber]: _gone, ...rest }) => rest);
    setRemovedDays((l) => l.filter((n) => n !== dayNumber));
  };
  /** "Apply" of the editor: the saved night is replaced by a new version — same date, the hotel / rooms as edited. */
  const applySavedNightEdit = (night: ExistingNightView, edit: SavedNightEdit) => {
    if (!isIsoDate(night.date)) return;
    if (room < 1) {
      toast({ title: 'Too many additions', description: `At most ${MAX_PENDING} days can be added at once.` });
      return;
    }
    setError(null);
    const uid = nextUid();
    setPending((p) => [
      ...p,
      {
        uid,
        kind: night.kind,
        date: night.date as string,
        nights: 1,
        customHotels: edit.hotels,
        choices: edit.choices,
        sharing: edit.sharing,
        flight: emptyFlight(),
        paxFlights: {},
      },
    ]);
    setReplacedBy((r) => ({ ...r, [night.dayNumber]: uid }));
    setRemovedDays((l) => (l.includes(night.dayNumber) ? l : [...l, night.dayNumber]));
    setNightEdits(({ [night.dayNumber]: _gone, ...rest }) => rest);
  };

  // ── Saved airport transfers: delete, undo, edit (Airport arrival / Airport departure steps) ──
  const deleteSavedTransfer = (dayNumber: number) => {
    setError(null);
    setRemovedDays((l) => (l.includes(dayNumber) ? l : [...l, dayNumber]));
    setTransferEdits(({ [dayNumber]: _gone, ...rest }) => rest);
  };
  /** Undo a delete, or undo an edit (the edited version leaves the "To be added" list). */
  const restoreSavedTransfer = (dayNumber: number) => {
    const uid = replacedBy[dayNumber];
    if (uid) setPending((p) => p.filter((x) => x.uid !== uid));
    setReplacedBy(({ [dayNumber]: _gone, ...rest }) => rest);
    setRemovedDays((l) => l.filter((n) => n !== dayNumber));
  };
  /**
   * "Apply" of the editor: the saved transfer is replaced by a new version — the date and transport service as edited,
   * the same pax on it and the same flights (as they stand now, including what was ticked / typed in the pax cards).
   */
  const applySavedTransfer = (transfer: ExistingTransfer, edit: SavedTransferEdit) => {
    if (!isIsoDate(edit.date)) return;
    if (room < 1) {
      toast({ title: 'Too many additions', description: `At most ${MAX_PENDING} days can be added at once.` });
      return;
    }
    setError(null);
    const uid = nextUid();
    // A flight that had no date of its own takes the date of the transfer.
    const paxFlights: PaxFlights = Object.fromEntries(
      Object.entries(transfer.paxFlights).map(([id, f]) => [id, f.included && !isIsoDate(f.date) ? { ...f, date: edit.date } : f]),
    );
    setPending((p) => [
      ...p,
      {
        uid,
        kind: transfer.kind,
        date: edit.date,
        nights: 1,
        service: edit.service,
        choices: [],
        sharing: [],
        flight: { ...transfer.flight, date: transfer.flight.date || edit.date },
        paxFlights,
      },
    ]);
    setReplacedBy((r) => ({ ...r, [transfer.dayNumber]: uid }));
    setRemovedDays((l) => (l.includes(transfer.dayNumber) ? l : [...l, transfer.dayNumber]));
    setTransferEdits(({ [transfer.dayNumber]: _gone, ...rest }) => rest);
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
        date: spec.date,
        nights: 1,
        service: spec.service,
        choices: [],
        sharing: [],
        flight: emptyFlight(spec.date),
        paxFlights: {
          ...defaultPaxFlightsForKind(editedPax, spec.kind === 'airport_arrival' ? 'arrival' : 'departure', spec.date),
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

  // A room can never hold more pax than it has beds.
  const overCapacityText = useMemo(() => {
    for (const p of pending) {
      if (!isNight(p.kind)) continue;
      const hotels = hotelsFor(p);
      for (let i = 0; i < hotels.length; i++) {
        const bad = overCapacityRooms(slotsOf(hotels[i], p.choices[i] ?? defaultNightChoice(hotels[i])), p.sharing[i] ?? {});
        if (bad.length) return `${KIND_LABEL[p.kind]} · ${hotels[i]?.vendorName ?? 'Hotel'}: Room ${bad[0].roomNo} (${bad[0].roomTypeName}) has more pax than beds`;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, preHotels, postHotels]);

  // What the user came to the pax cards to work on. Only that family is shown there, so the section of the other one
  // (pre / post night rooms ↔ airport transport) stays out of the way:
  //   Pre night / Post night            → night flow     → the night section; NO transport section
  //   Transport / Airport arrival / dep → transport flow → the transport section; NO pre / post night section
  //   anything else (the first steps)   → both, but only where there is something to show
  const transportFlow = returnStep === 'transport' || returnStep === 'airport_arrival' || returnStep === 'airport_departure';
  const nightFlow = returnStep === 'pre_night' || returnStep === 'post_night';
  // Only the kind the user pressed Next on is listed in the pax cards: Pre night → pre nights, Airport arrival → arrivals.
  const onlyKind: 'pre_night' | 'post_night' | null = nightFlow ? (returnStep as 'pre_night' | 'post_night') : null;
  const onlyTransferKind: 'airport_arrival' | 'airport_departure' | null =
    returnStep === 'airport_arrival' || returnStep === 'airport_departure' ? returnStep : null;

  // What the pax cards of part 2 show depends on what is being added:
  const hasNightAdds = pending.some((p) => isNight(p.kind));
  const hasTransferAdds = pending.some((p) => !isNight(p.kind));
  const showNights = nightFlow || (!transportFlow && (hasNightAdds || existingNights.length > 0));
  const showTransfers = transportFlow || (!nightFlow && (hasTransferAdds || existingTransfers.length > 0));

  // A transfer that has pax to choose from needs at least one of them on it.
  const noPaxOnTransferText = useMemo(() => {
    if (pax.length === 0) return null;
    const ids = pax.map((p) => p.id);
    const bad = pending.find((p) => !isNight(p.kind) && includedPaxIds(p.paxFlights, ids).length === 0);
    if (!bad) return null;
    const what = `${KIND_LABEL[bad.kind]} · ${formatIsoDate(bad.date)}${bad.service ? ` · ${bad.service.name}` : ''}`;
    // The transport section is not in the pax cards of a night flow, so say where to go instead.
    return !showTransfers || (onlyTransferKind && bad.kind !== onlyTransferKind)
      ? `${what}: nobody takes it yet — press Back, open ${KIND_LABEL[bad.kind]} and press Next to choose who takes it, or remove this transfer from the Additions list`
      : `${what}: tick at least one pax in their card, or remove this transfer`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, pax, showTransfers, onlyTransferKind]);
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
  const blockingText = blankNameText ?? nobodyStaysText ?? overCapacityText ?? noPaxOnTransferText;

  // Nothing to save until something is added, removed, or the pax of a saved night / transfer are changed.
  const nothingToSave = pending.length === 0 && nightUpdates.length === 0 && transferUpdates.length === 0 && removedDays.length === 0;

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
            buildAirportItem(p.kind as 'airport_arrival' | 'airport_departure', p.service!, {
              date: p.date,
              flight: { ...p.flight, date: p.date },
              // Each pax keeps the flight date they entered; a flight with no date takes the date of the transfer.
              paxFlights: Object.fromEntries(Object.entries(p.paxFlights).map(([id, f]) => [id, { ...f, date: isIsoDate(f.date) ? f.date : p.date }])),
              paxIds: pax.map((x) => x.id),
            }),
          ],
      );
      if (additions.length === 0 && nightUpdates.length === 0 && transferUpdates.length === 0 && removedDays.length === 0) throw new Error('Nothing could be added — the booking has no hotel to extend.');

      const payload: CreateAdditionalBookingPayload = {
        additions: additions.map(({ kind, day }) => ({ kind, day })),
        // Saved pre / post nights and airport transfers that are deleted or replaced by an edited version (same version as the additions).
        ...(removedDays.length > 0 ? { removeDayNumbers: removedDays } : {}),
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
      if (removedDays.length > 0) {
        const nightsGone = existingNights.filter((n) => removedDays.includes(n.dayNumber)).length;
        const transfersGone = existingTransfers.filter((t) => removedDays.includes(t.dayNumber)).length;
        const parts = [
          nightsGone > 0 ? `${nightsGone} saved ${nightsGone === 1 ? 'night was' : 'nights were'}` : '',
          transfersGone > 0 ? `${transfersGone} saved ${transfersGone === 1 ? 'transfer was' : 'transfers were'}` : '',
        ].filter(Boolean);
        notes.unshift(`${parts.join(' and ')} ${additions.length > 0 ? 'replaced or removed' : 'removed'}.`);
      }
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
            : nightUpdates.length === 0 && transferUpdates.length === 0 && removedDays.length > 0
              ? `Removed — saved as version ${result.revision.revisionNumber}`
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
                    {Object.values(replacedBy).includes(p.uid) && <span className="font-medium text-amber-700"> · edited night — replaces the saved one when you save</span>}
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
                <span className="mt-0.5 text-slate-400">{KIND_ICON[p.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-800">{formatIsoDate(p.date)}</span>
                  <span className="block truncate text-xs text-slate-600">{p.service?.name || KIND_LABEL[p.kind]}</span>
                  <span className="block text-[11px] text-slate-400">
                    {KIND_LABEL[p.kind]}
                    {Object.values(replacedBy).includes(p.uid) && <span className="font-medium text-amber-700"> · edited transfer — replaces the saved one when you save</span>}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${KIND_LABEL[p.kind]} ${formatIsoDate(p.date)}`}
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
      size="lg"
      className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:p-6 [&>*]:min-w-0"
      title={STEP_TITLE[step]}
      description={
        step === 'type'
          ? `${booking.bookingNumber} ${isBookingLocked(booking) ? 'is confirmed and locked' : 'is not confirmed yet'}. An additional booking adds new days to it and is saved as a new version.`
          : 'Add as many as you need, each on its own date. You can press Next at any time. Nothing is saved yet.'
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
              description="Pre night, post night, or airport arrival / departure transport."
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
              description="Airport arrival or airport departure transport on a date you choose, added as its own day."
              onClick={() => setStep('transport')}
            />
          </div>
        )}

        {step === 'pre_night' && (
          <>
            <SavedNightsEditor
              kind="pre_night"
              nights={existingNights}
              removed={removedDays}
              replaced={Object.keys(replacedBy).map(Number)}
              inventoryByVendor={inventoryByVendor}
              nprPerUsd={nprPerUsd}
              disabled={saving}
              loadingRooms={roomsLoading}
              onDelete={deleteSavedNight}
              onRestore={restoreSavedNight}
              onApply={applySavedNightEdit}
            />
            {pendingList}
            <AddNights
              kind="pre_night"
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
              removed={removedDays}
              replaced={Object.keys(replacedBy).map(Number)}
              inventoryByVendor={inventoryByVendor}
              nprPerUsd={nprPerUsd}
              disabled={saving}
              loadingRooms={roomsLoading}
              onDelete={deleteSavedNight}
              onRestore={restoreSavedNight}
              onApply={applySavedNightEdit}
            />
            {pendingList}
            <AddNights
              kind="post_night"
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
              description="Choose the transport service and date. Adds a new day at the start of the itinerary."
              onClick={() => {
                setError(null);
                setStep('airport_arrival');
              }}
            />
            <OptionCard
              icon={<PlaneTakeoff className="w-4 h-4" />}
              title="Airport departure"
              description="Choose the transport service and date. Adds a new day at the end of the itinerary."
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
              removed={removedDays}
              replaced={Object.keys(replacedBy).map(Number)}
              disabled={saving}
              onDelete={deleteSavedTransfer}
              onRestore={restoreSavedTransfer}
              onApply={applySavedTransfer}
            />
            {pendingList}
            <AddTransfer key={step} kind={step} disabledReason={limitReason} onAdd={(d, s) => addAirport(step, d, s)} />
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
                  {pending.some((p) => !isNight(p.kind)) &&
                    ' A flight entered for an airport transfer below is saved as that pax’s arrival or departure flight and replaces the flight shown in the card.'}
                </p>
                <fieldset disabled={saving} className="min-w-0 border-0 p-0">
                  <PaxDetailsForm
                    paxList={editedPax}
                    onChange={setEditedPax}
                    hideFlights={!hasTransferAdds || transportFlow}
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
                            disabled={saving}
                            onChange={updatePending}
                            customSlot={
                              <PaxCustomTransport
                                defaultKind={onlyTransferKind ?? 'airport_arrival'}
                                lockKind={!!onlyTransferKind}
                                pax={p}
                                transfers={pending.filter((x) => !isNight(x.kind))}
                                daysLeft={room}
                                disabled={saving}
                                onCreate={addCustomTransfer}
                                onUpdate={updatePending}
                              />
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
            {removedDays.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3">
                <p className="text-xs font-semibold text-slate-800">Saved nights to be removed ({removedDays.length})</p>
                <ul className="space-y-1">
                  {existingNights
                    .filter((n) => removedDays.includes(n.dayNumber))
                    .map((n) => (
                      <li key={n.dayNumber} className="flex items-center gap-2 text-xs text-slate-700">
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{KIND_LABEL[n.kind]}</span>
                          <span className="text-slate-500"> · {n.date ? formatIsoDate(n.date) : 'Date not recorded'}</span>
                          {n.hotels.length > 0 && <span className="text-slate-500"> · {n.hotels.map((h) => h.name).join(', ')}</span>}
                          <span className="text-amber-700">{replacedBy[n.dayNumber] ? ' · replaced by its edited version' : ' · deleted'}</span>
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => restoreSavedNight(n.dayNumber)}
                          className="shrink-0 text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                        >
                          {replacedBy[n.dayNumber] ? 'Undo edit' : 'Undo'}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}
            {existingTransfers.some((t) => removedDays.includes(t.dayNumber)) && (
              <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3">
                <p className="text-xs font-semibold text-slate-800">
                  Saved transfers to be removed ({existingTransfers.filter((t) => removedDays.includes(t.dayNumber)).length})
                </p>
                <ul className="space-y-1">
                  {existingTransfers
                    .filter((t) => removedDays.includes(t.dayNumber))
                    .map((t) => (
                      <li key={t.dayNumber} className="flex items-center gap-2 text-xs text-slate-700">
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{KIND_LABEL[t.kind]}</span>
                          <span className="text-slate-500"> · {t.date ? formatIsoDate(t.date) : 'Date not recorded'}</span>
                          <span className="text-slate-500"> · {t.service.name}</span>
                          <span className="text-amber-700">{replacedBy[t.dayNumber] ? ' · replaced by its edited version' : ' · deleted'}</span>
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => restoreSavedTransfer(t.dayNumber)}
                          className="shrink-0 text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                        >
                          {replacedBy[t.dayNumber] ? 'Undo edit' : 'Undo'}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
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
                if (onlyTransferKind) return t.kind === onlyTransferKind || changed;
                if (nightFlow) return changed;
                const kinds = new Set(pending.filter((x) => !isNight(x.kind)).map((x) => x.kind));
                return kinds.size === 0 || kinds.has(t.kind) || changed;
              })}
              pax={editedPax}
              edits={transferEdits}
            />
            {nothingToSave && (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
                Nothing has been added, changed or removed yet. Tick a pax on a night or a transfer in their card, use “Custom pre / post night” or “Custom transport”, or press Back and add, edit or delete a pre night, post night or transfer — there is nothing to save until you do.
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
            title={blockingText ?? (roomsMissing ? 'Choose at least one room type for every night' : (nothingToSave ? 'Add a pre night, post night or transfer, change who stays on a saved night, or delete a saved night, first' : undefined))}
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
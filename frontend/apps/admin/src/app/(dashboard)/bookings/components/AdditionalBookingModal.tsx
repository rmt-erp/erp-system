'use client';

import React, { useMemo, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  CalendarCheck,
  CalendarDays,
  Copy,
  Loader2,
  Moon,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Search,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { bookingApi, type Booking, type BookingPaxDetail } from '@/lib/api/bookingApi';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/hooks/use-toast';
import { MAX_EXTRA_NIGHTS, clampNights } from '@/lib/booking-nights';
import { paxArrivalFlight, paxDepartureFlight, paxFlightLegHasDetails, type PaxFlightLeg } from '@/lib/booking-pax';
import { vendorApi } from '@/lib/api/vendorApi';
import { buildHotelInventoryFromVendor } from '@/app/(dashboard)/itinerary/components/PriceVerify';
import { fetchInventoryRoomTypes } from '@/app/(dashboard)/itinerary/plan/[id]/components/planHelpers';
import {
  KIND_LABEL,
  MAX_ROOMS_PER_TYPE,
  addDaysIso,
  applyFlightToAll,
  autoAssignPax,
  buildAirportItem,
  buildNightItems,
  changeNightCategory,
  defaultNightChoice,
  defaultPaxFlightsForKind,
  emptyFlight,
  expandRooms,
  fetchAirportServices,
  formatIsoDate,
  hasRoomChoice,
  hotelCategories,
  hotelRoomsText,
  includedPaxIds,
  isIsoDate,
  listExistingAdditions,
  nightSourceHotels,
  overCapacityRooms,
  paxFlightOf,
  paxRoomMap,
  paxWithoutFlightNumber,
  pruneSharing,
  renameRoomType,
  roomOptionsOf,
  setPaxFlight,
  togglePaxInRoom,
  withVendorInventory,
  type AdditionalKind,
  type AirportService,
  type FlightInfo,
  type NightHotelChoice,
  type PaxFlightEntry,
  type PaxFlights,
  type PaxSharing,
  type RoomSlot,
} from '@/lib/booking-additional';

// ─────────────────────────────────────────────────────────────────────────────
// "Additional booking" on a LOCKED booking.
//
// PART 1 — what and when
//   Pre booked ─┬─ Pre night   → pick ANY date + number of nights → "Add pre night"
//               ├─ Post night  → pick ANY date + number of nights → "Add post night"
//               └─ Transport ─┬─ Airport arrival   → pick ANY date + a transport service → "Add"
//                             └─ Airport departure → pick ANY date + a transport service → "Add"
//   Ground sales (not available yet)
//   Every "Add" only puts the addition on the "To be added" list. "Next" opens part 2.
//
// PART 2 — pax details (read only) and the details of each addition
//   Night      → number of rooms, room type (the selected hotel's own), and for EACH room which pax sleep in it
//   Transport  → for EACH pax: whether they take the transfer, and their own flight number, flight date and
//                flight time (24 hour). Pax can share a flight or fly different ones. A booking with no pax
//                details falls back to one flight for the whole transfer.
//   Only "Save" is offered here. It sends the whole list in ONE request, which becomes ONE new version of the
//   booking (POST /bookings/:id/revisions/additional). The server puts each new day in its place and renumbers
//   the rest.
// ─────────────────────────────────────────────────────────────────────────────

type Step = 'type' | 'prebooked' | 'pre_night' | 'post_night' | 'transport' | 'airport_arrival' | 'airport_departure' | 'details';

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

/** "Already in this booking" — what the itinerary has of this kind. */
function ExistingList({ kind, items }: { kind: AdditionalKind; items: ReturnType<typeof listExistingAdditions>[AdditionalKind] }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700">Already in this booking</p>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
          No {KIND_LABEL[kind].toLowerCase()} has been added to this booking yet.
        </p>
      ) : (
        <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100">
          {items.map((it) => (
            <li key={it.dayNumber} className="flex items-start gap-2.5 px-4 py-2.5">
              <span className="mt-0.5 text-slate-400">{KIND_ICON[kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">Day {it.dayNumber}</span>
                <span className="block text-xs text-slate-600 truncate">{it.title}</span>
                {it.detail && <span className="block text-[11px] text-slate-400 truncate">{it.detail}</span>}
                {it.rooms?.map((r) => (
                  <span key={r} className="block text-[11px] text-slate-500 truncate">
                    {r}
                  </span>
                ))}
                {it.flights?.map((f) => (
                  <span key={f} className="block text-[11px] text-slate-500 truncate">
                    {f}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const selectClass =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400';

/** Any date — no minimum, no maximum. */
function DateField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="block space-y-1">
      <span className="text-[11px] font-medium text-slate-600">{label}</span>
      <span className="relative block">
        <CalendarDays className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          id={id}
          type="date"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400"
        />
      </span>
    </label>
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
  disabledReason,
  onAdd,
}: {
  kind: 'pre_night' | 'post_night';
  /** The hotel line(s) of the trip stay that this night extends. */
  hotels: any[];
  disabledReason: string | null;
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
        <p className="text-xs text-slate-500">
          {hotelNames.length > 0
            ? `Extends the stay at ${hotelNames.join(', ')}. Pick any date for the ${label}; the rooms and who shares them are set in the next step.`
            : kind === 'pre_night'
              ? 'The first day of the trip has no hotel, so there is no stay to extend.'
              : 'None of the trip days has a hotel, so there is no stay to extend.'}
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

/** Part 1 — airport arrival / departure: the date and the matching transport service. */
function AirportStep({
  kind,
  existing,
  pendingByService,
  disabledReason,
  onAdd,
}: {
  kind: 'airport_arrival' | 'airport_departure';
  existing: ReturnType<typeof listExistingAdditions>[AdditionalKind];
  pendingByService: Map<string, number>;
  disabledReason: string | null;
  onAdd: (date: string, service: AirportService) => void;
}) {
  const [search, setSearch] = useState('');
  const [date, setDate] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['booking-additional-airport-services', kind],
    queryFn: () => fetchAirportServices(kind),
    staleTime: 5 * 60 * 1000,
  });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q));
  }, [data, search]);

  const dateOk = isIsoDate(date);
  const blockedReason = disabledReason ?? (!dateOk ? 'Choose a date first' : null);

  return (
    <div className="space-y-4">
      <ExistingList kind={kind} items={existing} />

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">Date of the {kind === 'airport_arrival' ? 'airport arrival' : 'airport departure'}</p>
        <div className="max-w-xs">
          <DateField id={`additional-${kind}-date`} label="Date" value={date} onChange={setDate} />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">
          Transport services with “{kind === 'airport_arrival' ? 'airport arrival' : 'airport departure'}” in the name
        </p>
        <p className="text-[11px] text-slate-400">
          Adding one puts it in a new day {kind === 'airport_arrival' ? 'at the start of' : 'at the end of'} the itinerary,
          named “Transport-{KIND_LABEL[kind]}”. Which pax take it, and each pax’s flight, are set on the next step.
        </p>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search these services"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-slate-400"
          />
        </div>

        <div className="max-h-[30vh] overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
          {isLoading && (
            <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading transport services…
            </div>
          )}
          {isError && (
            <div className="px-4 py-6 text-center text-xs text-red-600">
              Could not load the transport services.{' '}
              <button type="button" onClick={() => refetch()} className="font-semibold underline">
                Try again
              </button>
            </div>
          )}
          {!isLoading && !isError && shown.length === 0 && (
            <p className="px-4 py-6 text-center text-xs text-slate-400">
              {(data ?? []).length === 0
                ? `No transport service has “${kind === 'airport_arrival' ? 'airport arrival' : 'airport departure'}” in its name.`
                : 'No service matches your search.'}
            </p>
          )}
          {shown.map((s) => {
            const count = pendingByService.get(s.id) ?? 0;
            return (
              <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-800 truncate">{s.name}</span>
                  {s.code && <span className="block text-[11px] text-slate-400">{s.code}</span>}
                </span>
                {count > 0 && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">{count} to be added</span>
                )}
                <button
                  type="button"
                  disabled={!!blockedReason}
                  title={blockedReason ?? undefined}
                  onClick={() => onAdd(date, s)}
                  className="flex items-center gap-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg px-2.5 py-1.5 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Part 2 ───────────────────────────────────────────────────────────────────

/** Every pax of the booking, read only. */
function PaxDetailsReadOnly({ pax }: { pax: BookingPaxDetail[] }) {
  if (pax.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
        No traveller details are saved on this booking, so rooms cannot be shared between pax. Add them through Amend → Trip details.
      </p>
    );
  }
  const cell = (v: string | null | undefined) => (v && String(v).trim() ? String(v) : '—');
  // One flight of a pax: number on top, date · time below ("—" when nothing is entered).
  const flightCell = (leg: PaxFlightLeg) => {
    if (!paxFlightLegHasDetails(leg)) return '—';
    const when = [leg.date ? formatIsoDate(leg.date) : '', leg.time].filter(Boolean).join(' · ');
    return (
      <div className="leading-tight">
        <div className="font-medium text-slate-800">{leg.number || '—'}</div>
        {when && <div className="text-[10px] text-slate-500">{when}</div>}
      </div>
    );
  };
  const fields: [string, (p: BookingPaxDetail) => React.ReactNode][] = [
    ['Name', (p) => cell(p.paxName)],
    ['Gender', (p) => <span className="capitalize">{cell(p.gender)}</span>],
    ['Nationality', (p) => cell(p.nationality)],
    ['Date of birth', (p) => cell(p.dob)],
    ['Passport no.', (p) => cell(p.passportNo)],
    ['Passport expiry', (p) => cell(p.passportExpiry)],
    ['Dietary', (p) => cell(p.dietaryRestriction)],
    ['Arrival flight', (p) => flightCell(paxArrivalFlight(p))],
    ['Departure flight', (p) => flightCell(paxDepartureFlight(p))],
  ];
  return (
    <>
    {/* Small screens: one card per pax, nothing to scroll sideways */}
    <div className="space-y-2 lg:hidden">
      {pax.map((p) => (
        <div key={p.id} className="rounded-xl border border-slate-200 p-3">
          <p className="mb-2 text-xs font-semibold text-slate-800">Pax {p.label}</p>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
            {fields.map(([label, get]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="break-words text-slate-700">{get(p)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
    {/* Large screens: the table, scrolling inside its own box if it is still too wide */}
    <div className="hidden max-w-full overflow-x-auto rounded-xl border border-slate-200 lg:block">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Pax</th>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Gender</th>
            <th className="px-3 py-2">Nationality</th>
            <th className="px-3 py-2">Date of birth</th>
            <th className="px-3 py-2">Passport no.</th>
            <th className="px-3 py-2">Passport expiry</th>
            <th className="px-3 py-2">Dietary</th>
            <th className="px-3 py-2">Arrival flight</th>
            <th className="px-3 py-2">Departure flight</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-700">
          {pax.map((p) => (
            <tr key={p.id}>
              <td className="px-3 py-2 font-semibold text-slate-800">Pax {p.label}</td>
              <td className="px-3 py-2">{cell(p.paxName)}</td>
              <td className="px-3 py-2 capitalize">{cell(p.gender)}</td>
              <td className="px-3 py-2">{cell(p.nationality)}</td>
              <td className="px-3 py-2">{cell(p.dob)}</td>
              <td className="px-3 py-2">{cell(p.passportNo)}</td>
              <td className="px-3 py-2">{cell(p.passportExpiry)}</td>
              <td className="px-3 py-2">{cell(p.dietaryRestriction)}</td>
              <td className="px-3 py-2">{flightCell(paxArrivalFlight(p))}</td>
              <td className="px-3 py-2">{flightCell(paxDepartureFlight(p))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/** "HH:mm" → { hh, mm } ("" / "" when empty or not a valid 24 hour time). */
function splitTime(t: string): { hh: string; mm: string } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  return m ? { hh: m[1], mm: m[2] } : { hh: '', mm: '' };
}

/** Flight number, flight date and 24 hour flight time of a transport day. */
function FlightFields({
  idPrefix,
  flight,
  disabled,
  onChange,
}: {
  idPrefix: string;
  flight: FlightInfo;
  disabled: boolean;
  onChange: (next: FlightInfo) => void;
}) {
  const { hh, mm } = splitTime(flight.time);
  // Picking one of hour / minute while the other is empty fills the other with 00, so a complete time is always kept.
  const setHour = (v: string) => onChange({ ...flight, time: v ? `${v}:${mm || '00'}` : '' });
  const setMinute = (v: string) => onChange({ ...flight, time: v ? `${hh || '00'}:${v}` : '' });

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end">
      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-slate-600">Flight number</span>
        <input
          value={flight.number}
          disabled={disabled}
          maxLength={20}
          placeholder="e.g. QR 647"
          onChange={(e) => onChange({ ...flight, number: e.target.value.toUpperCase() })}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
        />
      </label>
      <DateField
        id={`${idPrefix}-flight-date`}
        label="Flight date"
        value={flight.date}
        disabled={disabled}
        onChange={(date) => onChange({ ...flight, date })}
      />
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-slate-600">Flight time (24 hour)</span>
        <div className="flex items-center gap-1">
          <select aria-label="Flight time hour" value={hh} disabled={disabled} onChange={(e) => setHour(e.target.value)} className={`${selectClass} w-[4.5rem]`}>
            <option value="">HH</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <span className="font-bold text-slate-500">:</span>
          <select aria-label="Flight time minute" value={mm} disabled={disabled} onChange={(e) => setMinute(e.target.value)} className={`${selectClass} w-[4.5rem]`}>
            <option value="">MM</option>
            {MINUTES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

/**
 * Airport transfer: which pax take it and, for EACH of them, their own flight number, flight date and flight time.
 * Pax 2 can fly a different flight from Pax 1 (or the same one — "Use for all pax" copies a flight to everyone).
 */
function PaxFlightsEditor({
  item,
  pax,
  disabled,
  onChange,
}: {
  item: PendingAddition;
  pax: BookingPaxDetail[];
  disabled: boolean;
  onChange: (next: PaxFlights) => void;
}) {
  const ids = pax.map((p) => p.id);
  const flights = item.paxFlights;
  const on = includedPaxIds(flights, ids);
  const missingNumber = paxWithoutFlightNumber(flights, ids);
  const allOn = on.length === pax.length;
  const setAllIncluded = (included: boolean) =>
    onChange(Object.fromEntries(ids.map((id) => [id, { ...paxFlightOf(flights, id, item.date), included }])));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Assign pax to their {item.kind === 'airport_departure' ? 'departure' : 'arrival'} flights ({on.length}/{pax.length} pax on this transfer)
        </p>
        <span className="flex-1" />
        <button
          type="button"
          disabled={disabled || allOn}
          onClick={() => setAllIncluded(true)}
          className="text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
        >
          Select all
        </button>
        <button
          type="button"
          disabled={disabled || on.length === 0}
          onClick={() => setAllIncluded(false)}
          className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
        >
          Clear
        </button>
      </div>

      {pax.map((p) => {
        const entry = paxFlightOf(flights, p.id, item.date);
        const patch = (next: Partial<PaxFlightEntry>) => onChange(setPaxFlight(flights, p.id, { ...entry, ...next }));
        return (
          <div
            key={p.id}
            className={`space-y-2 rounded-lg border p-2.5 ${entry.included ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200 bg-white opacity-70'}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={entry.included}
                  disabled={disabled}
                  onChange={(e) => patch({ included: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span className="truncate">{paxCaption(p)}</span>
              </label>
              {!entry.included && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">Not on this transfer</span>}
              {entry.included && pax.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  title="Give every pax on this transfer this same flight number, date and time"
                  onClick={() => onChange(applyFlightToAll(flights, ids, entry))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" />
                  Use for all pax
                </button>
              )}
            </div>
            <FlightFields
              idPrefix={`${item.uid}-${p.id}`}
              flight={entry}
              disabled={disabled || !entry.included}
              onChange={(f) => patch({ number: f.number, date: f.date, time: f.time })}
            />
          </div>
        );
      })}

      {on.length === 0 && <p className="text-[11px] text-red-700">Select at least one pax for this transfer.</p>}
      {on.length > 0 && missingNumber.length > 0 && (
        <p className="text-[11px] text-amber-700">
          No flight number yet for {missingNumber.length} of {on.length} pax — you can still save and add it later.
        </p>
      )}
    </div>
  );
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
      ) : pax.length > 0 ? (
        <PaxFlightsEditor item={item} pax={pax} disabled={disabled} onChange={(paxFlights) => onChange({ ...item, paxFlights })} />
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
  const [returnStep, setReturnStep] = useState<Step>('type');
  const [pending, setPending] = useState<PendingAddition[]>([]);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days: any[] = useMemo(
    () => (Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : []),
    [booking.itinerarySnapshot],
  );
  const pax: BookingPaxDetail[] = useMemo(() => (Array.isArray(booking.paxDetails) ? booking.paxDetails : []), [booking.paxDetails]);
  const existing = useMemo(() => listExistingAdditions(days, pax), [days, pax]);
  const rawPreHotels = useMemo(() => nightSourceHotels(days, 'pre_night'), [days]);
  const rawPostHotels = useMemo(() => nightSourceHotels(days, 'post_night'), [days]);

  // The room types offered for a night are the SELECTED hotel's own. A hotel line that does not carry its rate card
  // gets it from the vendor record (same rebuild the itinerary plan page uses), so its rooms can still be chosen.
  const vendorIdsNeedingRooms = useMemo(
    () => [...new Set([...rawPreHotels, ...rawPostHotels].filter((h) => h?.vendorId && !hasRoomChoice(h)).map((h) => String(h.vendorId)))],
    [rawPreHotels, rawPostHotels],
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
  const hotelsOf = (kind: AdditionalKind) => (kind === 'pre_night' ? preHotels : kind === 'post_night' ? postHotels : []);
  const inventoriesOf = (kind: AdditionalKind) => hotelsOf(kind).map((h) => (Array.isArray(h?.hotelInventory) ? h.hotelInventory : null));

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
    setPending((p) => [
      ...p,
      {
        uid: nextUid(),
        kind,
        date,
        nights: Math.min(nights, room),
        choices: hotels.map(defaultNightChoice),
        sharing: hotels.map(() => ({})),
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
        // Every pax starts on the transfer, flying on the date of the transfer; each flight is set in the next step.
        // A pax that already has an arrival flight (airport arrival) / departure flight (airport departure) saved
        // starts with that flight, so it is shown here and not wiped when the transfer is saved.
        paxFlights: defaultPaxFlightsForKind(pax, kind === 'airport_arrival' ? 'arrival' : 'departure', date),
      },
    ]);
  };

  const removePending = (uid: string) => setPending((p) => p.filter((x) => x.uid !== uid));
  const updatePending = (next: PendingAddition) => setPending((p) => p.map((x) => (x.uid === next.uid ? next : x)));

  const goNext = () => {
    if (pending.length === 0) return;
    setError(null);
    // Night entries added before a hotel's room types finished loading get their rooms filled in now.
    setPending((all) =>
      all.map((x) =>
        isNight(x.kind)
          ? { ...x, choices: hotelsOf(x.kind).map((h, i) => (x.choices[i]?.rooms.length ? x.choices[i] : defaultNightChoice(h))) }
          : x,
      ),
    );
    setReturnStep(step);
    setStep('details');
  };

  // A hotel that offers room types needs at least one room chosen on every night entry.
  const roomsMissing = pending.some(
    (p) => isNight(p.kind) && hotelsOf(p.kind).some((h, i) => hasRoomChoice(h) && (p.choices[i]?.rooms.length ?? 0) === 0),
  );

  // A room can never hold more pax than it has beds.
  const overCapacityText = useMemo(() => {
    for (const p of pending) {
      if (!isNight(p.kind)) continue;
      const hotels = hotelsOf(p.kind);
      for (let i = 0; i < hotels.length; i++) {
        const bad = overCapacityRooms(slotsOf(hotels[i], p.choices[i] ?? defaultNightChoice(hotels[i])), p.sharing[i] ?? {});
        if (bad.length) return `${KIND_LABEL[p.kind]} · ${hotels[i]?.vendorName ?? 'Hotel'}: Room ${bad[0].roomNo} (${bad[0].roomTypeName}) has more pax than beds`;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, preHotels, postHotels]);

  // A transfer that has pax to choose from needs at least one of them on it.
  const noPaxOnTransferText = useMemo(() => {
    if (pax.length === 0) return null;
    const ids = pax.map((p) => p.id);
    const bad = pending.find((p) => !isNight(p.kind) && includedPaxIds(p.paxFlights, ids).length === 0);
    return bad ? `${KIND_LABEL[bad.kind]} · ${bad.service?.name ?? 'Transport'}: select at least one pax for this transfer` : null;
  }, [pending, pax]);
  const blockingText = overCapacityText ?? noPaxOnTransferText;

  const save = async () => {
    if (pending.length === 0 || saving || roomsMissing || blockingText) return;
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
            inventories: inventoriesOf(p.kind),
          })
          : [
            buildAirportItem(p.kind as 'airport_arrival' | 'airport_departure', p.service!, {
              date: p.date,
              flight: p.flight,
              paxFlights: p.paxFlights,
              paxIds: pax.map((x) => x.id),
            }),
          ],
      );
      if (additions.length === 0) throw new Error('Nothing could be added — the booking has no hotel to extend.');

      const result = await bookingApi.createAdditional(booking.id, {
        additions: additions.map(({ kind, day }) => ({ kind, day })),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      void queryClient.invalidateQueries({
        predicate: (q) => ['booking', 'bookings', 'booking-revisions'].includes(String(q.queryKey?.[0])),
      });
      const notes = ['The price was not changed — amend the invoice separately if it should change.'];
      notes.push('The booking is open again (Tentative): the new lines are waiting for their department on the Itinerary tab, and it is confirmed again once every line is Confirmed.');
      toast({
        title: `Additional booking saved as version ${result.revision.revisionNumber}`,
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

  const parent = step === 'details' ? returnStep : PARENT[step];
  const onDetails = step === 'details';

  return (
    <Modal
      isOpen={open}
      onClose={handleOpenChange}
      size={onDetails ? 'xl' : 'lg'}
      className={`max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:p-6 [&>*]:min-w-0 ${onDetails ? 'sm:max-w-6xl' : ''}`}
      title={STEP_TITLE[step]}
      description={
        step === 'type'
          ? `${booking.bookingNumber} is confirmed and locked. An additional booking adds new days to it and is saved as a new version.`
          : onDetails
            ? 'Check the pax, then put the pax in the rooms of each night and give each pax their flight for each transfer. Nothing is saved until you press Save.'
            : 'Pick the date of each addition, then press Next. Nothing is saved yet.'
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
            <ExistingList kind="pre_night" items={existing.pre_night} />
            <AddNights kind="pre_night" hotels={preHotels} disabledReason={limitReason} onAdd={(d, n) => addNights('pre_night', d, n)} />
          </>
        )}

        {step === 'post_night' && (
          <>
            <ExistingList kind="post_night" items={existing.post_night} />
            <AddNights kind="post_night" hotels={postHotels} disabledReason={limitReason} onAdd={(d, n) => addNights('post_night', d, n)} />
          </>
        )}

        {step === 'transport' && (
          <div className="grid gap-2.5">
            <OptionCard
              icon={<PlaneLanding className="w-4 h-4" />}
              title="Airport arrival"
              description="Adds a new day at the start of the itinerary."
              onClick={() => setStep('airport_arrival')}
            />
            <OptionCard
              icon={<PlaneTakeoff className="w-4 h-4" />}
              title="Airport departure"
              description="Adds a new day at the end of the itinerary."
              onClick={() => setStep('airport_departure')}
            />
          </div>
        )}

        {step === 'airport_arrival' && (
          <AirportStep
            kind="airport_arrival"
            existing={existing.airport_arrival}
            pendingByService={pendingByService}
            disabledReason={limitReason}
            onAdd={(d, s) => addAirport('airport_arrival', d, s)}
          />
        )}

        {step === 'airport_departure' && (
          <AirportStep
            kind="airport_departure"
            existing={existing.airport_departure}
            pendingByService={pendingByService}
            disabledReason={limitReason}
            onAdd={(d, s) => addAirport('airport_departure', d, s)}
          />
        )}

        {/* Part 1 — what is waiting to be saved */}
        {!onDetails && pending.length > 0 && (
          <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3">
            <p className="text-xs font-semibold text-slate-800">To be added ({pending.length})</p>
            <ul className="space-y-1">
              {pending.map((p) => (
                <li key={p.uid} className="flex items-center gap-2 text-xs text-slate-700">
                  <span className="text-slate-400">{KIND_ICON[p.kind]}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{KIND_LABEL[p.kind]}</span>
                    <span className="text-slate-500"> · {pendingWhen(p)}</span>
                    {p.service && <span className="text-slate-500"> · {p.service.name}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${KIND_LABEL[p.kind]}`}
                    onClick={() => removePending(p.uid)}
                    className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Part 2 — pax details, then each addition */}
        {onDetails && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Pax details ({pax.length})</p>
              <PaxDetailsReadOnly pax={pax} />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Additions ({pending.length})</p>
              {pending.map((p) => (
                <AdditionDetails key={p.uid} item={p} hotels={hotelsOf(p.kind)} pax={pax} disabled={saving} loadingRooms={roomsLoading} onChange={updatePending} />
              ))}
            </div>

            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={2000}
              placeholder="Reason (optional) — shown in the version history"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-slate-400"
            />
          </div>
        )}

        </div>

        {onDetails && blockingText && <p className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{blockingText}.</p>}
        {error && <p className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {parent ? (
            <button
              type="button"
              onClick={() => setStep(parent)}
              disabled={saving}
              className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg px-3.5 py-2 transition-colors disabled:opacity-50"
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

          {onDetails ? (
            <button
              type="button"
              disabled={pending.length === 0 || saving || roomsMissing || !!blockingText}
              title={roomsMissing ? 'Choose at least one room type for every night' : (blockingText ?? undefined)}
              onClick={save}
              className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save
            </button>
          ) : (
            <button
              type="button"
              disabled={pending.length === 0 || roomsLoading}
              title={roomsLoading ? 'Loading the rooms of the hotel…' : undefined}
              onClick={goNext}
              className="flex items-center gap-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed rounded-lg px-3.5 py-2 transition-colors"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
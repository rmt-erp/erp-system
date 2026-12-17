// ─────────────────────────────────────────────────────────────────────────────
// booking-additional — helpers for "Additional booking" on a LOCKED booking:
// pre night, post night, airport arrival and airport departure.
//
//   • Pre night / post night  → extra hotel night(s). Built with lib/booking-nights.ts, the same code the
//     New Booking and Edit pages use, so a night added here looks exactly like one added there.
//   • Airport arrival / departure → a new day that carries one transport service whose name includes
//     "airport arrival" / "airport departure" (any letter case). Every pax of the booking can be put on the
//     transfer with THEIR OWN flight number, flight date and flight time (stored as `_paxFlights` on the line).
//
// The server decides where each new day goes and renumbers the days around it
// (see backend utils/booking-additional.util.ts); the browser only builds the days.
// Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient } from '@/lib/api/client';
import { fetchServiceCategories } from '@/lib/api/serviceApi';
import { buildNightDays, clampNights, dayDateOffset, dayHotels, findStaySourceDay, hotelNamesOf } from '@/lib/booking-nights';
import { buildHotelPricing } from '@/app/(dashboard)/itinerary/components/ResolvePricing';
import { buildHotelInventoryFromVendor } from '@/app/(dashboard)/itinerary/components/PriceVerify';
import { paxFlightLeg, type PaxFlightKind } from '@/lib/booking-pax';
import type { BookingPaxDetail } from '@/lib/api/bookingApi';

export type AdditionalKind = 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure';

export interface AdditionalItem {
  kind: AdditionalKind;
  /** The new day. Its day number and marker are set by the server. */
  day: any;
}

export const KIND_LABEL: Record<AdditionalKind, string> = {
  pre_night: 'Pre night',
  post_night: 'Post night',
  airport_arrival: 'Airport arrival',
  airport_departure: 'Airport departure',
};

/**
 * "Other transport": a transport service that is NOT an airport arrival / departure one (those have their own
 * Transport step). It is saved with the same server kinds as an airport transfer — `airport_arrival` puts the day at the
 * START of the itinerary, `airport_departure` at the END — and carries `_otherTransport: true` so the modal can tell it
 * apart from a real airport transfer.
 */
export const OTHER_TRANSPORT_LABEL = 'Other transport';

/** The name of a transfer for the user: "Airport arrival" … or "Other transport · start of itinerary" / "… · end of itinerary". */
export function transferLabel(kind: 'airport_arrival' | 'airport_departure' | AdditionalKind, other?: boolean): string {
  if (!other) return KIND_LABEL[kind as AdditionalKind];
  return `${OTHER_TRANSPORT_LABEL} · ${kind === 'airport_departure' ? 'end' : 'start'} of itinerary`;
}

/** True for a day that was added as "Other transport". */
export const isOtherTransportDay = (day: any): boolean => !!day && typeof day === 'object' && day._otherTransport === true;

/** What a transport service name has to include (compared in lower case). */
const AIRPORT_PHRASE = {
  airport_arrival: 'airport arrival',
  airport_departure: 'airport departure',
} as const;

// ── Dates (any date can be chosen) ──────────────────────────────────────────
//
// The user picks the date of every addition freely. It is kept on the new day as `_additionalDate` (yyyy-MM-dd);
// for a night, each following night of the same addition is the next calendar day. The server uses it for the
// hotel check-in / check-out of the night (see backend utils/booking-additional.util.ts).

/** True for a real calendar date written yyyy-MM-dd. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** `iso` plus `n` whole days, without any timezone drift. */
export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "Mon, 12 Apr 2027" — empty string for anything that is not a date. */
export function formatIsoDate(iso: string | null | undefined): string {
  if (!isIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

// ── Who shares which room, and the flight of a transport day ────────────────

/**
 * Pax placed in each INDIVIDUAL room of a night — key = roomKey(room type, n), where n is 1..quantity of that type
 * (so "Deluxe Twin" × 2 has the keys "Deluxe Twin#1" and "Deluxe Twin#2"). Value = ids of the pax sleeping in it.
 * A pax is in one room per hotel, and the pax listed in one room are the ones who SHARE it.
 */
export type PaxSharing = Record<string, string[]>;

export const roomKey = (roomTypeName: string, index: number): string => `${roomTypeName}#${index}`;

export interface FlightInfo {
  /** e.g. "QR 647" */
  number: string;
  /** yyyy-MM-dd */
  date: string;
  /** "HH:mm", 24 hour */
  time: string;
}

export const emptyFlight = (date = ''): FlightInfo => ({ number: '', date, time: '' });

/**
 * The flight of ONE pax on an airport transfer. `included` = false means this pax does not take the transfer
 * (they are left out of the stored list). Pax on the same flight simply carry the same number / date / time.
 */
export interface PaxFlightEntry extends FlightInfo {
  included: boolean;
}

/** pax id → that pax's flight on one transfer. */
export type PaxFlights = Record<string, PaxFlightEntry>;

export const emptyPaxFlight = (date = ''): PaxFlightEntry => ({ ...emptyFlight(date), included: true });

/**
 * Nobody starts on a new transfer: every pax is listed as NOT taking it, with the date of the transfer and no flight
 * number / time yet. The user ticks the pax who take it (see setPaxOnTransfer).
 */
export function defaultPaxFlights(paxIds: string[], date = ''): PaxFlights {
  return Object.fromEntries(paxIds.map((id) => [id, { ...emptyPaxFlight(date), included: false }]));
}

/**
 * Like defaultPaxFlights, but a pax that already has a flight of this `kind` saved in the booking's pax details
 * (their arrival flight for an airport arrival, their departure flight for an airport departure) starts with it, so
 * the saved flight is shown as soon as the pax is ticked and is never wiped by saving the transfer without typing it
 * again. Nobody is ticked: a pax with no such flight starts with the date of the transfer and nothing else filled in.
 */
export function defaultPaxFlightsForKind(
  pax: Pick<
    BookingPaxDetail,
    'id' | 'flightDate' | 'flightTime' | 'flightNumber' | 'departureFlightDate' | 'departureFlightTime' | 'departureFlightNumber'
  >[],
  kind: PaxFlightKind,
  date = '',
): PaxFlights {
  return Object.fromEntries(
    pax.map((p) => {
      const leg = paxFlightLeg(p, kind);
      const entry: PaxFlightEntry = {
        number: leg.number,
        date: isIsoDate(leg.date) ? leg.date : date,
        time: isHHmm(leg.time) ? leg.time : '',
        included: false,
      };
      return [p.id, entry];
    }),
  );
}

/** The entry of a pax. A pax that has none is NOT on the transfer (nobody is put on a transfer for the user). */
export const paxFlightOf = (flights: PaxFlights | undefined, paxId: string, date = ''): PaxFlightEntry =>
  flights?.[paxId] ?? { ...emptyFlight(date), included: false };

/** The flight a pax starts with when they are put on a transfer: the flight of that kind saved on them, else the date. */
export function paxStartFlight(
  pax: Parameters<typeof defaultPaxFlightsForKind>[0][number],
  kind: 'airport_arrival' | 'airport_departure',
  date = '',
): PaxFlightEntry {
  return defaultPaxFlightsForKind([pax], kind === 'airport_arrival' ? 'arrival' : 'departure', date)[pax.id];
}

/**
 * Ticks (`on`) or unticks one pax on a transfer. Ticking keeps the flight already entered for the pax on this
 * transfer, else starts from the flight saved on the pax. Unticking keeps what was typed, so ticking again brings it
 * back, but the pax is left out of the stored list.
 */
export function setPaxOnTransfer(
  flights: PaxFlights | undefined,
  pax: Parameters<typeof defaultPaxFlightsForKind>[0][number],
  kind: 'airport_arrival' | 'airport_departure',
  date: string,
  on: boolean,
): PaxFlights {
  const current = flights?.[pax.id];
  const base = current ?? paxStartFlight(pax, kind, date);
  return { ...(flights ?? {}), [pax.id]: { ...base, included: on } };
}

/** Ids of the pax that take the transfer, in the booking's pax order. */
export function includedPaxIds(flights: PaxFlights | undefined, paxIds: string[]): string[] {
  return paxIds.filter((id) => paxFlightOf(flights, id).included);
}

/** Puts one pax's flight in place (a copy — nothing is mutated). */
export function setPaxFlight(flights: PaxFlights, paxId: string, next: PaxFlightEntry): PaxFlights {
  return { ...flights, [paxId]: next };
}

/** Gives every pax that is on the transfer the same flight (pax that are left out stay as they are). */
export function applyFlightToAll(flights: PaxFlights, paxIds: string[], source: FlightInfo): PaxFlights {
  const out: PaxFlights = { ...flights };
  for (const id of paxIds) {
    const cur = paxFlightOf(flights, id);
    if (cur.included) out[id] = { ...cur, number: source.number, date: source.date, time: source.time };
  }
  return out;
}

/** Normalised text of a flight number: single spaces, upper case ("qr  647" → "QR 647"). */
export const cleanFlightNumber = (v: string): string => v.trim().replace(/\s+/g, ' ').toUpperCase();

const isHHmm = (t: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** The flight fields of an entry that are worth storing (empty / invalid ones are left out). */
function storedFlight(f: FlightInfo): { flightNumber?: string; flightDate?: string; flightTime?: string } {
  const number = cleanFlightNumber(f.number);
  return {
    ...(number ? { flightNumber: number } : {}),
    ...(isIsoDate(f.date) ? { flightDate: f.date } : {}),
    ...(isHHmm(f.time) ? { flightTime: f.time } : {}),
  };
}

/** Pax on an airport transfer, with the flight each one takes — what `_paxFlights` holds on the transport line. */
export interface StoredPaxFlight {
  paxId: string;
  flightNumber?: string;
  flightDate?: string;
  flightTime?: string;
}

/** `_paxFlights` of a transport line: one entry per pax that takes the transfer, in the booking's pax order. */
export function buildPaxFlightList(flights: PaxFlights | undefined, paxIds: string[]): StoredPaxFlight[] {
  return includedPaxIds(flights, paxIds).map((id) => ({ paxId: id, ...storedFlight(paxFlightOf(flights, id)) }));
}

/** Pax on the transfer that have no flight number yet (a hint, never a blocker). */
export function paxWithoutFlightNumber(flights: PaxFlights | undefined, paxIds: string[]): string[] {
  return includedPaxIds(flights, paxIds).filter((id) => !cleanFlightNumber(paxFlightOf(flights, id).number));
}

/** Groups pax that fly the same flight (same number, date and time) — "QR 647 · Mon, 12 Apr 2027 · 14:30" → pax ids. */
export function groupPaxByFlight(list: StoredPaxFlight[]): { flightNumber: string; flightDate: string; flightTime: string; paxIds: string[] }[] {
  const groups = new Map<string, { flightNumber: string; flightDate: string; flightTime: string; paxIds: string[] }>();
  for (const e of list) {
    const flightNumber = e.flightNumber ?? '';
    const flightDate = e.flightDate ?? '';
    const flightTime = e.flightTime ?? '';
    const key = `${flightNumber.toLowerCase()}|${flightDate}|${flightTime}`;
    if (!groups.has(key)) groups.set(key, { flightNumber, flightDate, flightTime, paxIds: [] });
    groups.get(key)!.paxIds.push(e.paxId);
  }
  return [...groups.values()];
}

/** "QR 647 · Mon, 12 Apr 2027 · 14:30" — whatever part of a flight is known ("No flight details" when none). */
export function flightText(f: { flightNumber?: string; flightDate?: string; flightTime?: string }): string {
  const bits = [f.flightNumber, f.flightDate ? formatIsoDate(f.flightDate) : '', f.flightTime].filter(Boolean);
  return bits.length ? bits.join(' · ') : 'No flight details';
}

// ── Reading the days of the booking ─────────────────────────────────────────

/** What kind of added day this is, or null for an original day. Mirrors the server. */
export function additionalKindOfDay(day: any): AdditionalKind | null {
  if (!day || typeof day !== 'object') return null;
  if (day._nightExtension === 'pre') return 'pre_night';
  if (day._nightExtension === 'post') return 'post_night';
  if (day._airportTransfer === 'arrival') return 'airport_arrival';
  if (day._airportTransfer === 'departure') return 'airport_departure';
  return null;
}

/** The days of the trip itself (without pre / post nights and airport days). */
export function coreDays(days: any[] | null | undefined): any[] {
  return (days ?? []).filter((d) => additionalKindOfDay(d) === null);
}

export interface ExistingAddition {
  dayNumber: number;
  /**
   * yyyy-MM-dd of this night / transfer, or null when it cannot be known. Shown instead of "Day N" in the lists.
   * It is the date the user chose when the day was added (`_additionalDate`); days added on the Edit page carry no
   * such date, so for them it is worked out from the trip's departure date (day 1 = departure date).
   */
  date: string | null;
  title: string;
  /** Hotel or transport names on the day. */
  detail: string;
  /** Nights only: "Room 1 · Deluxe Twin — Pax A, Pax B" for every room that has pax placed in it. */
  rooms?: string[];
  /** Airport days only: "QR 647 · Mon, 12 Apr 2027 · 14:30 — Pax A, Pax B" for every flight that has pax on it. */
  flights?: string[];
}

const transportNamesOf = (day: any): string[] =>
  ((day?.transportSelections ?? []) as any[])
    .map((t) => String(t?.serviceName || t?.vendorName || '').trim())
    .filter(Boolean);

/** Every pre night / post night / airport day already in the itinerary, grouped by kind, in day order. */
export function listExistingAdditions(
  days: any[] | null | undefined,
  pax: { id: string; label?: string; paxName?: string | null }[] = [],
  opts?: { departureDate?: string | null },
): Record<AdditionalKind, ExistingAddition[]> {
  const departure = String(opts?.departureDate ?? '').slice(0, 10);
  const paxName = new Map(pax.map((p) => [p.id, p.paxName?.trim() || `Pax ${p.label ?? ''}`.trim()]));
  const out: Record<AdditionalKind, ExistingAddition[]> = {
    pre_night: [],
    post_night: [],
    airport_arrival: [],
    airport_departure: [],
  };
  const sorted = [...(days ?? [])].sort((a, b) => Number(a?.dayNumber) - Number(b?.dayNumber));
  for (const d of sorted) {
    const kind = additionalKindOfDay(d);
    if (!kind) continue;
    const n = Number(d.dayNumber);
    const isNight = kind === 'pre_night' || kind === 'post_night';
    const detail = isNight ? dayHotels(d).map(hotelStayText).filter(Boolean).join(' · ') : transportNamesOf(d).join(', ');
    const rooms = isNight
      ? dayHotels(d).flatMap((h: any) =>
          (Array.isArray(h?._nightRooms) ? h._nightRooms : [])
            .filter((r: any) => Array.isArray(r?.paxIds) && r.paxIds.length > 0)
            .map((r: any) => `Room ${r.roomNo} · ${r.roomTypeName} — ${r.paxIds.map((id: string) => paxName.get(id) ?? 'Pax').join(', ')}`),
        )
      : [];
    const flights = isNight
      ? []
      : ((d.transportSelections ?? []) as any[]).flatMap((t: any) => {
          const list: StoredPaxFlight[] = (Array.isArray(t?._paxFlights) ? t._paxFlights : []).filter((e: any) => e && typeof e.paxId === 'string');
          return groupPaxByFlight(list).map((g) => `${flightText(g)} — ${g.paxIds.map((id) => paxName.get(id) ?? 'Pax').join(', ')}`);
        });
    const chosen = typeof d._additionalDate === 'string' ? d._additionalDate.slice(0, 10) : '';
    const date = isIsoDate(chosen) ? chosen : isIsoDate(departure) && Number.isFinite(n) && n >= 1 ? addDaysIso(departure, dayDateOffset(d, n)) : null;
    out[kind].push({
      dayNumber: n,
      date,
      title: (typeof d.title === 'string' && d.title.trim()) || `Day ${n}`,
      detail,
      ...(rooms.length ? { rooms } : {}),
      ...(flights.length ? { flights } : {}),
    });
  }
  return out;
}

// ── Airport transfers that are ALREADY in the booking ───────────────────────

/** A saved airport arrival / departure with the pax on it, shaped like one being added (so the same rows can show both). */
export interface ExistingTransfer {
  dayNumber: number;
  kind: 'airport_arrival' | 'airport_departure';
  /** True for an "Other transport" day (a transport service that is not an airport arrival / departure one). */
  other?: boolean;
  /** yyyy-MM-dd, or null when it cannot be known (see ExistingAddition#date). */
  date: string | null;
  /** The transport service of the day (the first transport line that has one). */
  service: AirportService;
  /** EVERY pax of the booking: `included` = takes the transfer, with the flight saved for them. */
  paxFlights: PaxFlights;
  /** The flight stored on the transport line itself — the only flight a booking WITHOUT pax details has. */
  flight: FlightInfo;
}

/** Every airport arrival / departure day already in the itinerary, in day order, with who takes it and on which flight. */
export function listExistingTransfers(
  days: any[] | null | undefined,
  pax: { id: string }[] = [],
  opts?: { departureDate?: string | null },
): ExistingTransfer[] {
  const departure = String(opts?.departureDate ?? '').slice(0, 10);
  const out: ExistingTransfer[] = [];
  const sorted = [...(days ?? [])].sort((a, b) => Number(a?.dayNumber) - Number(b?.dayNumber));
  for (const d of sorted) {
    const kind = additionalKindOfDay(d);
    if (kind !== 'airport_arrival' && kind !== 'airport_departure') continue;
    const n = Number(d.dayNumber);
    const lines = (d.transportSelections ?? []) as any[];
    const line = lines.find((t) => t?.serviceId || t?.vendorId) ?? lines[0] ?? {};
    const flights: PaxFlights = Object.fromEntries(pax.map((p) => [p.id, { ...emptyFlight(), included: false }]));
    for (const t of lines) {
      for (const e of Array.isArray(t?._paxFlights) ? t._paxFlights : []) {
        if (!e || typeof e.paxId !== 'string' || !(e.paxId in flights)) continue;
        flights[e.paxId] = {
          number: typeof e.flightNumber === 'string' ? e.flightNumber : '',
          date: isIsoDate(e.flightDate) ? e.flightDate : '',
          time: isHHmm(String(e.flightTime ?? '')) ? String(e.flightTime) : '',
          included: true,
        };
      }
    }
    const chosen = typeof d._additionalDate === 'string' ? d._additionalDate.slice(0, 10) : '';
    const date = isIsoDate(chosen) ? chosen : isIsoDate(departure) && Number.isFinite(n) && n >= 1 ? addDaysIso(departure, n - 1) : null;
    out.push({
      dayNumber: n,
      kind,
      ...(isOtherTransportDay(d) ? { other: true } : {}),
      date,
      service: {
        id: String(line.serviceId ?? line.vendorId ?? ''),
        name: String(line.serviceName || line.vendorName || '').trim() || 'Transport',
        code: null,
      },
      paxFlights: flights,
      flight: {
        number: typeof line.flightNumber === 'string' ? line.flightNumber : '',
        date: isIsoDate(line.flightDate) ? line.flightDate : '',
        time: isHHmm(String(line.flightTime ?? '')) ? String(line.flightTime) : '',
      },
    });
  }
  return out;
}

// ── Pre night / post night ──────────────────────────────────────────────────

/**
 * The day whose hotel a night extends: the FIRST day of the trip for a pre night, the LAST day of the trip that
 * has a hotel for a post night. Airport days and earlier nights are skipped, so the source stays the trip itself.
 */
export function nightSourceDay(days: any[] | null | undefined, kind: 'pre_night' | 'post_night'): any | undefined {
  return findStaySourceDay(coreDays(days), kind === 'pre_night' ? 'pre' : 'post');
}

/** Hotel names a pre / post night would extend (empty when the trip has no hotel there). */
export function nightHotelNames(days: any[] | null | undefined, kind: 'pre_night' | 'post_night'): string[] {
  return hotelNamesOf(nightSourceDay(days, kind));
}

/** The hotel line(s) a pre / post night would extend — in the same order the new night's hotel lines get. */
export function nightSourceHotels(days: any[] | null | undefined, kind: 'pre_night' | 'post_night'): any[] {
  return dayHotels(nightSourceDay(days, kind));
}

// ── Rooms of a night: category · room type · number of rooms ────────────────
//
// A hotel line stores its rooms the same way the itinerary plan page does:
//   selectedInventoryName  → the room CATEGORY (the vendor's room inventory)
//   _selectedSeasonName    → the season whose rates apply
//   _assignedRoomTypes     → [{ roomTypeName, capacity, _quantity }]  (_quantity = number of rooms)
// The Stay band of the itinerary table reads exactly those fields, so a night that carries them shows its
// own "No. of Rooms" and "Room Category".

/** Most rooms of one room type a single night can carry — guards against a mistyped number. */
export const MAX_ROOMS_PER_TYPE = 50;

export interface NightRoomRow {
  roomTypeName: string;
  /** Number of rooms of this type. */
  qty: number;
}

export interface NightHotelChoice {
  /** The room category (inventory name). null when the hotel has no inventory. */
  category: string | null;
  rooms: NightRoomRow[];
}

export interface RoomTypeOption {
  roomTypeName: string;
  capacity: number;
}

const inventoryOf = (h: any): any[] => (Array.isArray(h?.hotelInventory) ? h.hotelInventory.filter((s: any) => s?.name) : []);

/** Room categories the hotel offers (its room inventories). Empty when the line carries no inventory. */
export function hotelCategories(h: any): string[] {
  return inventoryOf(h).map((s) => String(s.name));
}

/** The category a hotel line is currently on (the one chosen on the trip, else the first). */
export function hotelCategoryOf(h: any): string | null {
  const inv = inventoryOf(h);
  const chosen = h?.selectedInventoryName ? String(h.selectedInventoryName) : null;
  if (chosen && (inv.length === 0 || inv.some((s) => s.name === chosen))) return chosen;
  return inv[0]?.name ? String(inv[0].name) : null;
}

const seasonOf = (slot: any, preferred?: string | null): any => {
  const seasons: any[] = Array.isArray(slot?.seasons) ? slot.seasons : [];
  return seasons.find((x) => x?.name === preferred) ?? seasons[0];
};

/** Room types that can be chosen in `category` of this hotel line (de-duplicated, in the hotel's own order). */
export function roomTypeOptions(h: any, category: string | null): RoomTypeOption[] {
  const inv = inventoryOf(h);
  const slot = inv.find((s) => s.name === category) ?? inv[0];
  const fromSeason: any[] = seasonOf(slot, h?._selectedSeasonName)?.roomTypes ?? [];
  const raw: any[] = fromSeason.length ? fromSeason : Array.isArray(slot?.roomTypes) ? slot.roomTypes : inv.length ? [] : h?.rooms ?? [];
  const seen = new Set<string>();
  const out: RoomTypeOption[] = [];
  for (const r of raw) {
    const name = String(r?.roomTypeName ?? '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ roomTypeName: name, capacity: Math.max(1, Number(r?.capacity) || 1) });
  }
  return out;
}

const cleanQty = (q: unknown): number => {
  const n = Math.floor(Number(q));
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX_ROOMS_PER_TYPE, n)) : 1;
};

/** Rooms already chosen on a hotel line (empty when none). */
export function assignedRoomRows(h: any): NightRoomRow[] {
  const list: any[] = h?._assignedRoomTypes ?? h?._assignedRooms ?? [];
  if (!Array.isArray(list)) return [];
  const rows: NightRoomRow[] = [];
  for (const r of list) {
    const name = String(r?.roomTypeName ?? '').trim();
    if (!name || rows.some((x) => x.roomTypeName === name)) continue;
    rows.push({ roomTypeName: name, qty: cleanQty(r?._quantity) });
  }
  return rows;
}

/** One sensible room when nothing was chosen: a double (capacity 2) if the category has one, else its first type. */
function fallbackRoom(options: RoomTypeOption[]): NightRoomRow[] {
  const pick = options.find((o) => o.capacity === 2) ?? options[0];
  return pick ? [{ roomTypeName: pick.roomTypeName, qty: 1 }] : [];
}

/** What a night of this hotel starts with: the same category and rooms the trip's own stay has. */
export function defaultNightChoice(h: any): NightHotelChoice {
  const category = hotelCategoryOf(h);
  const options = roomTypeOptions(h, category);
  const rows = assignedRoomRows(h).filter((r) => options.length === 0 || options.some((o) => o.roomTypeName === r.roomTypeName));
  return { category, rooms: rows.length ? rows : fallbackRoom(options) };
}

/** Switches the category: room types the new category also has are kept, otherwise it starts with one room. */
export function changeNightCategory(h: any, choice: NightHotelChoice, category: string): NightHotelChoice {
  const options = roomTypeOptions(h, category);
  const kept = choice.rooms.filter((r) => options.some((o) => o.roomTypeName === r.roomTypeName));
  return { category, rooms: kept.length ? kept : fallbackRoom(options) };
}

/** True when the hotel line offers room types to choose from (otherwise its rooms are simply copied). */
export const hasRoomChoice = (h: any): boolean => roomTypeOptions(h, hotelCategoryOf(h)).length > 0;

/** "2 × Deluxe Twin, 1 × Single" — the rooms a hotel line carries, "" when none. */
export function hotelRoomsText(h: any): string {
  return assignedRoomRows(h)
    .map((r) => `${r.qty} × ${r.roomTypeName}`)
    .join(', ');
}

/** "Hyatt · Deluxe · 2 × Twin" — hotel, room category and rooms, for lists. */
export function hotelStayText(h: any): string {
  const rooms = hotelRoomsText(h);
  const category = rooms && h?.selectedInventoryName ? String(h.selectedInventoryName) : '';
  return [String(h?.vendorName ?? '').trim(), category, rooms].filter(Boolean).join(' · ');
}

/**
 * A copy of the hotel line carrying the chosen category and rooms, in the exact shape the itinerary plan page
 * writes (so the table, vendor emails, vouchers and later amendments all read it the same way). The room rates the
 * line carries are rebuilt for the chosen category / room types, as the plan page does when rooms change.
 * Lines without a room choice (no inventory, no room types) are returned unchanged.
 */
export function applyNightChoice(h: any, choice: NightHotelChoice | undefined): any {
  if (!choice || !hasRoomChoice(h)) return h;
  const inv = inventoryOf(h);
  const category = choice.category ?? hotelCategoryOf(h);
  const options = roomTypeOptions(h, category);
  const slot = inv.find((s) => s.name === category) ?? inv[0];

  const assigned = choice.rooms
    .filter((r) => options.some((o) => o.roomTypeName === r.roomTypeName))
    .map((r) => ({
      roomTypeName: r.roomTypeName,
      capacity: options.find((o) => o.roomTypeName === r.roomTypeName)!.capacity,
      _quantity: cleanQty(r.qty),
    }));

  const merged: any = {
    ...h,
    _assignedRoomTypes: assigned,
    _assignedRooms: assigned.map((a) => ({ ...a })),
    _roomsAutoAssigned: true,
    _usePackagePricing: false,
    // Tells the itinerary table this night has its own rooms (instead of the trip-wide room sharing).
    _nightRoomsChosen: true,
  };
  if (slot?.name) {
    merged.selectedInventoryName = String(slot.name);
    const season = seasonOf(slot, h?._selectedSeasonName);
    if (season?.name) merged._selectedSeasonName = String(season.name);
  }
  if (inv.length > 0) {
    try {
      merged._pricing = buildHotelPricing(merged, merged._nprPerUsd);
    } catch {
      /* keep the copied rates */
    }
  }
  return merged;
}

// ── Rooms of a night, one by one: which pax sleep in which room ─────────────

export interface RoomSlot {
  /** roomKey(roomTypeName, index) — the key of this room in PaxSharing. */
  key: string;
  roomTypeName: string;
  /** 1-based position among the rooms of the same type. */
  index: number;
  /** 1-based number of the room among ALL rooms of the hotel on that night ("Room 3"). */
  roomNo: number;
  /** Most pax this room holds. */
  capacity: number;
}

/**
 * The room types the SELECTED hotel offers in `category`. When the hotel line carries no rate card of its own, the
 * rooms it was booked with (`_assignedRoomTypes`) are the only choice, so the pax can still be placed in them.
 */
export function roomOptionsOf(h: any, category: string | null): RoomTypeOption[] {
  const own = roomTypeOptions(h, category);
  if (own.length > 0) return own;
  const list: any[] = h?._assignedRoomTypes ?? h?._assignedRooms ?? [];
  const seen = new Set<string>();
  const out: RoomTypeOption[] = [];
  for (const r of Array.isArray(list) ? list : []) {
    const name = String(r?.roomTypeName ?? '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ roomTypeName: name, capacity: Math.max(1, Number(r?.capacity) || 1) });
  }
  return out;
}

/** One entry per physical room: "Deluxe Twin × 2, Single × 1" → Room 1 Twin, Room 2 Twin, Room 3 Single. */
export function expandRooms(rows: NightRoomRow[], options: RoomTypeOption[]): RoomSlot[] {
  const slots: RoomSlot[] = [];
  let roomNo = 0;
  for (const r of rows) {
    const capacity = options.find((o) => o.roomTypeName === r.roomTypeName)?.capacity ?? 1;
    for (let i = 1; i <= cleanQty(r.qty); i++) {
      roomNo += 1;
      slots.push({ key: roomKey(r.roomTypeName, i), roomTypeName: r.roomTypeName, index: i, roomNo, capacity });
    }
  }
  return slots;
}

/** Keeps only the rooms that still exist, each pax once, and no empty rooms. */
export function pruneSharing(slots: RoomSlot[], sharing: PaxSharing): PaxSharing {
  const keys = new Set(slots.map((s) => s.key));
  const placed = new Set<string>();
  const out: PaxSharing = {};
  for (const slot of slots) {
    if (!keys.has(slot.key)) continue;
    const ids = (sharing[slot.key] ?? []).filter((id) => {
      if (placed.has(id)) return false; // a pax sleeps in one room only
      placed.add(id);
      return true;
    });
    if (ids.length > 0) out[slot.key] = ids;
  }
  return out;
}

/** The pax stay with their room when its room type changes. */
export function renameRoomType(sharing: PaxSharing, from: string, to: string): PaxSharing {
  const out: PaxSharing = {};
  for (const [key, ids] of Object.entries(sharing)) {
    out[key.startsWith(`${from}#`) ? `${to}#${key.slice(from.length + 1)}` : key] = ids;
  }
  return out;
}

/** Puts the pax in the room (taking them out of the room they were in), or takes them out when already there. */
export function togglePaxInRoom(sharing: PaxSharing, key: string, paxId: string): PaxSharing {
  const inThis = (sharing[key] ?? []).includes(paxId);
  const next: PaxSharing = Object.fromEntries(Object.entries(sharing).map(([k, ids]) => [k, ids.filter((id) => id !== paxId)]));
  if (!inThis) next[key] = [...(next[key] ?? []), paxId];
  return next;
}

/** Fills the rooms in order, up to each room's capacity (pax beyond the total capacity stay unplaced). */
export function autoAssignPax(slots: RoomSlot[], paxIds: string[]): PaxSharing {
  const out: PaxSharing = {};
  let i = 0;
  for (const slot of slots) {
    const ids = paxIds.slice(i, i + slot.capacity);
    if (ids.length === 0) break;
    out[slot.key] = ids;
    i += ids.length;
  }
  return out;
}

/** Rooms that hold more pax than they have beds. */
export function overCapacityRooms(slots: RoomSlot[], sharing: PaxSharing): RoomSlot[] {
  return slots.filter((s) => (sharing[s.key] ?? []).length > s.capacity);
}

/** pax id → the room that pax sleeps in. */
export function paxRoomMap(slots: RoomSlot[], sharing: PaxSharing): Map<string, RoomSlot> {
  const m = new Map<string, RoomSlot>();
  for (const slot of slots) for (const id of sharing[slot.key] ?? []) if (!m.has(id)) m.set(id, slot);
  return m;
}

/** The vendor's own rate card, used only when the hotel line on the trip does not carry its room types. */
export function withVendorInventory(h: any, inventory: any[] | null | undefined): any {
  if (!h || !inventory || inventory.length === 0) return h;
  if (roomTypeOptions(h, hotelCategoryOf(h)).length > 0) return h;
  return { ...h, hotelInventory: inventory };
}

/**
 * The room-by-room list a night stores on its hotel line (`_nightRooms`): one entry per physical room, numbered
 * 1..N across the hotel, with the pax ids sleeping in it. `_nightRoomSharing` (pax per room type) is kept too, for
 * anything that still reads the older shape.
 */
function nightRoomsOf(h: any, sharing: PaxSharing | undefined): { rooms: { roomNo: number; roomTypeName: string; paxIds: string[] }[]; byType: { roomTypeName: string; paxIds: string[] }[] } {
  const rows = assignedRoomRows(h);
  const options = roomOptionsOf(h, hotelCategoryOf(h));
  const slots = expandRooms(rows, options);
  const clean = pruneSharing(slots, sharing ?? {});
  const rooms = slots.map((s) => ({ roomNo: s.roomNo, roomTypeName: s.roomTypeName, paxIds: clean[s.key] ?? [] }));
  const byType = new Map<string, string[]>();
  for (const r of rooms) if (r.paxIds.length) byType.set(r.roomTypeName, [...(byType.get(r.roomTypeName) ?? []), ...r.paxIds]);
  return { rooms, byType: [...byType.entries()].map(([roomTypeName, paxIds]) => ({ roomTypeName, paxIds })) };
}

/**
 * A hotel line for `vendor` (the full vendor record from GET /vendors/:id), in the shape the itinerary plan page
 * writes when a hotel is added to a day: the vendor's own rate card as `hotelInventory`, its first room category and
 * season selected, and no rooms assigned yet (the night picks its own rooms). Used by "Update hotel" on a night.
 * A hotel with no room rates gets an empty rate card, so the night is saved without room choices.
 */
export function buildHotelLineFromVendor(vendor: any, inventoryRoomTypes: any[], nprPerUsd?: number | null): any {
  const hotelInventory: any[] = buildHotelInventoryFromVendor(vendor, inventoryRoomTypes) ?? [];
  const first = hotelInventory[0];
  const rooms = (first?.roomTypes ?? []).map((rt: any) => ({
    roomTypeName: rt.roomTypeName,
    capacity: rt.capacity,
    nettPayable: 0,
    fitPrice: 0,
    gitPrice: 0,
  }));
  const line: any = {
    vendorId: String(vendor.id),
    vendorName: String(vendor.name ?? ''),
    _instanceKey: instanceKey(),
    rooms,
    hotelInventory,
    selectedInventoryName: first?.name ?? null,
    _selectedSeasonName: first?.seasons?.[0]?.name ?? null,
    _assignedRoomTypes: [],
    _assignedRooms: [],
    _roomsAutoAssigned: false,
    packages: [],
    _assignedPackages: [],
    currency: 'USD',
    agentId: null,
    agentName: null,
    agentPricing: vendor.agentPricing ?? null,
    vendorCurrency: vendor.currency ?? 'NPR',
    isTrekkingLodge: vendor.isTrekkingLodge ?? false,
    partnerGroupId: vendor.partnerGroupId ?? null,
    partnerGroupName: vendor.partnerGroupName ?? null,
    _vendorMealExtras: (vendor.mealExtraServices ?? []).filter((m: any) => m?.name?.trim()),
    _selectedMealExtraIds: [] as string[],
  };
  if (nprPerUsd && Number.isFinite(nprPerUsd)) line._nprPerUsd = nprPerUsd;
  try {
    line._pricing = buildHotelPricing(line, line._nprPerUsd);
  } catch {
    line._pricing = { type: 'hotel', roomPrices: {} };
  }
  return line;
}

/**
 * `nights` new night days (one item each). Empty when there is no hotel to extend.
 * `choices` is one entry per hotel line of the source day (same order as nightSourceHotels): the category and
 * rooms each new night carries. Without it the nights keep a plain copy of the trip's hotel line(s).
 * `opts.startDate` (yyyy-MM-dd) is the date of the first night; every following night is the next day.
 * `opts.sharing` is one entry per hotel line: which pax sleep in each individual room.
 * `opts.inventories` is one entry per hotel line: the vendor's rate card, for a hotel line that carries none.
 * `opts.hotels` replaces the trip's hotel line(s) with the hotel(s) the user picked (see buildHotelLineFromVendor).
 */
export function buildNightItems(
  days: any[] | null | undefined,
  kind: 'pre_night' | 'post_night',
  nights: number,
  choices?: (NightHotelChoice | undefined)[],
  opts?: {
    startDate?: string | null;
    sharing?: (PaxSharing | undefined)[];
    inventories?: (any[] | null | undefined)[];
    /** Hotel line(s) picked with "Update hotel" — used instead of the trip's own hotel line(s). */
    hotels?: any[] | null;
  },
): AdditionalItem[] {
  const tripSource = nightSourceDay(days, kind);
  const source = opts?.hotels?.length ? { ...(tripSource ?? {}), hotelSelections: opts.hotels } : tripSource;
  return buildNightDays(source, kind === 'pre_night' ? 'pre' : 'post', clampNights(nights)).map((day: any, index: number) => {
    if (choices?.length) {
      day.hotelSelections = (day.hotelSelections ?? []).map((h0: any, i: number) => {
        const h = withVendorInventory(h0, opts?.inventories?.[i]);
        const applied = applyNightChoice(h, choices[i]);
        const { rooms, byType } = nightRoomsOf(applied, opts?.sharing?.[i]);
        return rooms.some((r) => r.paxIds.length > 0) ? { ...applied, _nightRooms: rooms, _nightRoomSharing: byType } : applied;
      });
    }
    if (isIsoDate(opts?.startDate)) day._additionalDate = addDaysIso(opts!.startDate as string, index);
    return { kind, day };
  });
}

// ── Airport arrival / departure ─────────────────────────────────────────────

export interface AirportService {
  id: string;
  name: string;
  code: string | null;
}

/** Case-insensitive "includes" on the service name (runs of spaces count as one). */
export function matchesAirportService(name: string | null | undefined, kind: 'airport_arrival' | 'airport_departure'): boolean {
  const n = String(name ?? '').toLowerCase().replace(/\s+/g, ' ');
  return n.includes(AIRPORT_PHRASE[kind]);
}

let transportCategoryPromise: Promise<string | undefined> | null = null;

function transportCategoryId(): Promise<string | undefined> {
  if (!transportCategoryPromise) {
    transportCategoryPromise = fetchServiceCategories()
      .then((cats) => {
        const list = Array.isArray(cats) ? cats : [];
        const exact = list.find((c) => c.name.trim().toLowerCase() === 'transport');
        return (exact ?? list.find((c) => c.name.toLowerCase().includes('transport')))?.id;
      })
      .catch(() => {
        transportCategoryPromise = null; // try again next time
        return undefined;
      });
  }
  return transportCategoryPromise;
}

/**
 * All transport services whose name includes "airport arrival" / "airport departure". The server search is already
 * case-insensitive; the name is checked again here so nothing else slips in (the search also looks at service codes).
 */
export async function fetchAirportServices(kind: 'airport_arrival' | 'airport_departure'): Promise<AirportService[]> {
  const categoryId = await transportCategoryId();
  const found = new Map<string, AirportService>();
  const LIMIT = 200;

  for (let page = 1; page <= 10; page++) {
    const res = await apiClient.get<any>('/services', {
      params: { search: AIRPORT_PHRASE[kind], page, limit: LIMIT, ...(categoryId ? { categoryId } : {}) },
    });
    const raw = res.data;
    const rows: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    for (const s of rows) {
      if (!s?.id || s.status === 'inactive') continue;
      // Without a resolved category the list is not limited to transport, so check the category name instead.
      if (!categoryId && !String(s.category?.name ?? '').toLowerCase().includes('transport')) continue;
      if (!matchesAirportService(s.name, kind)) continue;
      found.set(s.id, { id: s.id, name: String(s.name), code: s.code ?? null });
    }
    const total = Number(raw?.total ?? rows.length);
    if (rows.length < LIMIT || page * LIMIT >= total) break;
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * All transport services that are NOT shown in the Transport step: every active service of the transport category whose
 * name does not include "airport arrival" or "airport departure" (any letter case). This is the list of "Other transport".
 */
export async function fetchOtherTransportServices(): Promise<AirportService[]> {
  const categoryId = await transportCategoryId();
  const found = new Map<string, AirportService>();
  const LIMIT = 200;

  for (let page = 1; page <= 25; page++) {
    const res = await apiClient.get<any>('/services', {
      params: { page, limit: LIMIT, ...(categoryId ? { categoryId } : {}) },
    });
    const raw = res.data;
    const rows: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    for (const s of rows) {
      if (!s?.id || s.status === 'inactive') continue;
      // Without a resolved category the list is not limited to transport, so check the category name instead.
      if (!categoryId && !String(s.category?.name ?? '').toLowerCase().includes('transport')) continue;
      // Anything the Transport step already offers is left out here.
      if (matchesAirportService(s.name, 'airport_arrival') || matchesAirportService(s.name, 'airport_departure')) continue;
      found.set(s.id, { id: s.id, name: String(s.name), code: s.code ?? null });
    }
    const total = Number(raw?.total ?? rows.length);
    if (rows.length < LIMIT || page * LIMIT >= total) break;
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The same pax / ticks, with every flight field cleared (other transport carries no flight). */
export function stripFlightFields(flights: PaxFlights): PaxFlights {
  return Object.fromEntries(Object.entries(flights).map(([id, e]) => [id, { ...emptyFlight(), included: e.included }]));
}

function instanceKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * One new day carrying the chosen transport service, named "Transport-Airport arrival · <service>" /
 * "Transport-Airport departure · <service>". It is an itinerary line only: it carries no price, because an
 * additional booking does not change the invoice (amend the invoice separately to price it).
 */
export function buildAirportItem(
  kind: 'airport_arrival' | 'airport_departure',
  service: AirportService,
  opts?: {
    date?: string | null;
    /** One flight for the whole transfer — used when the booking has no pax to assign. */
    flight?: FlightInfo | null;
    /** Each pax's own flight (pax id → flight). Needs `paxIds`, the booking's pax in their order. */
    paxFlights?: PaxFlights | null;
    paxIds?: string[];
  },
): AdditionalItem {
  const day: any = {
    dayNumber: 0,
    title: `Transport-${KIND_LABEL[kind]} · ${service.name}`,
    activities: [],
    notes: null,
    hotelSelections: [],
    transportSelections: [
      {
        vendorId: service.id,
        vendorName: service.name,
        serviceId: service.id,
        serviceName: service.name,
        _instanceKey: instanceKey(),
        totalPrice: 0,
        isReserved: false,
        currency: 'USD',
        _vehicleQty: 1,
        _pricing: { type: 'transport', pricePerVehicle: 0, vehicleCap: null, isReserved: false, agentPricePerVehicle: null },
      },
    ],
    airlineSelections: [],
    guideSelections: [],
    permitSelections: [],
    activitySelections: [],
    activitySupplierSelections: [],
    images: [],
    _airportTransfer: kind === 'airport_arrival' ? 'arrival' : 'departure',
  };
  const line = day.transportSelections[0];
  const paxIds = opts?.paxIds ?? [];
  // The date of the day is the flight date the user entered: the itinerary shows exactly that date, and the "view more"
  // pax rows (which match a pax's flight date against the day's date) then find the pax on it. An explicit `date`
  // wins; else the earliest flight date of the pax on an arrival / the latest on a departure; else the single flight.
  const flightDates: string[] = [];
  if (opts?.paxFlights && paxIds.length > 0) {
    for (const id of includedPaxIds(opts.paxFlights, paxIds)) {
      const d = paxFlightOf(opts.paxFlights, id).date;
      if (isIsoDate(d)) flightDates.push(d);
    }
  } else if (isIsoDate(opts?.flight?.date)) {
    flightDates.push(opts!.flight!.date);
  }
  flightDates.sort();
  const flightDay = kind === 'airport_arrival' ? flightDates[0] : flightDates[flightDates.length - 1];
  if (isIsoDate(opts?.date)) day._additionalDate = opts!.date;
  else if (isIsoDate(flightDay)) day._additionalDate = flightDay;
  if (opts?.paxFlights && paxIds.length > 0) {
    // Which pax take the transfer, and the flight each one is on (`_paxFlights`).
    const list = buildPaxFlightList(opts.paxFlights, paxIds);
    line._paxFlights = list;
    // The flight fields of the line itself (what the itinerary plan page edits) are filled only when everyone who
    // has flight details is on the SAME flight; with different flights they stay empty and `_paxFlights` is the truth.
    const withDetails = list.filter((e) => e.flightNumber || e.flightDate || e.flightTime);
    const groups = groupPaxByFlight(withDetails);
    if (groups.length === 1) {
      const g = groups[0];
      if (g.flightNumber) line.flightNumber = g.flightNumber;
      if (g.flightDate) line.flightDate = g.flightDate;
      if (g.flightTime) line.flightTime = g.flightTime;
    }
  } else if (opts?.flight) {
    // No pax to assign: one flight for the transfer, stored on the transport line (same fields the plan page writes).
    const f = storedFlight(opts.flight);
    if (f.flightNumber) line.flightNumber = f.flightNumber;
    if (f.flightDate) line.flightDate = f.flightDate;
    if (f.flightTime) line.flightTime = f.flightTime;
  }
  return { kind, day };
}

/**
 * One new day carrying an "Other transport" service, named "Transport-Other transport · <service>". `airport_arrival`
 * puts it at the START of the itinerary and `airport_departure` at the END (the server places it by kind). Built exactly
 * like an airport day — same pax list, same service line, no price — but it is marked `_otherTransport` and carries NO
 * flight: the pax only say whether they take it, so nothing is ever written onto a pax's arrival / departure flight.
 */
export function buildOtherTransportItem(
  kind: 'airport_arrival' | 'airport_departure',
  service: AirportService,
  opts?: {
    date?: string | null;
    paxFlights?: PaxFlights | null;
    paxIds?: string[];
  },
): AdditionalItem {
  const item = buildAirportItem(kind, service, {
    date: opts?.date ?? null,
    paxFlights: opts?.paxFlights ? stripFlightFields(opts.paxFlights) : null,
    paxIds: opts?.paxIds ?? [],
  });
  item.day.title = `Transport-${OTHER_TRANSPORT_LABEL} · ${service.name}`;
  item.day._otherTransport = true;
  return item;
}
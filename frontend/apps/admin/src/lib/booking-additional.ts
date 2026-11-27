// ─────────────────────────────────────────────────────────────────────────────
// booking-additional — helpers for "Additional booking" on a LOCKED booking:
// pre night, post night, airport arrival and airport departure.
//
//   • Pre night / post night  → extra hotel night(s). Built with lib/booking-nights.ts, the same code the
//     New Booking and Edit pages use, so a night added here looks exactly like one added there.
//   • Airport arrival / departure → a new day that carries one transport service whose name includes
//     "airport arrival" / "airport departure" (any letter case).
//
// The server decides where each new day goes and renumbers the days around it
// (see backend utils/booking-additional.util.ts); the browser only builds the days.
// Nothing here mutates its input.
// ─────────────────────────────────────────────────────────────────────────────

import { apiClient } from '@/lib/api/client';
import { fetchServiceCategories } from '@/lib/api/serviceApi';
import { buildNightDays, clampNights, findStaySourceDay, hotelNamesOf } from '@/lib/booking-nights';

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

/** What a transport service name has to include (compared in lower case). */
const AIRPORT_PHRASE = {
  airport_arrival: 'airport arrival',
  airport_departure: 'airport departure',
} as const;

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
  title: string;
  /** Hotel or transport names on the day. */
  detail: string;
}

const transportNamesOf = (day: any): string[] =>
  ((day?.transportSelections ?? []) as any[])
    .map((t) => String(t?.serviceName || t?.vendorName || '').trim())
    .filter(Boolean);

/** Every pre night / post night / airport day already in the itinerary, grouped by kind, in day order. */
export function listExistingAdditions(days: any[] | null | undefined): Record<AdditionalKind, ExistingAddition[]> {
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
    const names = kind === 'pre_night' || kind === 'post_night' ? hotelNamesOf(d) : transportNamesOf(d);
    out[kind].push({
      dayNumber: n,
      title: (typeof d.title === 'string' && d.title.trim()) || `Day ${n}`,
      detail: names.join(', '),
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

/** `nights` new night days (one item each). Empty when there is no hotel to extend. */
export function buildNightItems(
  days: any[] | null | undefined,
  kind: 'pre_night' | 'post_night',
  nights: number,
): AdditionalItem[] {
  const source = nightSourceDay(days, kind);
  return buildNightDays(source, kind === 'pre_night' ? 'pre' : 'post', clampNights(nights)).map((day) => ({ kind, day }));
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

function instanceKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * One new day carrying the chosen transport service, named "Transport-Airport arrival · <service>" /
 * "Transport-Airport departure · <service>". It is an itinerary line only: it carries no price, because an
 * additional booking does not change the invoice (amend the invoice separately to price it).
 */
export function buildAirportItem(kind: 'airport_arrival' | 'airport_departure', service: AirportService): AdditionalItem {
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
  return { kind, day };
}

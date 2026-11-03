import type { Booking } from '../entities/booking.entity';
import type { VendorEmailSection } from '../entities/booking-vendor-email.entity';

/**
 * Turns a booking's frozen itinerarySnapshot into the "services" lines that go into an email to
 * ONE vendor. Used by BookingVendorEmailService to (a) list the vendors of a section, (b) fill the
 * {{servicesTable}} placeholder, and (c) work out which package / day numbers an email covered.
 */

export interface VendorEmailLine {
  section: VendorEmailSection;
  dayNumber: number;
  /** yyyy-MM-dd — the check-in date for a stay, the service date otherwise. */
  date: string | null;
  /** yyyy-MM-dd — check-out date (stays only). */
  endDate: string | null;
  /** Multi-package bookings only: which costing package this day belongs to. */
  itineraryId: string | null;
  itineraryTitle: string | null;
  /** Also covered by a second package on a shared handover day. */
  overlapItineraryId: string | null;
  vendorId: string;
  vendorName: string;
  /** Short title, e.g. "Accommodation", "Airport transfer", "KTM → PKR". */
  service: string;
  /** One entry per detail row (rooms, meal plan, vehicle, flight number …). */
  details: string[];
  notes: string | null;
  /** Stays only: structured room / meal-plan info, used by the stay booking-request email. */
  stay?: VendorStayInfo | null;
}

/** What one hotel stay needs for the "Booking details" table of the stay email. */
export interface VendorStayInfo {
  /** Room type → how many rooms of that type (rooming list first, else the rooms picked on the itinerary). */
  rooms: { name: string; count: number }[];
  /** Meal plan(s) of the stay, e.g. "MAP" — selected meal lines / package, else a plan code found in the room name. */
  mealPlans: string[];
}

/** yyyy-MM-dd from a Date or a date-ish string, else null. */
export function toIsoDate(d: unknown): string | null {
  if (!d) return null;
  if (d instanceof Date) return Number.isNaN(+d) ? null : d.toISOString().slice(0, 10);
  const s = String(d).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/** Adds whole days to a yyyy-MM-dd string without timezone drift. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const dayPackageId = (d: any): string | null => d?.packageItineraryId ?? d?._packageItineraryId ?? null;

/** Nights between two yyyy-MM-dd dates (min 1), or null. */
export function nightsBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const n = Math.round((+new Date(b) - +new Date(a)) / 86400000);
  return n > 0 ? n : null;
}

/** Rooms booked for the trip, grouped by room type — "Deluxe Double × 2 (A, B · C, D)". */
function roomLines(booking: Booking, selection: any): string[] {
  const names: string[] = (selection.rooms ?? []).map((r: any) => r?.roomTypeName).filter(Boolean);
  const wanted = new Set(names);
  const paxById = new Map((booking.paxDetails ?? []).map((p) => [p.id, p.paxName || `Pax ${p.label}`]));

  const byType = new Map<string, string[][]>();
  for (const ra of booking.roomAssignments ?? []) {
    const type = ra.roomTypeName ?? '';
    if (!type || (wanted.size > 0 && !wanted.has(type))) continue;
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push((ra.paxIds ?? []).map((id) => paxById.get(id)).filter((n): n is string => !!n));
  }

  if (byType.size > 0) {
    return [...byType.entries()].map(([type, rooms]) => {
      const guests = rooms.map((g) => g.join(', ')).filter(Boolean);
      return `${type} × ${rooms.length}${guests.length ? ` (${guests.join(' · ')})` : ''}`;
    });
  }
  // No rooming list on the booking yet — just name the room types picked on the itinerary.
  return [...new Set(names)];
}

/** Meal-plan codes that hotels put in a room-type name ("Deluxe Double MAP"). */
const MEAL_CODE_RE = /(?<![A-Za-z])(CP|MAP|AP|EP|BB|HB|FB|AI|RO)(?![A-Za-z])/i;

/**
 * How many rooms of each type this stay needs. Same sources as the rest of the app:
 * the booking's rooming list (matched to this hotel's room types), else the rooms picked on the
 * itinerary (`_assignedRoomTypes` / `_assignedRooms` with `_quantity`), else the hotel's only room line.
 * Never the hotel's full list of room types.
 */
function roomCounts(booking: Booking, selection: any): { name: string; count: number }[] {
  const offered: string[] = (selection.rooms ?? []).map((r: any) => r?.roomTypeName).filter(Boolean);
  const wanted = new Set(offered);

  const fromRoomingList = new Map<string, number>();
  for (const ra of booking.roomAssignments ?? []) {
    const type = ra.roomTypeName ?? '';
    if (!type || (wanted.size > 0 && !wanted.has(type))) continue;
    fromRoomingList.set(type, (fromRoomingList.get(type) ?? 0) + 1);
  }
  if (fromRoomingList.size > 0) return [...fromRoomingList.entries()].map(([name, count]) => ({ name, count }));

  const assigned = selection._assignedRoomTypes ?? selection._assignedRooms;
  if (Array.isArray(assigned)) {
    const fromItinerary = new Map<string, number>();
    for (const r of assigned) {
      const name = r?.roomTypeName;
      if (!name) continue;
      fromItinerary.set(name, (fromItinerary.get(name) ?? 0) + Math.max(1, Number(r._quantity) || 1));
    }
    if (fromItinerary.size > 0) return [...fromItinerary.entries()].map(([name, count]) => ({ name, count }));
  }

  const only = [...new Set(offered)];
  return only.length === 1 ? [{ name: only[0], count: 1 }] : [];
}

/** Meal plan(s) of a stay: selected package / meal lines, else a plan code (MAP, BB …) found in the room name. */
function mealPlansOf(selection: any, roomNames: string[]): string[] {
  const selectedIdx: number[] = selection._selectedMealIdxs ?? [];
  const fromPackages: string[] = (selection.packageLines ?? []).map((p: any) => p?.name).filter(Boolean);
  const fromMealLines: string[] = (selection.mealLines ?? [])
    .filter((m: any, i: number) => m?.mandatory || selectedIdx.includes(i))
    .map((m: any) => m?.name)
    .filter(Boolean);
  const selectedExtraIds: string[] = selection._selectedMealExtraIds ?? [];
  const fromExtras: string[] = (selection._vendorMealExtras ?? [])
    .filter((m: any) => selectedExtraIds.includes(m?.id ?? m?.name))
    .map((m: any) => m?.name)
    .filter(Boolean);

  const named = [...new Set([...fromPackages, ...fromMealLines, ...fromExtras])];
  if (named.length > 0) return named;

  const codes = roomNames.map((n) => n.match(MEAL_CODE_RE)?.[1]?.toUpperCase()).filter((c): c is string => !!c);
  return [...new Set(codes)];
}

function pushLine(out: VendorEmailLine[], base: Omit<VendorEmailLine, 'details' | 'notes' | 'service'>, extra: Pick<VendorEmailLine, 'service' | 'details' | 'notes'> & { stay?: VendorStayInfo | null }) {
  out.push({ ...base, ...extra, notes: extra.notes?.toString().trim() || null });
}

/** Every vendor line of one section of the booking, in itinerary order. Lines without a vendor id are skipped. */
export function collectVendorLines(booking: Booking, section: VendorEmailSection): VendorEmailLine[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const departure = toIsoDate(booking.departureDate);
  const distinctPackages = new Set(days.map(dayPackageId).filter((id): id is string => !!id));
  const isMulti = distinctPackages.size > 1;
  const out: VendorEmailLine[] = [];

  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    const dayDate = departure ? addDaysIso(departure, dayNumber - 1) : null;
    const ctx = {
      section,
      dayNumber,
      itineraryId: isMulti ? dayPackageId(day) : null,
      itineraryTitle: isMulti ? (day?.packageTitle ?? null) : null,
      overlapItineraryId: isMulti ? (day?._overlapPackageItineraryId ?? null) : null,
    };

    if (section === 'stay') {
      for (const h of day?.hotelSelections ?? []) {
        if (!h?.vendorId) continue;
        const checkIn = toIsoDate(h.checkIn) ?? dayDate;
        const checkOut = toIsoDate(h.checkOut);
        const nights = nightsBetween(checkIn, checkOut);
        const packages: string[] = (h.packageLines ?? []).length
          ? (h.packageLines as any[]).map((p) => (p?.duration ? `${p.name} (${p.duration})` : p?.name)).filter(Boolean)
          : (h.mealLines ?? []).map((m: any) => m?.name).filter(Boolean);
        const addOns: string[] = (h.productLines ?? []).map((p: any) => p?.name).filter(Boolean);
        const details = [
          ...roomLines(booking, h),
          ...(packages.length ? [`Meal plan / package: ${packages.join(', ')}`] : []),
          ...(addOns.length ? [`Add-ons: ${addOns.join(', ')}`] : []),
        ];
        const rooms = roomCounts(booking, h);
        pushLine(out, { ...ctx, date: checkIn, endDate: checkOut, vendorId: h.vendorId, vendorName: h.vendorName ?? 'Hotel' }, {
          service: nights ? `Accommodation · ${nights} night${nights === 1 ? '' : 's'}` : 'Accommodation',
          details,
          notes: h.notes,
          stay: { rooms, mealPlans: mealPlansOf(h, rooms.map((r) => r.name)) },
        });
      }
    }

    if (section === 'transport') {
      for (const t of day?.transportSelections ?? []) {
        if (!t?.vendorId) continue;
        const qty = Math.max(1, Number(t._vehicleQty) || 1);
        const vehicle = t.vehicleTypeName ? `${t.vehicleTypeName}${qty > 1 ? ` × ${qty}` : ''}` : null;
        pushLine(out, { ...ctx, date: dayDate, endDate: null, vendorId: t.vendorId, vendorName: t.vendorName ?? 'Transport' }, {
          service: t.serviceName || 'Transport',
          details: [
            ...(vehicle ? [`Vehicle: ${vehicle}`] : []),
            ...(t.capacity ? [`Capacity: ${t.capacity} pax`] : []),
          ],
          notes: t.notes,
        });
      }
    }

    if (section === 'flight') {
      for (const a of day?.airlineSelections ?? []) {
        if (!a?.vendorId) continue;
        pushLine(out, { ...ctx, date: dayDate, endDate: null, vendorId: a.vendorId, vendorName: a.vendorName ?? 'Airline' }, {
          service: a.sectorName || 'Flight',
          details: a.flightNumber ? [`Flight: ${a.flightNumber}`] : [],
          notes: a.notes,
        });
      }
    }

    if (section === 'suppliers') {
      for (const s of day?.activitySupplierSelections ?? []) {
        if (!s?.vendorId) continue;
        pushLine(out, { ...ctx, date: dayDate, endDate: null, vendorId: s.vendorId, vendorName: s.vendorName ?? 'Supplier' }, {
          service: s.activityName || 'Activity',
          details: [],
          notes: s.notes,
        });
      }
    }
  });

  return out;
}

/** The itinerary ids a set of lines touches (own package plus a shared handover package). */
export function itineraryIdsOf(lines: VendorEmailLine[]): string[] {
  const ids = new Set<string>();
  for (const l of lines) {
    if (l.itineraryId) ids.add(l.itineraryId);
    if (l.overlapItineraryId) ids.add(l.overlapItineraryId);
  }
  return [...ids];
}
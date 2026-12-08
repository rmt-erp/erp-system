import { dayDateOffset } from './vendor-email-lines.util';
import type { BookingPaxDetail, BookingRoomAssignment } from '../entities/booking.entity';
import type { OfficeDayFlight, OfficeDayRow, OfficeDayStay, OfficeStayRoom } from '../../itinerary/services/itinerary-pdf.service';

/**
 * Data for the booking PDF page's "Office Itinerary" Trip Overview table: per day, the date, the activities, the hotels with
 * their room sharing and the pax flights of that date.
 *
 * This deliberately mirrors what the booking page's Itinerary tab (BookingItineraryTable) shows, rule for rule, so the PDF and
 * the tab always say the same thing:
 *   • date of a day      = the date chosen for an additional-booking day, else the return date on the last day, else
 *                          departure date + (day number − 1)                       → dateForDay()
 *   • rooms of a hotel   = the booking's room sharing, or the pre / post night's own room list → buildRows() / roomPax
 *   • pax flights        = every pax arrival / departure flight whose date is that day's date → paxFlightsForDay()
 * Pure functions, nothing is read from or written to the database.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;

function utcFromIso(iso: string | null | undefined): number | null {
  const m = ISO.exec(String(iso ?? ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function isoFromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Room type(s) actually selected for a hotel stay, as "2 × Twin" lines (same source as the Itinerary tab: selectedRoomLines). */
function selectedRoomLines(h: any): string[] {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const counts = new Map<string, number>();
  if (Array.isArray(explicit)) {
    for (const r of explicit) {
      const name = r?.roomTypeName;
      if (!name) continue;
      const q = Number(r?._quantity);
      counts.set(name, (counts.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
    }
  } else if (Array.isArray(h?.rooms) && h.rooms.length === 1 && h.rooms[0]?.roomTypeName) {
    counts.set(h.rooms[0].roomTypeName, 1);
  }
  return Array.from(counts.entries()).map(([name, qty]) => `${qty} × ${name}`);
}

/** The booking's rooms by type, biggest group first, as "2 × Twin" lines (rooms with no type are left out). */
function bookedRoomLines(rooms: BookingRoomAssignment[]): string[] {
  const counts = new Map<string, number>();
  for (const r of rooms) {
    const n = (r?.roomTypeName ?? '').trim();
    if (!n) continue;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => `${count} × ${name}`);
}

interface RoomPaxIds {
  roomNo: number;
  roomTypeName: string;
  paxIds: string[];
}

const onlyStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export interface OfficeOverviewInput {
  days: any[];
  paxDetails: BookingPaxDetail[] | null | undefined;
  roomAssignments: BookingRoomAssignment[] | null | undefined;
  /** yyyy-MM-dd */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
}

export function buildOfficeOverviewRows(input: OfficeOverviewInput): OfficeDayRow[] {
  const days = [...(input.days ?? [])].filter((d) => d && typeof d === 'object').sort((a, b) => a.dayNumber - b.dayNumber);
  const pax: BookingPaxDetail[] = Array.isArray(input.paxDetails) ? input.paxDetails : [];
  const bookedRooms: BookingRoomAssignment[] = Array.isArray(input.roomAssignments) ? input.roomAssignments : [];

  const dep = utcFromIso(input.departureDate);
  const ret = utcFromIso(input.returnDate);
  const lastDayNumber = days.length ? days[days.length - 1].dayNumber : null;

  // ── Pax naming — "Asha RAI (Pax 1)", or "Pax 1" when no name is entered ──
  const paxLabelOf = (p: BookingPaxDetail, idx: number) => `Pax ${p?.label || idx + 1}`;
  const nameOfPaxId = (id: string): string => {
    const idx = pax.findIndex((p) => p?.id === id);
    if (idx < 0) return 'Pax (no longer in the booking)';
    const p = pax[idx];
    const name = (p.paxName ?? '').trim();
    return name ? `${name} (${paxLabelOf(p, idx)})` : paxLabelOf(p, idx);
  };

  // ── Date of a day (same rule as the Itinerary tab's dateForDay) ──
  const dateForDay = (day: any): string | null => {
    const raw = typeof day?._additionalDate === 'string' ? day._additionalDate.trim().slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && utcFromIso(raw) !== null) return raw;
    if (dep === null) return null;
    if (ret !== null && day.dayNumber === lastDayNumber && day._nightExtension !== 'post') return isoFromUtc(ret);
    return isoFromUtc(dep + dayDateOffset(day, Number(day.dayNumber)) * 86_400_000);
  };

  // ── Room sharing ──
  const bookedLines = bookedRoomLines(bookedRooms);
  const bookedRoomPax: RoomPaxIds[] = bookedRooms.map((r, idx) => ({
    roomNo: idx + 1,
    roomTypeName: (r?.roomTypeName ?? '').trim(),
    paxIds: onlyStrings(r?.paxIds),
  }));

  const toStayRooms = (rooms: RoomPaxIds[]): OfficeStayRoom[] =>
    rooms.map((r) => ({
      roomNo: r.roomNo,
      roomTypeName: r.roomTypeName,
      paxNames: r.paxIds.map(nameOfPaxId),
    }));

  const buildStays = (day: any): OfficeDayStay[] => {
    const hotels: any[] = Array.isArray(day?.hotelSelections) ? day.hotelSelections : [];
    return hotels.map((h, i) => {
      const isPackageStay = Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0;
      const dayHasRoomStay = hotels.some((o, oi) => oi !== i && selectedRoomLines(o).length > 0);
      const isServicesOnly =
        dayHasRoomStay && selectedRoomLines(h).length === 0 && !(Array.isArray(h?._nightRooms) && h._nightRooms.length > 0);
      const hasOwnRooms = h?._nightRoomsChosen === true;
      const explicitRooms = h?._assignedRoomTypes ?? h?._assignedRooms;
      const noRoomSelected = !isPackageStay && !hasOwnRooms && Array.isArray(explicitRooms) && selectedRoomLines(h).length === 0;
      const useBooked = bookedLines.length > 0 && !isPackageStay && !hasOwnRooms && !noRoomSelected && !isServicesOnly;

      const nightRoomPax: RoomPaxIds[] = Array.isArray(h?._nightRooms)
        ? h._nightRooms.map((r: any, ri: number) => ({
            roomNo: Number(r?.roomNo) || ri + 1,
            roomTypeName: String(r?.roomTypeName ?? '').trim(),
            paxIds: onlyStrings(r?.paxIds),
          }))
        : [];
      const ownList = nightRoomPax.length > 0;
      const isExtensionDay = day?._nightExtension === 'pre' || day?._nightExtension === 'post';
      const roomPax: RoomPaxIds[] = ownList
        ? nightRoomPax
        : isExtensionDay || hasOwnRooms || noRoomSelected || isServicesOnly
          ? []
          : bookedRoomPax.filter((r) => r.paxIds.length > 0);

      const placed = new Set(roomPax.flatMap((r) => r.paxIds));
      const notInRoom = roomPax.length > 0 ? pax.filter((p) => !placed.has(p.id)).map((p) => nameOfPaxId(p.id)) : [];

      return {
        hotelName: String(h?.vendorName ?? '').trim(),
        rooms: toStayRooms(roomPax),
        roomLines: useBooked ? bookedLines : selectedRoomLines(h),
        notInRoom,
        isNight: ownList || hasOwnRooms,
      };
    });
  };

  // ── Pax flights of a date (same rule and order as the Itinerary tab's paxFlightsForDay) ──
  const KINDS: Array<'arrival' | 'departure'> = ['arrival', 'departure'];
  const legOf = (p: BookingPaxDetail, kind: 'arrival' | 'departure') =>
    kind === 'arrival'
      ? { number: (p?.flightNumber ?? '').trim(), date: (p?.flightDate ?? '').slice(0, 10), time: (p?.flightTime ?? '').trim().slice(0, 5) }
      : {
          number: (p?.departureFlightNumber ?? '').trim(),
          date: (p?.departureFlightDate ?? '').slice(0, 10),
          time: (p?.departureFlightTime ?? '').trim().slice(0, 5),
        };

  const flightsForDate = (dateIso: string | null): OfficeDayFlight[] => {
    if (!dateIso || !pax.length) return [];
    const rows: OfficeDayFlight[] = [];
    pax.forEach((p, idx) => {
      for (const kind of KINDS) {
        const leg = legOf(p, kind);
        if (leg.date !== dateIso) continue;
        rows.push({
          kind,
          paxName: (p.paxName ?? '').trim(),
          paxLabel: paxLabelOf(p, idx),
          flightNumber: leg.number,
          time: leg.time,
        });
      }
    });
    const order = new Map(rows.map((r, n) => [r, n]));
    return rows.sort(
      (a, b) =>
        (a.time || '99:99').localeCompare(b.time || '99:99') ||
        KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
        (order.get(a) ?? 0) - (order.get(b) ?? 0),
    );
  };

  return days.map((day): OfficeDayRow => {
    const dateIso = dateForDay(day);
    const activities = ((day?.activities ?? []) as any[])
      .map((a) => String(a?.title ?? '').trim())
      .filter(Boolean);
    return {
      dayNumber: day.dayNumber,
      dateIso,
      title: String(day?.title ?? '').trim(),
      activities,
      stays: buildStays(day),
      flights: flightsForDate(dateIso),
    };
  });
}
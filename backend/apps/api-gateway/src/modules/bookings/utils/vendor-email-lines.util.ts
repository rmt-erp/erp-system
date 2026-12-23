import type { Booking } from '../entities/booking.entity';
import type { VendorEmailSection } from '../entities/booking-vendor-email.entity';
import { packageSpanDays, parsePackageDuration } from './package-days.util';
import { activeStayFinalization, finalizedNightRooms } from './stay-finalize.util';
import { vehicleQty } from './booking-vehicle.util';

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
  /** Flights only: "<dayNumber>:<index within that day's airlineSelections>" — the key Ticketing saves the PNR under. */
  lineKey?: string | null;
  /** Short title, e.g. "Accommodation", "Airport transfer", "KTM → PKR". */
  service: string;
  /** One entry per detail row (rooms, meal plan, vehicle, flight number …). */
  details: string[];
  notes: string | null;
  /** Stays only: structured room / meal-plan info, used by the stay booking-request email. */
  stay?: VendorStayInfo | null;
  /**
   * Stays only: how many nights this line covers. 1 for an ordinary hotel night (and for every Pre / Post night);
   * more when the night carries a multi-day hotel package ("2N/3D" → 2) or an explicit check-in / check-out range.
   */
  stayNights?: number;
  /**
   * Stays only: 'pre' / 'post' when this line is an extra Pre-night / Post-night (a one-night day added before / after the
   * itinerary — see lib/booking-nights.ts). null / undefined for the itinerary's own nights. Emails keep these apart:
   * the itinerary's arrival / departure and its night count never include them.
   */
  nightKind?: 'pre' | 'post' | null;
  /**
   * Stays only, Pre / Post nights only: room by room, which pax sleep in it on this night (`_nightRooms` of the hotel
   * line). Lets the extra-night tables of the emails name the pax who share each room. null / undefined when the night
   * has no such list (older bookings, bookings without pax details).
   */
  nightRooms?: { roomNo: number; roomTypeName: string; paxIds: string[] }[] | null;
  /**
   * Stays only, Pre / Post nights only: true when the night was finalized (Stay → View more → Finalize Booking) and its pax
   * / rooms have not changed since. The Pre / Post night tables of the emails list only finalized nights that carry their own
   * room list.
   */
  nightFinalized?: boolean;
  /**
   * Stays only: the hotel package(s) selected on this stay (`_assignedPackages`) — the package name, its duration and its
   * day-by-day titles. The package's activities are NOT included. Empty / undefined when no package is selected, and for
   * Pre / Post nights (they never carry the package).
   */
  packageServices?: VendorPackageService[];
  /**
   * Transport only: the vehicles of this line — Vehicle Booked / Vehicle Number / Road Captain, as filled in on the
   * booking's itinerary table. Feeds the {{transportDetails}} block of the transport preliminary email.
   */
  vehicles?: VendorVehicleInfo[];
  /**
   * Transport only: the pick-up time ("HH:mm") of this line as the Itinerary table shows it — the time set for this booking's
   * line, else the transport service's own time. '' / undefined when there is none.
   */
  pickupTime?: string;
  /** Transport only: the service the pick-up time belongs to (to look up the service's own time). */
  pickupServiceId?: string;
  /**
   * Transport only: the itinerary's flights on this line's date (departure or arrival date), for the flight lines of the
   * transport emails. Empty / undefined when no flight is on that date.
   */
  flights?: VendorFlightInfo[];
  /**
   * Transport only: the title of the itinerary day this line sits on (the text before the day's activities, e.g.
   * "Arrival in Kathmandu"). '' / undefined when the day has no title of its own. Used by the transport emails.
   */
  dayTitle?: string;
  /**
   * Transport only: the hotel name(s) shown in the itinerary table's Accommodation column on this line's day
   * (comma-separated when the day has several hotels). '' / undefined when the day has no hotel. Used by the transport emails.
   */
  accommodation?: string;
  /**
   * Transport only: true when this vendor was picked in the itinerary table's Vehicle Number column (it is not the
   * itinerary's own transport service). The email dialog lists such vendors under "Which vendor?".
   */
  viaVehicle?: boolean;
}

/** One vehicle of a transport line (empty text = not filled in yet). */
export interface VendorVehicleInfo {
  vehicleBooked: string;
  vehicleNumber: string;
  roadCaptain: string;
}

/** One flight of the itinerary on the date of a transport line (empty text = not filled in yet). */
export interface VendorFlightInfo {
  flightNumber: string;
  /** 24-hour "HH:mm". */
  departureTime: string;
  /** 24-hour "HH:mm". */
  arrivalTime: string;
}

/** What Ticketing holds for one flight line (booking_ticketing), keyed by the line key "<dayNumber>:<index>". */
export interface FlightTicketingInfo {
  flightNumber?: string | null;
  arrivalFlightNumber?: string | null;
  arrivalTime?: string | null;
  departureFlightNumber?: string | null;
  departureTime?: string | null;
}

/** One selected hotel package, as listed under "Services:" in the stay preliminary email. */
export interface VendorPackageService {
  packageId: string;
  name: string;
  /** Raw duration text from the vendor, e.g. "2N/3D"; '' when unknown. */
  duration: string;
  /** Day-by-day titles of the package (1-based `dayIndex`); `title` is '' when the day has no title of its own. */
  days: { dayIndex: number; title: string; activities: string[] }[];
  /** Room category of the package (vendor package → Assign Room): the room inventory it is based in. */
  room?: { roomName: string } | null;
}

/** What one hotel stay needs for the "Booking details" table of the stay email. */
export interface VendorStayInfo {
  /** Room type → how many rooms of that type (rooming list first, else the rooms picked on the itinerary). */
  rooms: { name: string; count: number }[];
  /** Meal plan(s) of the stay, e.g. "MAP" — selected meal lines / package, else a plan code found in the room name. */
  mealPlans: string[];
  /**
   * Room CATEGORY of the stay = the hotel's room inventory (Vendor → Room inventory) the rooms were picked from; the room
   * types ("Deluxe Twin" …) sit INSIDE it. The inventory chosen on the stay, else the hotel's first one — the same rule the
   * booking page's itinerary table uses. null when the stay has no rooms (package / services only) or no inventory is known.
   */
  category: string | null;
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

/**
 * Nights a hotel-package duration covers — "2N/3D" → 2, "3D" → 2, "2 Nights" → 2.
 * 0 when the package is a one-day / unreadable one (it then adds nothing to the ordinary single night).
 * Same duration reading as the itinerary's package expansion (package-days.util), so the two always agree.
 */
function nightsOfPackage(duration?: unknown, listedDays = 0): number {
  const { nights, days } = parsePackageDuration(duration == null ? null : String(duration));
  let n = 0;
  if (nights != null && nights > 0) n = nights;
  else if (days != null && days > 1) n = days - 1;
  else if (listedDays > 1) n = listedDays - 1;
  return Math.min(n, 60);
}

/**
 * Nights a multi-day hotel package on this hotel selection covers (the carrying night included).
 * Read from every place the booking keeps it, taking the largest — never a sum, so the same package seen
 * twice is not counted twice:
 *   1. the packages picked on the hotel (`_assignedPackages` → `packages[].duration`),
 *   2. the priced package line (`packageLines[_selectedPkgIdx].duration`),
 *   3. the info stamped on the day when the package was expanded into booking days (`_packageDays`, Day 1 only).
 */
function packageNightsOf(h: any, day: any): number {
  let best = 0;

  const offered: any[] = Array.isArray(h?.packages) ? h.packages : [];
  for (const a of Array.isArray(h?._assignedPackages) ? h._assignedPackages : []) {
    const pkg = offered.find((p) => String(p?.id) === String(a?.packageId));
    if (pkg) best = Math.max(best, nightsOfPackage(pkg.duration, Array.isArray(pkg.days) ? pkg.days.length : 0));
  }

  const lines: any[] = Array.isArray(h?.packageLines) ? h.packageLines : [];
  const idx = h?._selectedPkgIdx;
  if (typeof idx === 'number' && lines[idx]) best = Math.max(best, nightsOfPackage(lines[idx]?.duration));

  for (const info of Array.isArray(day?._packageDays) ? day._packageDays : []) {
    if (Number(info?.dayIndex) !== 1) continue; // Day 2..N of a package are covered by Day 1's nights
    if (info?.vendorId && h?.vendorId && String(info.vendorId) !== String(h.vendorId)) continue;
    const n = Number(info?.nights) > 0 ? Number(info.nights) : Number(info?.totalDays) > 1 ? Number(info.totalDays) - 1 : 0;
    best = Math.max(best, Math.min(n, 60));
  }
  return best;
}

/**
 * Check-out of one stay line: the day after its LAST night. A normal hotel night checks out the next day; a package
 * line checks out `stayNights` later; an explicit check-out later than that is kept as is.
 */
export function stayCheckOutOf(l: Pick<VendorEmailLine, 'date' | 'endDate' | 'stayNights'>): string | null {
  if (!l.date) return l.endDate;
  const byNights = addDaysIso(l.date, Math.max(1, l.stayNights ?? 1));
  return l.endDate && l.endDate > byNights ? l.endDate : byNights;
}

/**
 * The room types actually BOOKED on a hotel selection — the same source the pricing sheet and the itinerary PDF use:
 * `_assignedRoomTypes` / `_assignedRooms` (written by the Room Assignment editor, and by every edit / amendment of the
 * booking), with `_quantity` = number of rooms of that type. `selection.rooms` is NOT used while an assignment exists:
 * it is a row for every room-type rate the hotel has on file (and keeps the room list from when the booking was first
 * made), so reading it made the emails show the old / unbooked room types after an amendment.
 * Falls back to `selection.rooms` only for legacy rows saved before assignment tracking existed.
 */
/**
 * The room category (inventory) of a selected hotel package (`_assignedPackages[].assignedRoom`, copied from the vendor's
 * package when it was picked on the itinerary). null when no selected package names one.
 */
function packageRoomOf(h: any): { roomName: string } | null {
  for (const a of Array.isArray(h?._assignedPackages) ? h._assignedPackages : []) {
    const roomName = typeof a?.assignedRoom?.roomName === 'string' ? a.assignedRoom.roomName.trim() : '';
    if (roomName) return { roomName };
  }
  return null;
}

function bookedRooms(selection: any): { name: string; count: number }[] {
  const assigned = Array.isArray(selection?._assignedRoomTypes)
    ? selection._assignedRoomTypes
    : Array.isArray(selection?._assignedRooms)
      ? selection._assignedRooms
      : null;
  const source: any[] = assigned && assigned.length > 0 ? assigned : (selection?.rooms ?? []);
  const isAssigned = !!assigned && assigned.length > 0;
  const byName = new Map<string, number>();
  for (const r of source) {
    const name = typeof r?.roomTypeName === 'string' ? r.roomTypeName.trim() : '';
    if (!name) continue;
    const qty = isAssigned ? Math.max(1, Math.floor(Number(r?._quantity)) || 1) : 1;
    byName.set(name, (byName.get(name) ?? 0) + qty);
  }
  return [...byName.entries()].map(([name, count]) => ({ name, count }));
}

/**
 * The rooms the pax were actually put in — the booking's rooming list (Edit / Amend → Room sharing): room type → number
 * of rooms, most rooms first (same order and counting as the booking page's `roomTypeCounts`). Rooms with no type are left out.
 */
function roomingListCounts(booking: Booking): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const ra of booking.roomAssignments ?? []) {
    const n = typeof ra?.roomTypeName === 'string' ? ra.roomTypeName.trim() : '';
    if (!n) continue;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }));
}

/**
 * Whether a hotel line's rooms are the booking's rooming list rather than the room selection stored on the itinerary.
 * Edit / Amend change the rooming list (room sharing) but never rewrite `_assignedRoomTypes` of the trip's hotel stays, so
 * the itinerary table on the booking page — and therefore the emails — must follow the rooming list whenever there is one.
 * The same exceptions as that table: Pre / Post nights (they carry their own rooms), stays with their own room list
 * (`_nightRoomsChosen`), package stays, stays whose rooms were deliberately left empty, and services-only hotel lines.
 */
function followsRoomingList(booking: Booking, h: any, isNightExtension: boolean, servicesOnly: boolean): boolean {
  if (isNightExtension || servicesOnly) return false;
  if (Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0) return false;
  if (h?._nightRoomsChosen === true) return false;
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  if (Array.isArray(explicit) && assignedRoomCount(h) === 0) return false;
  return roomingListCounts(booking).length > 0;
}

/** Rooms booked for the trip, grouped by room type — "Deluxe Double × 2 (A, B · C, D)". */
function roomLines(booking: Booking, selection: any, useRoomingList = false): string[] {
  const booked = useRoomingList ? roomingListCounts(booking) : bookedRooms(selection);
  const wanted = new Set(booked.map((r) => r.name));
  const paxById = new Map((booking.paxDetails ?? []).map((p) => [p.id, p.paxName || `Pax ${p.label}`]));

  // Guest names per room come from the rooming list — only for the room types that are really booked.
  const byType = new Map<string, string[][]>();
  for (const ra of booking.roomAssignments ?? []) {
    const type = (ra.roomTypeName ?? '').trim();
    if (!type || !wanted.has(type)) continue;
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push((ra.paxIds ?? []).map((id) => paxById.get(id)).filter((n): n is string => !!n));
  }

  return booked.map(({ name, count }) => {
    const rooms = byType.get(name);
    const n = Math.max(count, rooms?.length ?? 0);
    const guests = (rooms ?? []).map((g) => g.join(', ')).filter(Boolean);
    return `${name} × ${n}${guests.length ? ` (${guests.join(' · ')})` : ''}`;
  });
}

/**
 * The rooms a hotel stay itself holds, by room type — `_quantity` per assigned room type (same counting as the itinerary
 * table's `selectedRoomLines`): the explicitly assigned rooms, else (older rows) the hotel's one and only room line.
 */
function stayHeldRooms(h: any): Map<string, number> {
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const counts = new Map<string, number>();
  if (Array.isArray(explicit)) {
    for (const r of explicit) {
      const name = typeof r?.roomTypeName === 'string' ? r.roomTypeName.trim() : '';
      if (!name) continue;
      const q = Number(r?._quantity);
      counts.set(name, (counts.get(name) ?? 0) + (Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1));
    }
  } else if (Array.isArray(h?.rooms) && h.rooms.length === 1 && typeof h.rooms[0]?.roomTypeName === 'string' && h.rooms[0].roomTypeName.trim()) {
    counts.set(h.rooms[0].roomTypeName.trim(), 1);
  }
  return counts;
}

/**
 * How many rooms of each type this stay needs = exactly what the booking page's itinerary table shows in Stay → "No. of Rooms"
 * for this hotel (BookingItineraryTable `buildRows` → `roomLines`), so the email's "ROOMS REQUIRED" never disagrees with it:
 *   - the stay follows the booking's rooming list (Edit / Amend → Room sharing) → its room types, each with the larger of
 *     the rooming-list count and the stay's own quantity (raising a hotel's room quantity on the itinerary rewrites the
 *     stay only, never the room sharing);
 *   - a package stay, a stay with its own rooms (Pre / Post night added with rooms), a stay whose rooms were left empty on
 *     purpose, or a services-only hotel line → only what the stay itself holds. The rooming list is NEVER added on top of
 *     those (it used to raise their count to the whole booking's rooms).
 * `dayHotels` = every hotel line of the same itinerary day (the table's services-only check looks at them).
 */
function roomCounts(booking: Booking, h: any, dayHotels: any[]): { name: string; count: number }[] {
  const held = stayHeldRooms(h);
  const explicit = h?._assignedRoomTypes ?? h?._assignedRooms;
  const isPackageStay = Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0;
  const hasOwnRooms = h?._nightRoomsChosen === true;
  const noRoomSelected = !isPackageStay && !hasOwnRooms && Array.isArray(explicit) && held.size === 0;
  const dayHasRoomStay = dayHotels.some((o) => o !== h && stayHeldRooms(o).size > 0);
  const isServicesOnly = dayHasRoomStay && held.size === 0 && !(Array.isArray(h?._nightRooms) && h._nightRooms.length > 0);

  const booked = roomingListCounts(booking);
  const useBooked = booked.length > 0 && !isPackageStay && !hasOwnRooms && !noRoomSelected && !isServicesOnly;
  if (useBooked) return booked.map((r) => ({ name: r.name, count: Math.max(r.count, held.get(r.name) ?? 0) }));
  return [...held.entries()].map(([name, count]) => ({ name, count }));
}

/**
 * Room CATEGORY of a hotel stay = the room inventory of the hotel (Vendor → Room inventory) its rooms were picked from —
 * NOT a room type (the room types are inside the category). Resolved like the plan page's room picker and the booking page's
 * itinerary table do: the inventory chosen on the stay, else the hotel's first one. null when the stay has no rooms.
 */
function roomCategoryOf(h: any, hasRooms: boolean): string | null {
  // The package's own room category first (the one the vendor assigned to the package) — shown even when the stay has no rooms.
  const pkgInventory = packageRoomOf(h)?.roomName;
  if (pkgInventory) return pkgInventory;
  if (!hasRooms) return null;
  const chosen = typeof h?.selectedInventoryName === 'string' ? h.selectedInventoryName.trim() : '';
  if (chosen) return chosen;
  const inventory: any[] = Array.isArray(h?.hotelInventory) ? h.hotelInventory : [];
  const first = typeof inventory[0]?.name === 'string' ? inventory[0].name.trim() : '';
  return first || null;
}

/** Number of rooms explicitly assigned on a hotel selection (0 when none, or when it has no assignment at all). */
function assignedRoomCount(h: any): number {
  const list = Array.isArray(h?._assignedRoomTypes) ? h._assignedRoomTypes : Array.isArray(h?._assignedRooms) ? h._assignedRooms : [];
  return list.filter((r: any) => typeof r?.roomTypeName === 'string' && r.roomTypeName.trim()).length;
}

/**
 * A hotel line that only provides services — nobody sleeps there, so it has no rooms. True when it has no assigned
 * room AND either its room list was deliberately left empty (not a package stay), or another hotel line of the same
 * day carries the rooms. Older rows with no room assignment at all and no other room-carrying hotel are unchanged.
 */
function isServicesOnlyHotel(h: any, dayHotels: any[]): boolean {
  if (assignedRoomCount(h) > 0) return false;
  const hasPackages = Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0;
  const explicitEmpty = (Array.isArray(h?._assignedRoomTypes) || Array.isArray(h?._assignedRooms)) && !hasPackages;
  const otherHotelHasRooms = dayHotels.some((o) => o !== h && assignedRoomCount(o) > 0);
  return explicitEmpty || otherHotelHasRooms;
}

/** Meal-plan codes that hotels put in a room-type name ("Deluxe Double MAP"). */
const MEAL_CODE_RE = /(?<![A-Za-z])(CP|MAP|AP|EP|BB|HB|FB|AI|RO)(?![A-Za-z])/i;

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

const isGenericDayTitle = (t: string) => /^day\s*\d+$/i.test(t.trim());

/**
 * The hotel package(s) selected on a hotel stay: what `_assignedPackages` points at inside the packages the hotel offers
 * (`packages[]`). Only the package name, duration and day-by-day titles are kept — never the activities. A package that is no
 * longer in the offered list falls back to the name / duration frozen on the assignment itself.
 */
function packageServicesOf(h: any): VendorPackageService[] {
  const offered: any[] = Array.isArray(h?.packages) ? h.packages : [];
  const out: VendorPackageService[] = [];
  const seen = new Set<string>();
  for (const a of Array.isArray(h?._assignedPackages) ? h._assignedPackages : []) {
    const id = String(a?.packageId ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const pkg = offered.find((p) => String(p?.id) === id) ?? null;
    const name = String(a?.packageName ?? a?.name ?? pkg?.name ?? '').trim();
    if (!name) continue;
    const duration = String(pkg?.duration ?? a?.duration ?? '').trim();
    const listed: any[] = [...(Array.isArray(pkg?.days) ? pkg.days : [])].sort((x, y) => (x?.dayNumber ?? 0) - (y?.dayNumber ?? 0));
    const titles = listed.map((d) => {
      const t = typeof d?.title === 'string' ? d.title.trim() : '';
      return t && !isGenericDayTitle(t) ? t : '';
    });
    // Days are listed only when the package actually describes them; a package with no day list is just its name.
    // Each day also carries its content (the activity names inside that package day), shown on one line in the email.
    const activitiesOf = (d: any): string[] =>
      (Array.isArray(d?.activities) ? d.activities : [])
        .map((s: any) => (typeof s === 'string' ? s : (s?.title ?? s?.name ?? '')))
        .map((s: any) => String(s ?? '').trim())
        .filter(Boolean);
    const days =
      listed.length === 0
        ? []
        : Array.from({ length: Math.max(packageSpanDays(pkg), listed.length) }, (_, i) => ({
            dayIndex: i + 1,
            title: titles[i] ?? '',
            activities: activitiesOf(listed[i]),
          }));
    const roomName = typeof a?.assignedRoom?.roomName === 'string' ? a.assignedRoom.roomName.trim() : '';
    out.push({ packageId: id, name, duration, days, room: roomName ? { roomName } : null });
  }
  return out;
}

const isBlankPackageDay = (d: { title?: string; activities?: string[] }) => !d.title && !(d.activities ?? []).length;

/** True when any selected package of these lines has a day with no content, or no day list at all. */
export function hasBlankPackageDays(lines: VendorEmailLine[]): boolean {
  return lines.some((l) => (l.packageServices ?? []).some((p) => p.days.length === 0 || p.days.some(isBlankPackageDay)));
}

/**
 * A stay keeps the COPY of the hotel's packages taken when the hotel was added to the itinerary. Days written on the vendor
 * after that are blank in the copy, so ONLY those blank days are filled from the vendor's current package of the same name
 * (and duration). Days that already have content are never touched. The rate validity covering the stay date is read first,
 * then the vendor's base packages. Packages are matched by name because saved vendor packages carry no id.
 */
export function fillBlankPackageDays(
  lines: VendorEmailLine[],
  vendor: { additionalProducts?: any[] | null; rateValidities?: any[] | null } | null,
): void {
  if (!vendor) return;
  const key = (v: unknown) => String(v ?? '').replace(/\s+/g, '').toLowerCase();
  for (const line of lines) {
    const validities: any[] = Array.isArray(vendor.rateValidities) ? vendor.rateValidities : [];
    const covering = validities.filter((v) => line.date && v?.validFrom && v?.validTo && v.validFrom <= line.date && line.date <= v.validTo);
    const pool: any[] = [
      ...covering.flatMap((v) => v.additionalProducts ?? []),
      ...(vendor.additionalProducts ?? []),
    ].filter((p) => p?.unit === '__package__');

    for (const pkg of line.packageServices ?? []) {
      const matches = pool.filter(
        (p) => key(p.name) === key(pkg.name) && (!pkg.duration || !p.duration || key(p.duration) === key(pkg.duration)),
      );
      for (const match of matches) {
        const listed: any[] = [...(Array.isArray(match.days) ? match.days : [])].sort((x, y) => (x?.dayNumber ?? 0) - (y?.dayNumber ?? 0));
        listed.forEach((d, i) => {
          const rawTitle = String(d?.title ?? '').trim();
          const title = isGenericDayTitle(rawTitle) ? '' : rawTitle;
          const activities: string[] = (Array.isArray(d?.activities) ? d.activities : [])
            .map((a: any) => String((typeof a === 'string' ? a : a?.title ?? a?.name) ?? '').trim())
            .filter(Boolean);
          if (!title && !activities.length) return;
          while (pkg.days.length <= i) pkg.days.push({ dayIndex: pkg.days.length + 1, title: '', activities: [] });
          if (isBlankPackageDay(pkg.days[i])) pkg.days[i] = { ...pkg.days[i], title, activities };
        });
      }
    }
  }
}

/** The room-by-room pax list a Pre / Post night keeps on its hotel line, cleaned up; null when it has none. */
function nightRoomsOfHotel(h: any): { roomNo: number; roomTypeName: string; paxIds: string[] }[] | null {
  if (!Array.isArray(h?._nightRooms)) return null;
  const rooms = (h._nightRooms as any[])
    .map((r, i) => ({
      roomNo: Number(r?.roomNo) || i + 1,
      roomTypeName: String(r?.roomTypeName ?? '').trim(),
      paxIds: Array.isArray(r?.paxIds) ? (r.paxIds as unknown[]).filter((id): id is string => typeof id === 'string' && !!id) : [],
    }))
    .filter((r) => r.roomTypeName);
  return rooms.some((r) => r.paxIds.length > 0) ? rooms : null;
}

/**
 * The rooms the Pre / Post night tables list for one night. A night that was finalized (Stay → View more → Finalize
 * Booking) lists only its finalized rooms — rooms with at least one pax, so a pax who is not staying gets no row. A night
 * that was not finalized (or whose pax changed since) keeps its rooms here, but the tables skip it (see `nightFinalized`).
 */
function nightRoomsForEmail(h: any): { roomNo: number; roomTypeName: string; paxIds: string[] }[] | null {
  // No room list at all = an older night (null → the tables keep the old layout for it). A room list nobody is in = [].
  if (!Array.isArray(h?._nightRooms)) return null;
  const rooms = nightRoomsOfHotel(h);
  if (!rooms) return [];
  return activeStayFinalization(h) ? finalizedNightRooms(rooms) : rooms;
}

/** The day's own title ("Arrival in Kathmandu") — a generic "Day 3" title counts as none. Activities are never included. */
function dayTitleOf(day: any): string {
  const t = typeof day?.title === 'string' ? day.title.trim() : '';
  return t && !/^day\s*\d+$/i.test(t) ? t : '';
}

function pushLine(out: VendorEmailLine[], base: Omit<VendorEmailLine, 'details' | 'notes' | 'service'>, extra: Pick<VendorEmailLine, 'service' | 'details' | 'notes'> & { stay?: VendorStayInfo | null; packageServices?: VendorPackageService[] }) {
  out.push({ ...base, ...extra, notes: extra.notes?.toString().trim() || null });
}

/**
 * Days between the departure date and an itinerary day that has no chosen date. Day 1 = departure date, except a
 * post night: the first one falls ON the trip's last date (not the day after), so it sits one day earlier.
 */
export function dayDateOffset(day: any, dayNumber: number): number {
  return Math.max(0, dayNumber - (day?._nightExtension === 'post' ? 2 : 1));
}

/** Every vendor line of one section of the booking, in itinerary order. Lines without a vendor id are skipped. */
export function collectVendorLines(booking: Booking, section: VendorEmailSection): VendorEmailLine[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const departure = toIsoDate(booking.departureDate);
  const distinctPackages = new Set(days.map(dayPackageId).filter((id): id is string => !!id));
  const isMulti = distinctPackages.size > 1;
  const out: VendorEmailLine[] = [];
  /** Stay lines: per hotel, the day number up to which an earlier multi-day package already covers the guests. */
  const packageClaimedUntilDay = new Map<string, number>();

  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    // An added day (pre / post night, airport transfer) can carry the date the user chose for it; every other day
    // is dated by its place in the trip.
    const chosenDate = toIsoDate(day?._additionalDate);
    const dayDate = chosenDate ?? (departure ? addDaysIso(departure, dayDateOffset(day, dayNumber)) : null);
    const ctx = {
      section,
      dayNumber,
      itineraryId: isMulti ? dayPackageId(day) : null,
      itineraryTitle: isMulti ? (day?.packageTitle ?? null) : null,
      overlapItineraryId: isMulti ? (day?._overlapPackageItineraryId ?? null) : null,
    };

    if (section === 'stay') {
      // Pre / Post nights are one-night days that carry a COPY of the neighbouring hotel (lib/booking-nights.ts). They
      // always count exactly one night on their own date, whatever check-in / check-out or package the copied hotel had.
      const isNightExtension = day?._nightExtension === 'pre' || day?._nightExtension === 'post';
      for (const h of day?.hotelSelections ?? []) {
        if (!h?.vendorId) continue;
        const ownDates = isNightExtension && !!dayDate;
        // A hotel of the MAIN itinerary takes its arrival from the itinerary day's own date — the check-in / check-out saved
        // on the hotel selection can be an old date (the trip was moved, pre / post nights were added …). Only the LENGTH of an
        // explicit stay is read from the saved dates, and it is re-applied from the itinerary date, so the email always follows
        // the itinerary as it is now. Without a day date (no departure date) the saved dates are used as before.
        const savedIn = toIsoDate(h.checkIn);
        const savedOut = toIsoDate(h.checkOut);
        const followsItinerary = !isNightExtension && !!dayDate;
        const savedNights = followsItinerary && savedOut ? nightsBetween(savedIn ?? dayDate, savedOut) : null;
        const checkIn = ownDates || followsItinerary ? dayDate : savedIn ?? dayDate;
        const checkOut = ownDates ? null : followsItinerary ? (savedNights ? addDaysIso(dayDate as string, savedNights) : savedOut && !savedIn ? savedOut : null) : savedOut;
        const explicitNights = nightsBetween(checkIn, checkOut);

        // A multi-day hotel package ("2N/3D") keeps the guests in the hotel for all its nights, although it sits on ONE
        // itinerary day (its other days are blank booking days with no hotel line of their own). When the same package is
        // picked again on a following day inside its span, that day is part of the same stay — not a second package.
        const vendorKey = String(h.vendorId);
        const insideEarlierPackage = !isNightExtension && (packageClaimedUntilDay.get(vendorKey) ?? 0) > dayNumber;
        const packageNights = isNightExtension || insideEarlierPackage ? 0 : packageNightsOf(h, day);
        const nights = isNightExtension ? 1 : Math.max(1, explicitNights ?? 0, packageNights);
        if (!isNightExtension && nights > 1) {
          packageClaimedUntilDay.set(vendorKey, Math.max(packageClaimedUntilDay.get(vendorKey) ?? 0, dayNumber + nights));
        }

        const packages: string[] = (h.packageLines ?? []).length
          ? (h.packageLines as any[]).map((p) => (p?.duration ? `${p.name} (${p.duration})` : p?.name)).filter(Boolean)
          : (h.mealLines ?? []).map((m: any) => m?.name).filter(Boolean);
        const addOns: string[] = (h.productLines ?? []).map((p: any) => p?.name).filter(Boolean);
        // A hotel line with NO room (only a package / meals & extras, e.g. a sound bath at a wellness centre while the
        // guests sleep at another hotel the same day) must not be given the booking's rooming list or the hotel's room
        // rates — no rooms means no "ROOMS REQUIRED" / "ROOM CATEGORY" lines and "Date of Service" instead of arrival /
        // departure dates (see buildStayGroupDetailsHtml).
        const servicesOnly = isServicesOnlyHotel(h, day?.hotelSelections ?? []);
        // Edit / Amend update the booking's rooming list, not the room selection stored on the trip's hotel stays — so a
        // stay follows the rooming list (like the itinerary table on the booking page) unless it is a Pre / Post night,
        // a package stay, or has its own rooms.
        const useRoomingList = followsRoomingList(booking, h, isNightExtension, servicesOnly);
        const details = [
          ...(servicesOnly ? [] : roomLines(booking, h, useRoomingList)),
          ...(packages.length ? [`Meal plan / package: ${packages.join(', ')}`] : []),
          ...(addOns.length ? [`Add-ons: ${addOns.join(', ')}`] : []),
        ];
        const rooms = servicesOnly ? [] : roomCounts(booking, h, day?.hotelSelections ?? []);
        // The "· N nights" label shows when the line spans more than one night (package / explicit range) — as before for explicit ranges.
        const showNights = nights > 1 || explicitNights != null;
        pushLine(out, { ...ctx, date: checkIn, endDate: checkOut, stayNights: nights, nightKind: isNightExtension ? day._nightExtension : null, nightRooms: isNightExtension ? nightRoomsForEmail(h) : null, nightFinalized: isNightExtension ? activeStayFinalization(h) !== null : false, vendorId: h.vendorId, vendorName: h.vendorName ?? 'Hotel' }, {
          // An extra Pre / Post night says so in the services table; the itinerary's own nights are labelled as before.
          service: isNightExtension
            ? `Accommodation · ${day._nightExtension === 'pre' ? 'Pre-night' : 'Post-night'}`
            : showNights
              ? `Accommodation · ${nights} night${nights === 1 ? '' : 's'}`
              : 'Accommodation',
          details,
          notes: h.notes,
          stay: { rooms, mealPlans: mealPlansOf(h, rooms.map((r) => r.name)), category: roomCategoryOf(h, rooms.length > 0) },
          packageServices: isNightExtension ? [] : packageServicesOf(h),
        });
      }
    }

    if (section === 'transport') {
      for (const t of day?.transportSelections ?? []) {
        if (!t?.vendorId) continue;
        const qty = Math.max(1, Number(t._vehicleQty) || 1);
        const vehicle = t.vehicleTypeName ? `${t.vehicleTypeName}${qty > 1 ? ` × ${qty}` : ''}` : null;
        pushLine(out, { ...ctx, date: dayDate, endDate: null, vendorId: t.vendorId, vendorName: t.vendorName ?? 'Transport', dayTitle: dayTitleOf(day) }, {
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
      (day?.airlineSelections ?? []).forEach((a: any, i: number) => {
        if (!a?.vendorId) return;
        pushLine(
          out,
          { ...ctx, date: dayDate, endDate: null, vendorId: a.vendorId, vendorName: a.vendorName ?? 'Airline', lineKey: `${dayNumber}:${i}` },
          {
            service: a.sectorName || 'Flight',
            details: a.flightNumber ? [`Flight: ${a.flightNumber}`] : [],
            notes: a.notes,
          },
        );
      });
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

/**
 * Arrival / departure dates of the MAIN itinerary (yyyy-MM-dd) when the booking carries extra Pre / Post nights.
 *
 * `departure` / `returnDate` are the booking's own dates, which already include the extra nights (they move earlier for
 * Pre nights and later for Post nights). The itinerary's own arrival is the first day after the Pre nights, its own departure
 * the last day before the Post nights. An Airport departure day is an added day too (it is stored AFTER the Post nights), so
 * it never counts as the itinerary's last day — otherwise the Post nights would be counted into the departure date.
 * Without any Pre / Post night the booking's dates are returned unchanged.
 */
export function mainItineraryDates(
  days: any[],
  departure: string | null,
  returnDate: string | null,
): { start: string | null; end: string | null } {
  let start = departure;
  let end = returnDate;
  const snapshotDays = Array.isArray(days) ? days : [];
  if (!start || !snapshotDays.some((d) => d?._nightExtension === 'pre' || d?._nightExtension === 'post')) return { start, end };

  const numbered = snapshotDays.map((d, i) => ({
    n: Number(d?.dayNumber) || i + 1,
    kind: d?._nightExtension as string | undefined,
    airportDeparture: d?._airportTransfer === 'departure',
  }));
  const own = numbered.filter((d) => d.kind !== 'pre' && d.kind !== 'post').map((d) => d.n);
  if (own.length === 0) return { start, end };
  const ownForDeparture = numbered.filter((d) => d.kind !== 'pre' && d.kind !== 'post' && !d.airportDeparture).map((d) => d.n);
  const first = Math.min(...own);
  const last = Math.max(...(ownForDeparture.length > 0 ? ownForDeparture : own));
  const base = start;
  if (numbered.some((d) => d.kind === 'pre')) start = addDaysIso(base, first - 1);
  if (numbered.some((d) => d.kind === 'post')) end = addDaysIso(base, last - 1);
  return { start, end };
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

/** The hotel name(s) of the itinerary table's Accommodation column for one day — each name once, comma-separated; '' when none. */
function dayAccommodationOf(day: any): string {
  const names = (Array.isArray(day?.hotelSelections) ? day.hotelSelections : [])
    .map((h: any) => (typeof h?.vendorName === 'string' ? h.vendorName.trim() : ''))
    .filter(Boolean);
  return [...new Set<string>(names)].join(', ');
}

// ── Transport: vehicles + vendors picked in the Vehicle Number column ──────────

/** What the email needs of one transport supplier-status row of the itinerary table (BookingSupplierStatus). */
export interface TransportAssignmentRow {
  dayNumber: number | null;
  /** The pick-up time ("HH:mm") set for this booking's line, and the service it was set for. */
  pickupTime?: string | null;
  pickupTimeServiceId?: string | null;
  vehicleAssignments?:
    | {
        vehicleNumber?: string | null;
        roadCaptainName?: string | null;
        vehicleTypeName?: string | null;
        vendorId?: string | null;
        vendorName?: string | null;
      }[]
    | null;
}

/**
 * The transport lines of the booking for the email dialog:
 *   - every transport service of the itinerary (exactly collectVendorLines(booking, 'transport')), each now carrying its
 *     `vehicles` (Vehicle Booked / Vehicle Number / Road Captain from the itinerary table), and
 *   - one extra line per vendor that was picked in the Vehicle Number column of the table (`viaVehicle`), with the
 *     vehicle(s) that vendor was given.
 * `rows` = the booking's transport supplier-status rows, in the order BookingSupplierStatusService.list returns them
 * (the Nth transport selection of a day pairs with the Nth row of that day, like the itinerary table does).
 */
export function collectTransportEmailLines(
  booking: Booking,
  rows: TransportAssignmentRow[],
  /** Ticketing's flight details by line key — adds the flight lines to transport lines that share a date with a flight. */
  ticketing: Map<string, FlightTicketingInfo> = new Map(),
): VendorEmailLine[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const base = collectVendorLines(booking, 'transport');
  const departure = toIsoDate(booking.departureDate);
  const distinctPackages = new Set(days.map(dayPackageId).filter((id): id is string => !!id));
  const isMulti = distinctPackages.size > 1;

  const rowsByDay = new Map<number, TransportAssignmentRow[]>();
  for (const r of rows ?? []) {
    if (r.dayNumber == null) continue;
    if (!rowsByDay.has(r.dayNumber)) rowsByDay.set(r.dayNumber, []);
    rowsByDay.get(r.dayNumber)!.push(r);
  }
  const trim = (v: unknown) => String(v ?? '').trim();
  /** The slots (vehicles) of one transport selection: at least its quantity, more when the table holds more. */
  const slotsOf = (t: any, row: TransportAssignmentRow | undefined) => {
    const list = row?.vehicleAssignments ?? [];
    return Array.from({ length: Math.max(vehicleQty(t?._vehicleQty), list.length) }, (_, k) => list[k] ?? null);
  };
  /** The line's pick-up time as the itinerary table shows it: the time set on the booking's line (when it is for the same service), else '' (the service's own time is looked up by the caller). */
  const pickupOf = (t: any, row: TransportAssignmentRow | undefined): { time: string; serviceId: string } => {
    const serviceId = trim(t?.serviceId);
    const set = trim(row?.pickupTime);
    const own = !!set && (!trim(row?.pickupTimeServiceId) || trim(row?.pickupTimeServiceId) === serviceId);
    return { time: own && PICKUP_RE.test(set) ? set : '', serviceId };
  };
  const infoOf = (t: any, a: ReturnType<typeof slotsOf>[number]): VendorVehicleInfo => ({
    vehicleBooked: trim(a?.vehicleTypeName) || trim(t?.vehicleTypeName),
    vehicleNumber: trim(a?.vehicleNumber),
    roadCaptain: trim(a?.roadCaptainName),
  });

  // 1) The itinerary's own transport lines: attach their vehicles. collectVendorLines skips selections without a vendor,
  //    so the Nth line of a day is the Nth selection of that day that has a vendor.
  const linesByDay = new Map<number, VendorEmailLine[]>();
  for (const l of base) {
    if (!linesByDay.has(l.dayNumber)) linesByDay.set(l.dayNumber, []);
    linesByDay.get(l.dayNumber)!.push(l);
  }
  const extra: VendorEmailLine[] = [];
  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    const selections: any[] = Array.isArray(day?.transportSelections) ? day.transportSelections : [];
    const withVendor = selections.map((t, i) => ({ t, i })).filter(({ t }) => !!t?.vendorId);
    const dayLines = linesByDay.get(dayNumber) ?? [];
    const dayRows = rowsByDay.get(dayNumber) ?? [];
    const accommodation = dayAccommodationOf(day);
    for (const line of dayLines) line.accommodation = accommodation;

    dayLines.forEach((line, n) => {
      const sel = withVendor[n];
      if (!sel) return;
      // A slot given to ANOTHER vendor belongs to that vendor's email, not to this service's.
      line.vehicles = slotsOf(sel.t, dayRows[sel.i])
        .filter((a) => !a?.vendorId || a.vendorId === line.vendorId)
        .map((a) => infoOf(sel.t, a));
      const pk = pickupOf(sel.t, dayRows[sel.i]);
      line.pickupTime = pk.time;
      line.pickupServiceId = pk.serviceId;
    });

    // 2) Vendors picked in the Vehicle Number column: one line per (transport line, vendor).
    const chosenDate = toIsoDate(day?._additionalDate);
    const dayDate = chosenDate ?? (departure ? addDaysIso(departure, dayDateOffset(day, dayNumber)) : null);
    selections.forEach((t, i) => {
      const byVendor = new Map<string, { name: string; vehicles: VendorVehicleInfo[] }>();
      for (const a of slotsOf(t, dayRows[i])) {
        const vendorId = trim(a?.vendorId);
        if (!a || !vendorId || vendorId === trim(t?.vendorId)) continue;
        if (!byVendor.has(vendorId)) byVendor.set(vendorId, { name: trim(a.vendorName) || 'Transport', vehicles: [] });
        byVendor.get(vendorId)!.vehicles.push(infoOf(t, a));
      }
      for (const [vendorId, v] of byVendor) {
        const booked = [...new Set(v.vehicles.map((x) => x.vehicleBooked).filter(Boolean))];
        const pk = pickupOf(t, dayRows[i]);
        extra.push({
          section: 'transport',
          dayNumber,
          date: dayDate,
          endDate: null,
          itineraryId: isMulti ? dayPackageId(day) : null,
          itineraryTitle: isMulti ? (day?.packageTitle ?? null) : null,
          overlapItineraryId: isMulti ? (day?._overlapPackageItineraryId ?? null) : null,
          vendorId,
          vendorName: v.name,
          service: trim(t?.serviceName) || trim(t?.vendorName) || 'Transport',
          details: booked.length ? [`Vehicle: ${booked.join(', ')}${v.vehicles.length > 1 ? ` × ${v.vehicles.length}` : ''}`] : [],
          notes: null,
          vehicles: v.vehicles,
          dayTitle: dayTitleOf(day),
          accommodation,
          viaVehicle: true,
          pickupTime: pk.time,
          pickupServiceId: pk.serviceId,
        });
      }
    });
  });

  const all = [...base, ...extra];

  // Flights of the itinerary on the date of each transport line (departure or arrival date; a flight with no date of its own
  // is on its day's date). Shown under the vehicle lines of the transport emails.
  const flights: { dep: string | null; arr: string | null; info: VendorFlightInfo }[] = [];
  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    const chosenDate = toIsoDate(day?._additionalDate);
    const dayDate = chosenDate ?? (departure ? addDaysIso(departure, dayDateOffset(day, dayNumber)) : null);
    (Array.isArray(day?.airlineSelections) ? day.airlineSelections : []).forEach((a: any, i: number) => {
      if (!a) return;
      const tk = ticketing.get(`${dayNumber}:${i}`);
      const time = (v: unknown) => (PICKUP_RE.test(trim(v)) ? trim(v) : '');
      flights.push({
        dep: toIsoDate(a.flightDate) ?? dayDate,
        arr: toIsoDate(a.flightArrivalDate),
        info: {
          flightNumber: trim(a.flightNumber) || trim(tk?.flightNumber) || trim(tk?.departureFlightNumber) || trim(tk?.arrivalFlightNumber),
          departureTime: time(tk?.departureTime) || time(a.flightTime),
          arrivalTime: time(tk?.arrivalTime),
        },
      });
    });
  });
  if (flights.length > 0) {
    for (const l of all) {
      if (!l.date) continue;
      const hit = flights.filter((f) => f.dep === l.date || f.arr === l.date).map((f) => f.info);
      if (hit.length > 0) l.flights = hit;
    }
  }

  return all;
}

/** 24-hour "HH:mm". */
const PICKUP_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
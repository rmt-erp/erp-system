import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingSupplierStatus, SupplierType } from '../entities/booking-supplier-status.entity';
import { BookingsService } from './bookings.service';
import { resolveBookingWorkingDays } from '../utils/booking-itinerary-pdf.util';
import { toIsoDate } from '../utils/booking-trip-amend.util';
import { planningDayDate } from '../utils/planning-day-date.util';
import { vehicleQty } from '../utils/booking-vehicle.util';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { InhouseVehicle, RoadCaptain } from '../../inventory/entities/inventory.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Service } from '../../services/entities/service.entity';

/** Status of one transport line in the Itinerary table. 'pending' also stands for a line that has no status row yet. */
export type TransportLineStatus = 'pending' | 'booked' | 'planned' | 'confirmed' | 'cancelled';
const LINE_STATUS_ORDER: TransportLineStatus[] = ['booked', 'confirmed', 'pending', 'planned', 'cancelled'];

/** One road captain / vehicle type / vehicle number on a booking, and the itinerary days it covers. */
export interface TransportPlanningItem {
  name: string;
  dayNumbers: number[];
}

/** One booked vehicle on one date: its road captain, type, number and the status of its transport line. */
export interface TransportPlanningVehicle {
  roadCaptain: string;
  vehicle: string;
  vehicleNumber: string;
  status: TransportLineStatus;
}

/** Everything planned on one booking for one date. */
export interface TransportPlanningDay {
  /** yyyy-MM-dd, or null when the booking has no travel date. */
  date: string | null;
  dayNumbers: number[];
  vehicles: TransportPlanningVehicle[];
}

/** What one column of the Transport Planning sheet shows for a booking. */
export interface TransportPlanningCell {
  /** How many vehicle slots the itinerary has (summed over its days; a line with quantity 2 is 2 slots). */
  slots: number;
  /** Distinct values picked for those slots. */
  items: TransportPlanningItem[];
  /** How many of the slots have nothing picked yet. */
  unassigned: number;
}

export interface TransportPlanningRow {
  bookingId: string;
  /** Booking ref number (QT ref), e.g. 026QT0001. */
  bookingNumber: string | null;
  /** Trip code / booking file name, e.g. GPAANEA270103-O1. */
  bookingFileName: string | null;
  agencyName: string | null;
  /** yyyy-MM-dd */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
  paxSize: number;
  /** Dates (yyyy-MM-dd, sorted) of the itinerary days that have a transport line on them. */
  transportDates: string[];
  /** The same plan split by date, in date order — the sheet shows one row per entry. */
  days: TransportPlanningDay[];
  /** Road captain picked for each booked vehicle. */
  roadCaptain: TransportPlanningCell;
  /** Booked vehicle type (e.g. Hiace, Land Cruiser). */
  vehicle: TransportPlanningCell;
  /** Vehicle (plate) number picked for each booked vehicle. */
  vehicleNumber: TransportPlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /**
   * Status of each transport line shown on this row, as set in the booking's Itinerary table (Transport → Status).
   * Every transport line is on the sheet whatever its status ('pending' also covers a line with no status row yet).
   * `count` = how many transport lines have that status.
   */
  transportStatus: { status: TransportLineStatus; count: number }[];
  /** Invoice tracking status of the booking, or null (no longer shown on the sheet; kept for API compatibility). */
  invoiceStatus: Booking['invoiceStatus'];
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

const isCancelledBooking = (b: any): boolean => /^cancel+ed$/.test(norm(b?.status));

const emptyCell = (): TransportPlanningCell => ({ slots: 0, items: [], unassigned: 0 });

/**
 * Transport Planning sheet (Resource Planning → Transport Planning): one row per booking with the road captain,
 * booked vehicle and vehicle number planned on it.
 *
 * READ-ONLY. Nothing here writes to the database.
 *
 * EVERY transport line is on the sheet, whatever its Itinerary-table status (Pending, Booked, Planned, Confirmed) —
 * except Cancelled lines. Cancelled and trashed bookings, and bookings with no transport line at all, are left out.
 *
 * Bookings: every booking except cancelled and trashed ones (all booking types), for every user — like the Guide
 * Planning sheet, it is NOT narrowed to "my bookings" the way the All Bookings list is. Vehicles are worked
 * out exactly the way the booking's Itinerary table does it: the Nth transport selection of a day is paired with the
 * Nth transport supplier-status row of that day, and that row's vehicleAssignments[k] holds the road captain,
 * vehicle type and vehicle number of vehicle k (a selection with quantity 2 has 2 vehicles).
 */
@Injectable()
export class TransportPlanningService {
  constructor(
    private readonly bookingsService: BookingsService,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingSupplierStatus)
    private readonly statusRepo: Repository<BookingSupplierStatus>,
    @InjectRepository(RoadCaptain)
    private readonly roadCaptainRepo: Repository<RoadCaptain>,
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
    @InjectRepository(InhouseVehicle)
    private readonly inhouseVehicleRepo: Repository<InhouseVehicle>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
  ) {}

  /** Transport Movement filter lists: every active inventory vehicle number and every vendor of the Transport category. */
  async movementOptions(): Promise<{ vehicleNumbers: string[]; vendors: string[] }> {
    const [vehicles, vendors] = await Promise.all([
      this.inhouseVehicleRepo.find({ where: { isActive: true } }),
      this.vendorRepo.find({ relations: ['category'], select: { id: true, name: true, category: { id: true, name: true } } }),
    ]);
    const sorted = (list: string[]) => [...new Set(list.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return {
      vehicleNumbers: sorted(vehicles.map((v) => String(v.vehicleNumber ?? '').trim())),
      vendors: sorted(
        vendors
          .filter((v) => String(v.category?.name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'transport')
          .map((v) => String(v.name ?? '').trim()),
      ),
    };
  }

  /** Transport Movement page: one row per transport line per day (split when its vehicles differ). Read-only. */
  async movements() {
    const all = await this.bookingRepo.find();
    const live: any[] = all.filter((b) => b.status !== BookingStatus.CANCELLED && !isCancelledBooking(b));
    // Sales team = the booking's creator, as on Transport Planning.
    await this.bookingsService.attachCreatorNames(live);
    const rowsByBooking = new Map<string, BookingSupplierStatus[]>();
    for (let i = 0; i < live.length; i += 500) {
      const rows = await this.statusRepo.find({
        where: { bookingId: In(live.slice(i, i + 500).map((b) => b.id)), supplierType: SupplierType.TRANSPORT },
        order: { dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
      });
      for (const r of rows) rowsByBooking.set(r.bookingId, [...(rowsByBooking.get(r.bookingId) ?? []), r]);
    }
    const times = new Map<string, string>();
    for (const s of await this.serviceRepo.find({ select: { id: true, pickupTime: true } })) {
      if (s.pickupTime) times.set(s.id, s.pickupTime);
    }

    const out: any[] = [];
    for (const b of live) {
      let days: any[] = [];
      try {
        days = resolveBookingWorkingDays(b);
      } catch {
        continue; // unreadable days must not break the whole page
      }
      const byNumber = new Map<number, any>(days.map((d, i) => [Number(d?.dayNumber ?? i + 1), d]));
      const last = Math.max(0, ...byNumber.keys());
      const hotels = (day: any) =>
        [...new Set((day?.hotelSelections ?? []).map((h: any) => String(h?.vendorName ?? '').trim()).filter(Boolean))].join(', ');

      for (const [dayNumber, day] of byNumber) {
        const dayRows = (rowsByBooking.get(b.id) ?? []).filter((r) => r.dayNumber === dayNumber);
        (day?.transportSelections ?? []).forEach((t: any, i: number) => {
          const row = dayRows[i]; // Nth selection of the day ↔ Nth transport row, as on the Itinerary table
          const status = norm(row?.status) || 'pending';
          if (/^cancel+ed$/.test(status)) return;

          const serviceId = t?.serviceId ? String(t.serviceId) : '';
          const override =
            row?.pickupTime && (!row.pickupTimeServiceId || row.pickupTimeServiceId === serviceId) ? row.pickupTime : '';

          const assignments: any[] = Array.isArray(row?.vehicleAssignments) ? row!.vehicleAssignments! : [];
          const vehicles = new Map<string, { type: string; number: string; vendor: string; count: number }>();
          for (let k = 0; k < Math.max(vehicleQty(t?._vehicleQty), assignments.length); k++) {
            const a = assignments[k] ?? {};
            const type = String(a.vehicleTypeName || t?.vehicleTypeName || '').trim();
            const number = String(a.vehicleNumber ?? '').trim();
            const vendor = number ? '' : String(a.vendorName ?? '').trim();
            const key = `${type}|${number}|${vendor}`.toLowerCase();
            const found = vehicles.get(key);
            if (found) found.count += 1;
            else vehicles.set(key, { type, number, vendor, count: 1 });
          }

          // Date, worked out the same way as on the Itinerary table.
          let date: string | null = String(day?._additionalDate ?? '').slice(0, 10) || null;
          const start = toIsoDate(b.departureDate);
          if (!date && start) {
            const post = day?._nightExtension === 'post';
            const end = toIsoDate(b.returnDate);
            const d = new Date(`${start}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() + Math.max(0, dayNumber - (post ? 2 : 1)));
            date = end && dayNumber === last && !post ? end : d.toISOString().slice(0, 10);
          }

          [...vehicles.values()].forEach((v, n) =>
            out.push({
              id: `${b.id}:${dayNumber}:${i}:${n}`,
              bookingId: b.id,
              bookingNumber: b.bookingNumber || null,
              bookingFileName: b.bookingFileName || null,
              agencyName: b.agentName || null,
              date,
              time: override || times.get(serviceId) || null,
              from: hotels(byNumber.get(dayNumber - 1)),
              to: hotels(day),
              serviceName: t?.serviceName || null,
              pax: Number(b.paxSize ?? b.adultsCount ?? 0) || 0,
              vehicleType: v.type,
              vehicleNumber: v.number,
              vendorName: v.vendor,
              salesTeam: b.createdByName || null,
              count: v.count,
              status,
            }),
          );
        });
      }
    }
    return out.sort((a, b) => `${a.date ?? '9999'} ${a.time ?? '99'}`.localeCompare(`${b.date ?? '9999'} ${b.time ?? '99'}`));
  }

  // `_currentUser` is accepted for the controller but no longer narrows the sheet: the planning sheet lists every booking.
  // `onDate` (yyyy-MM-dd): only the transport of that one day, and only the bookings that have any on it.
  async list(_currentUser?: RequestUser, onDate?: string): Promise<TransportPlanningRow[]> {
    // 1. EVERY booking — standard, block and extra-sale bookings alike, whoever created it and whichever list it
    //    appears in — except cancelled ones. (Not BookingsService#findAll: that is the All Bookings LIST, which only
    //    returns the bookings a user created / is assigned to, skips room-block bookings here and hides the bookings of
    //    linked extra sales, so the sheet used to miss bookings.) Trashed bookings stay out: TypeORM hides soft-deleted
    //    rows by itself. This sheet is read-only and only shows what the booking's Itinerary table already holds.
    const everything = await this.bookingRepo.find({ order: { departureDate: 'ASC', createdAt: 'DESC', id: 'ASC' } });
    // Cancelled trips are not part of the plan.
    const live: any[] = everything.filter((b) => b.status !== BookingStatus.CANCELLED && !isCancelledBooking(b));
    if (!live.length) return [];
    // Display name of each booking's creator (the Sales team column) — one bulk lookup, never breaks the sheet.
    await this.bookingsService.attachCreatorNames(live);

    // Road captains by id — only used when an assignment saved the id without the name.
    const captainNameById = new Map<string, string>();
    try {
      for (const c of await this.roadCaptainRepo.find()) {
        if (c.id && c.name) captainNameById.set(c.id, c.name);
      }
    } catch {
      /* no inventory lookup → only the saved names are shown */
    }

    // 2. Transport supplier-status rows of those bookings, in the same order BookingSupplierStatusService#list uses.
    const rowsByBooking = new Map<string, BookingSupplierStatus[]>();
    const ids = live.map((b) => b.id as string);
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const rows = await this.statusRepo.find({
        where: { bookingId: In(chunk), supplierType: SupplierType.TRANSPORT },
        order: { dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
      });
      for (const r of rows) {
        const arr = rowsByBooking.get(r.bookingId);
        if (arr) arr.push(r);
        else rowsByBooking.set(r.bookingId, [r]);
      }
    }

    // 3. One row per booking, earliest trip first (the page re-orders upcoming vs past). Same-date rows are ordered by
    //    agency, then file name, so the order never jumps around.
    const ordered = [...live].sort((a, b) => {
      const da = toIsoDate(a.departureDate) ?? '9999-12-31';
      const db = toIsoDate(b.departureDate) ?? '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return (
        String(a.agentName ?? '').localeCompare(String(b.agentName ?? '')) ||
        String(a.bookingFileName ?? '').localeCompare(String(b.bookingFileName ?? '')) ||
        String(a.id).localeCompare(String(b.id))
      );
    });
    const out: TransportPlanningRow[] = [];
    for (const b of ordered) {
      const { roadCaptain, vehicle, vehicleNumber, transportStatus, transportDates, days } = this.vehiclesOf(
        b,
        rowsByBooking.get(b.id) ?? [],
        captainNameById,
        onDate,
      );
      // No transport line at all on the itinerary → nothing to plan for this booking.
      if (transportStatus.length === 0) continue;
      out.push({
        bookingId: b.id,
        bookingNumber: b.bookingNumber || null,
        bookingFileName: b.bookingFileName || null,
        agencyName: b.agentName || null,
        departureDate: toIsoDate(b.departureDate),
        returnDate: toIsoDate(b.returnDate),
        paxSize: Number(b.paxSize ?? b.adultsCount ?? 0) || 0,
        transportDates,
        days,
        roadCaptain,
        vehicle,
        vehicleNumber,
        salesTeam: b.createdByName || null,
        transportStatus,
        invoiceStatus: b.invoiceStatus ?? null,
        bookingStatus: String(b.status),
      });
    }
    return out;
  }

  private vehiclesOf(
    booking: any,
    transportRows: BookingSupplierStatus[],
    captainNameById: Map<string, string>,
    onDate?: string,
  ): {
    roadCaptain: TransportPlanningCell;
    vehicle: TransportPlanningCell;
    vehicleNumber: TransportPlanningCell;
    transportStatus: { status: TransportLineStatus; count: number }[];
    transportDates: string[];
    days: TransportPlanningDay[];
  } {
    const lineStatuses = new Map<TransportLineStatus, number>();
    const roadCaptain = emptyCell();
    const vehicle = emptyCell();
    const vehicleNumber = emptyCell();

    let days: any[] = [];
    try {
      days = resolveBookingWorkingDays(booking);
    } catch {
      /* a booking whose days cannot be read simply shows no vehicles — never break the whole sheet */
    }

    // key (lower-cased value) → entry, per column, so the same value on several days is one entry.
    const seen = {
      roadCaptain: new Map<string, TransportPlanningItem>(),
      vehicle: new Map<string, TransportPlanningItem>(),
      vehicleNumber: new Map<string, TransportPlanningItem>(),
    };

    const add = (cell: TransportPlanningCell, map: Map<string, TransportPlanningItem>, value: string, dayNumber: number) => {
      cell.slots += 1;
      if (!value) {
        cell.unassigned += 1;
        return;
      }
      const key = norm(value);
      const existing = map.get(key);
      if (existing) {
        if (!existing.dayNumbers.includes(dayNumber)) existing.dayNumbers.push(dayNumber);
      } else {
        const created = { name: value, dayNumbers: [dayNumber] };
        map.set(key, created);
        cell.items.push(created);
      }
    };

    const lastDayNumber = Math.max(0, ...days.map((d, idx) => Number(d?.dayNumber ?? idx + 1)));
    const dates = new Set<string>();
    // By date; two itinerary days on the same date share an entry. Undated days stay apart.
    const byDate = new Map<string, TransportPlanningDay>();

    days.forEach((day, idx) => {
      const dayNumber: number = day?.dayNumber ?? idx + 1;
      const date = planningDayDate(booking, day, Number(dayNumber), lastDayNumber);
      if (onDate && date !== onDate) return;
      const rowsForDay = transportRows.filter((r) => r.dayNumber === dayNumber);

      (day?.transportSelections ?? []).forEach((t: any, i: number) => {
        // Pairing is positional: the Nth selection of the day ↔ the Nth transport row of the day.
        const row = rowsForDay[i];
        // Every transport line counts, whatever its status. A line with no status row yet is treated as pending.
        const raw = norm(row?.status);
        // Cancelled transport lines are not part of the plan — left out.
        if (/^cancel+ed$/.test(raw)) return;
        const status: TransportLineStatus = (LINE_STATUS_ORDER as string[]).includes(raw) ? (raw as TransportLineStatus) : 'pending';
        lineStatuses.set(status, (lineStatuses.get(status) ?? 0) + 1);
        if (date) dates.add(date);
        const key = date ?? `day-${dayNumber}`;
        const entry: TransportPlanningDay = byDate.get(key) ?? { date: date ?? null, dayNumbers: [], vehicles: [] };
        byDate.set(key, entry);
        if (!entry.dayNumbers.includes(Number(dayNumber))) entry.dayNumbers.push(Number(dayNumber));

        const assignments = Array.isArray(row?.vehicleAssignments) ? row!.vehicleAssignments! : [];
        const qty = Math.max(vehicleQty(t?._vehicleQty), assignments.length);

        for (let k = 0; k < qty; k++) {
          const a: any = assignments[k] ?? {};
          const captain = String(a.roadCaptainName ?? '').trim() || (a.roadCaptainId ? captainNameById.get(a.roadCaptainId) ?? '' : '');
          // Vehicle type: the one picked for this vehicle, else the one on the itinerary line.
          const type = String(a.vehicleTypeName ?? '').trim() || String(t?.vehicleTypeName ?? '').trim();
          const number = String(a.vehicleNumber ?? '').trim();

          add(roadCaptain, seen.roadCaptain, captain, dayNumber);
          add(vehicle, seen.vehicle, type, dayNumber);
          add(vehicleNumber, seen.vehicleNumber, number, dayNumber);
          entry.vehicles.push({ roadCaptain: captain, vehicle: type, vehicleNumber: number, status });
        }
      });
    });

    const transportStatus = LINE_STATUS_ORDER
      .filter((s) => lineStatuses.has(s))
      .map((s) => ({ status: s, count: lineStatuses.get(s)! }));

    const byDay = [...byDate.values()].sort(
      (a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.dayNumbers[0] - b.dayNumbers[0],
    );
    return { roadCaptain, vehicle, vehicleNumber, transportStatus, transportDates: [...dates].sort(), days: byDay };
  }
}
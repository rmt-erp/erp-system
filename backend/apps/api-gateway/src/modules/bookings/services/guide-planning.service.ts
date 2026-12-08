import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingSupplierStatus, SupplierType } from '../entities/booking-supplier-status.entity';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { BookingsService } from './bookings.service';
import { resolveBookingWorkingDays } from '../utils/booking-itinerary-pdf.util';
import { toIsoDate } from '../utils/booking-trip-amend.util';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/** One guide / staff member planned on a booking, and the itinerary days they cover. */
export interface GuidePlanningPerson {
  name: string;
  dayNumbers: number[];
}

/** What one column of the Guide Planning sheet shows for a booking. */
export interface GuidePlanningCell {
  /** How many guide slots of this kind the itinerary has (summed over its days). */
  slots: number;
  /** Distinct people picked for those slots. */
  people: GuidePlanningPerson[];
  /** How many of the slots have no person picked yet. */
  unassigned: number;
}

export interface GuidePlanningRow {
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
  /** CEO / Tour Leader / Trekking Guide / City Guide … — every guide slot that is not an assistant. */
  guide: GuidePlanningCell;
  /** Assistant guide slots. */
  assistantGuide: GuidePlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /** Invoice tracking status of the booking (see INVOICE_TRACKING_STATUSES), or null. */
  invoiceStatus: Booking['invoiceStatus'];
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/** Porters are stored as guide selections too (same rule as the costing sheet's isPorterSelection). */
const isPorter = (g: any): boolean => norm(`${g?.serviceName ?? ''} ${g?.roleName ?? ''}`).includes('porter');

/** A "guide transport" selection is a vehicle charge, not a person (flag lives on the selection's rate rows). */
const isGuideTransport = (g: any): boolean =>
  Array.isArray(g?.guideStaffRates) && g.guideStaffRates.some((r: any) => !!r?.isGuideTransport);

const isAssistant = (g: any): boolean => {
  const text = norm(`${g?.roleName ?? g?._guideRole?.name ?? ''} ${g?.serviceName ?? ''}`);
  return /\bassistant\b|\basst\b/.test(text);
};

const emptyCell = (): GuidePlanningCell => ({ slots: 0, people: [], unassigned: 0 });

/**
 * Guide Planning sheet (Bookings → Guide Planning): one row per booking with the guides planned on it.
 *
 * READ-ONLY. Nothing here writes to the database.
 *
 * Bookings come from BookingsService#findAll — the same call (and the same visibility rules) the All Bookings
 * list uses — so a user only ever sees the bookings they could already open. Guides are worked out exactly the
 * way the booking's Itinerary table and BookingGuideEmailService do it: the Nth guide slot of a day is paired
 * with the Nth guide supplier-status row of that day, and the row's supplierName is the person chosen (it is
 * seeded with the guide SERVICE name, which does not count as a choice).
 */
@Injectable()
export class GuidePlanningService {
  constructor(
    private readonly bookingsService: BookingsService,
    @InjectRepository(BookingSupplierStatus)
    private readonly statusRepo: Repository<BookingSupplierStatus>,
  ) {}

  async list(currentUser?: RequestUser): Promise<GuidePlanningRow[]> {
    // 1. Every visible standard (non-block) booking, earliest arrival first. Paged so one huge response
    //    is never built in a single query.
    const PAGE = 200;
    const bookings: any[] = [];
    for (let page = 1; page <= 200; page++) {
      const res = await this.bookingsService.findAll(
        { bookingType: 'standard', sortBy: 'arrival', page, limit: PAGE } as BookingFilterDto,
        currentUser,
      );
      bookings.push(...res.data);
      if (page >= res.meta.totalPages) break;
    }
    const live = bookings.filter((b) => b.status !== BookingStatus.CANCELLED);
    if (!live.length) return [];

    // 2. Guide supplier-status rows of those bookings, in the same order BookingSupplierStatusService#list uses.
    const rowsByBooking = new Map<string, BookingSupplierStatus[]>();
    const ids = live.map((b) => b.id as string);
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const rows = await this.statusRepo.find({
        where: { bookingId: In(chunk), supplierType: SupplierType.GUIDE },
        order: { dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
      });
      for (const r of rows) {
        const arr = rowsByBooking.get(r.bookingId);
        if (arr) arr.push(r);
        else rowsByBooking.set(r.bookingId, [r]);
      }
    }

    // 3. One row per booking.
    return live.map((b) => {
      const { guide, assistantGuide } = this.guidesOf(b, rowsByBooking.get(b.id) ?? []);
      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber || null,
        bookingFileName: b.bookingFileName || null,
        agencyName: b.agentName || null,
        departureDate: toIsoDate(b.departureDate),
        returnDate: toIsoDate(b.returnDate),
        paxSize: Number(b.paxSize ?? b.adultsCount ?? 0) || 0,
        guide,
        assistantGuide,
        salesTeam: b.createdByName || null,
        invoiceStatus: b.invoiceStatus ?? null,
        bookingStatus: String(b.status),
      };
    });
  }

  private guidesOf(
    booking: any,
    guideRows: BookingSupplierStatus[],
  ): { guide: GuidePlanningCell; assistantGuide: GuidePlanningCell } {
    const guide = emptyCell();
    const assistantGuide = emptyCell();

    let days: any[] = [];
    try {
      days = resolveBookingWorkingDays(booking);
    } catch {
      /* a booking whose days cannot be read simply shows no guides — never break the whole sheet */
    }

    // key (lower-cased name) → person, per column, so the same guide on several days is one entry.
    const seen = { guide: new Map<string, GuidePlanningPerson>(), assistant: new Map<string, GuidePlanningPerson>() };

    days.forEach((day, idx) => {
      const dayNumber: number = day?.dayNumber ?? idx + 1;
      const rowsForDay = guideRows.filter((r) => r.dayNumber === dayNumber);

      (day?.guideSelections ?? []).forEach((g: any, i: number) => {
        // Pairing is positional, so every selection (porters included) must be counted before it is skipped.
        const row = rowsForDay[i];
        if (isPorter(g) || isGuideTransport(g)) return;
        if (String(row?.status) === 'cancelled') return;

        const assistant = isAssistant(g);
        const cell = assistant ? assistantGuide : guide;
        cell.slots += 1;

        const saved = (row?.supplierName ?? '').trim();
        if (!saved || norm(saved) === norm(g?.serviceName)) {
          cell.unassigned += 1;
          return;
        }
        const map = assistant ? seen.assistant : seen.guide;
        const key = norm(saved);
        const person = map.get(key);
        if (person) {
          if (!person.dayNumbers.includes(dayNumber)) person.dayNumbers.push(dayNumber);
        } else {
          const created = { name: saved, dayNumbers: [dayNumber] };
          map.set(key, created);
          cell.people.push(created);
        }
      });
    });

    return { guide, assistantGuide };
  }
}
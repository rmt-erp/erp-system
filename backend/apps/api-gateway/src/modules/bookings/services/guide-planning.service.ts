import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingSupplierStatus, SupplierType } from '../entities/booking-supplier-status.entity';
import { BookingsService } from './bookings.service';
import { BookingTourLeaderService } from './booking-tour-leader.service';
import { resolveBookingWorkingDays } from '../utils/booking-itinerary-pdf.util';
import { toIsoDate } from '../utils/booking-trip-amend.util';
import { planningDayDate } from '../utils/planning-day-date.util';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { GuideStaffMember } from '../../inventory/entities/inventory.entity';

/** One guide / staff member planned on a booking, and the itinerary days they cover. */
export interface GuidePlanningPerson {
  name: string;
  dayNumbers: number[];
}

/** Where the booking's budget stands. null = no budget yet. */
export type BudgetPlanningStatus = 'prepared' | 'approval_request' | 'approved' | 'denied';

/** The review decides first; without one, a budget with at least one line in it is "prepared". */
const budgetStatusOf = (b: any): BudgetPlanningStatus | null => {
  const data = b?.budgetData ?? {};
  if (data.prelimReview?.status === 'approved') return 'approved';
  if (data.prelimReview?.status === 'pending') return 'approval_request';
  if (data.prelimReview?.status === 'rejected') return 'denied';
  const hasLines = (budget: any) => (budget?.added?.length ?? 0) + (budget?.custom?.length ?? 0) > 0;
  return hasLines(data.preliminary) || hasLines(data.final) ? 'prepared' : null;
};

/** What one column of the Guide Planning sheet shows for a booking. */
export interface GuidePlanningCell {
  /** How many guide slots of this kind the itinerary has (summed over its days). */
  slots: number;
  /** Distinct people picked for those slots. */
  people: GuidePlanningPerson[];
  /** How many of the slots have no person picked yet. */
  unassigned: number;
}

/** The guides of one booking on one date. */
export interface GuidePlanningDay {
  /** yyyy-MM-dd, or null when the booking has no travel date. */
  date: string | null;
  dayNumbers: number[];
  guide: GuidePlanningCell;
  assistantGuide: GuidePlanningCell;
}

/** Adds one guide slot to a cell; an empty name is an unfilled slot. The same person is listed once. */
const addSlot = (cell: GuidePlanningCell, name: string, dayNumber: number) => {
  cell.slots += 1;
  if (!name) {
    cell.unassigned += 1;
    return;
  }
  const person = cell.people.find((p) => norm(p.name) === norm(name));
  if (!person) cell.people.push({ name, dayNumbers: [dayNumber] });
  else if (!person.dayNumbers.includes(dayNumber)) person.dayNumbers.push(dayNumber);
};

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
  /** Dates (yyyy-MM-dd, sorted) of the itinerary days that have a guide / assistant guide on them. */
  guideDates: string[];
  /** The same plan split by date, in date order — the sheet shows one row per entry. */
  days: GuidePlanningDay[];
  /** CEO / Tour Leader / Trekking Guide / City Guide … — every guide slot that is not an assistant. */
  guide: GuidePlanningCell;
  /** Assistant guide slots. */
  assistantGuide: GuidePlanningCell;
  /** Sales team member = the booking's creator. */
  salesTeam: string | null;
  /** Invoice tracking status of the booking (see INVOICE_TRACKING_STATUSES), or null. */
  invoiceStatus: Booking['invoiceStatus'];
  /** Status of the booking's budget, or null when none has been prepared. */
  budgetStatus: BudgetPlanningStatus | null;
  /** The booking's own status (draft / confirmed / …). */
  bookingStatus: string;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/**
 * Every name that says what KIND of slot a guide selection is: its role, the service it was picked from, and — only
 * when the selection carries no role of its own — the roles on its rate rows.
 */
const slotText = (g: any): string => {
  const role = String(g?.roleName ?? g?._guideRole?.name ?? '').trim();
  const rateRoles = role
    ? []
    : (Array.isArray(g?.guideStaffRates) ? g.guideStaffRates : []).map((r: any) => String(r?.roleName ?? '').trim());
  return norm([role, g?.serviceName, ...rateRoles].join(' '));
};

const hasPorter = (text: string): boolean => text.includes('porter');
const hasAssistant = (text: string): boolean => /\bassistants?\b|\basst\b|\basst\./.test(text);

/** Porters are stored as guide selections too (same rule as the costing sheet's isPorterSelection, widened to roles). */
const isPorter = (g: any): boolean => hasPorter(slotText(g));

/** A "guide transport" selection is a vehicle charge, not a person (flag lives on the selection's rate rows). */
const isGuideTransport = (g: any): boolean =>
  Array.isArray(g?.guideStaffRates) && g.guideStaffRates.some((r: any) => !!r?.isGuideTransport);

const isAssistant = (g: any): boolean => hasAssistant(slotText(g));

/** A booking whose status says "cancelled" (any spelling / case) is not planned at all. */
const isCancelledBooking = (b: any): boolean => /^cancel+ed$/.test(norm(b?.status));

const emptyCell = (): GuidePlanningCell => ({ slots: 0, people: [], unassigned: 0 });

/**
 * Guide Planning sheet (Bookings → Guide Planning): one row per booking with the guides planned on it.
 *
 * READ-ONLY. Nothing here writes to the database.
 *
 * Bookings: every booking except cancelled and trashed ones (all booking types), for every user — it is a shared
 * planning sheet, so it is NOT narrowed to "my bookings" like the All Bookings list. Guides are worked out exactly the
 * way the booking's Itinerary table and BookingGuideEmailService do it: the Nth guide slot of a day is paired
 * with the Nth guide supplier-status row of that day, and the row's supplierName is the person chosen (it is
 * seeded with the guide SERVICE name, which does not count as a choice).
 */
@Injectable()
export class GuidePlanningService {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly tourLeaders: BookingTourLeaderService,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingSupplierStatus)
    private readonly statusRepo: Repository<BookingSupplierStatus>,
    @InjectRepository(GuideStaffMember)
    private readonly guideStaffRepo: Repository<GuideStaffMember>,
  ) {}

  // `_currentUser` is accepted for the controller but no longer narrows the sheet: the planning sheet lists every booking.
  // `onDate` (yyyy-MM-dd): only the guides of that one day, and only the bookings that have any on it.
  async list(_currentUser?: RequestUser, onDate?: string): Promise<GuidePlanningRow[]> {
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

    // The role of every guide in the inventory (Guide Staff → Role), by lower-cased name: a person registered as an
    // "Assistant Guide" / "Porter" is classified by that, whatever the itinerary slot they were picked for is called.
    const staffRoleByName = new Map<string, string>();
    try {
      for (const m of await this.guideStaffRepo.find()) {
        const key = norm(m.guideName);
        if (key && m.roleName && !staffRoleByName.has(key)) staffRoleByName.set(key, norm(m.roleName));
      }
    } catch {
      /* no inventory lookup → fall back to the slot's own role / service name */
    }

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

    // 2b. Tour leader names typed into the Itinerary table's Guide column (day number → one name per tour leader).
    //     Only bookings that have any are looked up; a booking whose itinerary no longer has a tour leader gets none.
    const tourLeadersByBooking = new Map<string, Record<string, string[]>>();
    for (const b of live) {
      const raw = b.tourLeaderAssignments;
      if (!raw || typeof raw !== 'object' || Object.keys(raw).length === 0) continue;
      try {
        const { assignments } = await this.tourLeaders.get(b);
        if (Object.keys(assignments).length) tourLeadersByBooking.set(b.id, assignments);
      } catch {
        /* never break the sheet over a tour leader lookup */
      }
    }

    // 3. One row per booking — never merged: two agencies using the same guide on the same date are two bookings,
    //    so they are two rows. Same-date rows are ordered by agency, then file name, so the order never jumps around.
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
    const sheet = ordered.map((b) => {
      const { guide, assistantGuide, guideDates, days } = this.guidesOf(
        b,
        rowsByBooking.get(b.id) ?? [],
        staffRoleByName,
        tourLeadersByBooking.get(b.id) ?? {},
        onDate,
      );
      return {
        bookingId: b.id,
        bookingNumber: b.bookingNumber || null,
        bookingFileName: b.bookingFileName || null,
        agencyName: b.agentName || null,
        departureDate: toIsoDate(b.departureDate),
        returnDate: toIsoDate(b.returnDate),
        paxSize: Number(b.paxSize ?? b.adultsCount ?? 0) || 0,
        guideDates,
        days,
        guide,
        assistantGuide,
        salesTeam: b.createdByName || null,
        invoiceStatus: b.invoiceStatus ?? null,
        budgetStatus: budgetStatusOf(b),
        bookingStatus: String(b.status),
      };
    });
    return onDate ? sheet.filter((r) => r.guideDates.length > 0) : sheet;
  }

  private guidesOf(
    booking: any,
    guideRows: BookingSupplierStatus[],
    staffRoleByName: Map<string, string>,
    tourLeaderNames: Record<string, string[]> = {},
    onDate?: string,
  ): { guide: GuidePlanningCell; assistantGuide: GuidePlanningCell; guideDates: string[]; days: GuidePlanningDay[] } {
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

    // Day number → day, for dating. The stored snapshot first, the working days shown here win.
    const dayByNumber = new Map<number, any>();
    (Array.isArray(booking?.itinerarySnapshot) ? booking.itinerarySnapshot : []).forEach((d: any, idx: number) =>
      dayByNumber.set(Number(d?.dayNumber) || idx + 1, d),
    );
    days.forEach((d, idx) => dayByNumber.set(Number(d?.dayNumber ?? idx + 1), d));
    const lastDayNumber = Math.max(0, ...days.map((d, idx) => Number(d?.dayNumber ?? idx + 1)));
    const dateOf = (dayNumber: number) => planningDayDate(booking, dayByNumber.get(dayNumber), dayNumber, lastDayNumber);
    const dates = new Set<string>();
    const addDate = (dayNumber: number) => {
      const date = dateOf(dayNumber);
      if (date) dates.add(date);
    };
    // By date; two itinerary days on the same date share an entry. Undated days stay apart.
    const byDate = new Map<string, GuidePlanningDay>();
    const dayEntry = (dayNumber: number): GuidePlanningDay => {
      const date = dateOf(dayNumber);
      const key = date ?? `day-${dayNumber}`;
      const entry: GuidePlanningDay = byDate.get(key) ?? { date: date ?? null, dayNumbers: [], guide: emptyCell(), assistantGuide: emptyCell() };
      byDate.set(key, entry);
      if (!entry.dayNumbers.includes(dayNumber)) entry.dayNumbers.push(dayNumber);
      return entry;
    };

    days.forEach((day, idx) => {
      const dayNumber: number = day?.dayNumber ?? idx + 1;
      if (onDate && dateOf(dayNumber) !== onDate) return;
      const rowsForDay = guideRows.filter((r) => r.dayNumber === dayNumber);

      (day?.guideSelections ?? []).forEach((g: any, i: number) => {
        // Pairing is positional, so every selection (porters included) must be counted before it is skipped.
        const row = rowsForDay[i];
        if (isGuideTransport(g)) return;
        if (String(row?.status) === 'cancelled') return;

        // The person picked for the slot (the row is seeded with the SERVICE name, which is not a choice).
        const saved = (row?.supplierName ?? '').trim();
        const picked = !!saved && norm(saved) !== norm(g?.serviceName);
        const personRole = picked ? staffRoleByName.get(norm(saved)) ?? '' : '';

        // Porters never appear on this sheet — by the slot's role/service or by the picked person's own role.
        if (isPorter(g) || hasPorter(personRole)) return;

        // Assistant column = assistant slots / assistant guides only; the other column never shows them.
        const assistant = isAssistant(g) || hasAssistant(personRole);
        const cell = assistant ? assistantGuide : guide;
        cell.slots += 1;
        addDate(dayNumber);
        const entry = dayEntry(Number(dayNumber));
        addSlot(assistant ? entry.assistantGuide : entry.guide, picked ? saved : '', Number(dayNumber));

        if (!picked) {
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

    // Tour leaders typed on the Itinerary table (free text, per day). They are not guide selections, so they have no
    // supplier-status row: every typed name counts as a filled slot of the guide column, on the day it was typed for.
    // Empty fields are not slots (nothing to show, nothing "not assigned").
    // Day numbers are those the Itinerary table saved them under (the stored snapshot) plus the working days shown here.
    const dayNumbers = new Set<number>(days.map((d, idx) => Number(d?.dayNumber ?? idx + 1)));
    (Array.isArray(booking?.itinerarySnapshot) ? booking.itinerarySnapshot : []).forEach((d: any, idx: number) =>
      dayNumbers.add(Number(d?.dayNumber) || idx + 1),
    );
    for (const [dayKey, names] of Object.entries(tourLeaderNames)) {
      const dayNumber = Number(dayKey);
      if (!Number.isInteger(dayNumber) || !dayNumbers.has(dayNumber) || !Array.isArray(names)) continue;
      if (onDate && dateOf(dayNumber) !== onDate) continue;
      for (const raw of names) {
        const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
        if (!name) continue;
        guide.slots += 1;
        addDate(dayNumber);
        addSlot(dayEntry(dayNumber).guide, name, dayNumber);
        const key = norm(name);
        const person = seen.guide.get(key);
        if (person) {
          if (!person.dayNumbers.includes(dayNumber)) person.dayNumbers.push(dayNumber);
        } else {
          const created = { name, dayNumbers: [dayNumber] };
          seen.guide.set(key, created);
          guide.people.push(created);
        }
      }
    }

    const byDay = [...byDate.values()].sort(
      (a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.dayNumbers[0] - b.dayNumbers[0],
    );
    return { guide, assistantGuide, guideDates: [...dates].sort(), days: byDay };
  }
}
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { hasAdminTierRole, hasBookingEditorRole, User } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingRevision, BookingRevisionSnapshot } from '../entities/booking-revision.entity';
import { CreateBookingRevisionDto } from '../dto/create-booking-revision.dto';
import { CreateTripRevisionDto } from '../dto/create-trip-revision.dto';
import { BookingSupplierStatus } from '../entities/booking-supplier-status.entity';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BookingsService, LOCKED_BOOKING_STATUSES } from './bookings.service';
import { BookingVendorInvoiceService } from './booking-vendor-invoice.service';
import { BookingOperationAccessService } from './booking-operation-access.service';
import { BookingAgentTeamAccessService } from './booking-agent-team-access.service';
import {
  RevisionChanges,
  RevisionCostingChange,
  RevisionValidationError,
  applyDayUpdates,
  buildCostingChange,
  parseDayNumbers,
  pickTotal,
  summarizeDayChange,
} from '../utils/booking-revision.util';
import { planTripAmendment, shiftItineraryDates, toIsoDate } from '../utils/booking-trip-amend.util';

const isoDate = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/** The fields an amendment can change, as they stand on `b` right now. */
function snapshotOf(b: Booking): BookingRevisionSnapshot {
  return {
    itinerarySnapshot: clone(b.itinerarySnapshot ?? []),
    packages: clone(b.packages ?? []),
    costing: clone(b.costing ?? null),
    totalAmount: Number(b.totalAmount ?? 0),
    currency: b.currency,
    departureDate: isoDate(b.departureDate),
    returnDate: isoDate(b.returnDate),
    adultsCount: b.adultsCount,
    childrenCount: b.childrenCount,
    infantsCount: b.infantsCount,
    paxSize: b.paxSize,
    itineraryTitle: b.itineraryTitle ?? null,
    destination: b.destination ?? null,
    paxDetails: clone(b.paxDetails ?? []),
    roomAssignments: clone(b.roomAssignments ?? []),
  };
}

/** Everything about a revision except its (large) snapshot — what the history list needs. */
export type BookingRevisionSummary = Omit<BookingRevision, 'snapshot'>;

const SUMMARY_COLUMNS: (keyof BookingRevision)[] = [
  'id', 'bookingId', 'revisionNumber', 'kind', 'scope', 'amendedDayNumbers',
  'costingChanged', 'changes', 'reason', 'createdBy', 'createdByName', 'createdAt',
];

@Injectable()
export class BookingRevisionService {
  private readonly logger = new Logger(BookingRevisionService.name);

  constructor(
    @InjectRepository(BookingRevision)
    private readonly repo: Repository<BookingRevision>,
    private readonly bookingsService: BookingsService,
    private readonly invoices: BookingVendorInvoiceService,
    private readonly operationAccess: BookingOperationAccessService,
    private readonly agentTeamAccess: BookingAgentTeamAccessService,
  ) {}

  // ── Reads ──────────────────────────────────────────────────────────────────

  /**
   * Newest first, without snapshots. Empty until the booking is amended for the
   * first time — an un-amended booking has no revisions to switch between.
   */
  async list(bookingId: string): Promise<BookingRevisionSummary[]> {
    return this.repo.find({
      where: { bookingId },
      order: { revisionNumber: 'DESC' },
      select: SUMMARY_COLUMNS,
    });
  }

  async get(bookingId: string, revisionNumber: number): Promise<BookingRevision> {
    const rev = await this.repo.findOne({ where: { bookingId, revisionNumber } });
    if (!rev) throw new NotFoundException(`Revision ${revisionNumber} not found for this booking`);
    return rev;
  }

  // ── Apply an amendment ─────────────────────────────────────────────────────

  /**
   * A block booking gets its booking ref number the first time it is amended. The number is
   * derived from the current highest one, so two amendments running at the same moment could
   * compute the same "next" number and trip the unique constraint on booking_number. When that
   * happens the whole amendment is simply run again, which recomputes the number.
   */
  private async withBookingNumberRetry<T>(run: () => Promise<T>): Promise<T> {
    const MAX_ATTEMPTS = 5;
    for (let attempt = 1; ; attempt++) {
      try {
        return await run();
      } catch (err: any) {
        const isDuplicateBookingNumber =
          (err?.code === '23505' || err?.driverError?.code === '23505') &&
          `${err?.detail ?? err?.driverError?.detail ?? ''}`.includes('booking_number');
        if (isDuplicateBookingNumber && attempt < MAX_ATTEMPTS) continue;
        throw err;
      }
    }
  }

  async apply(bookingId: string, dto: CreateBookingRevisionDto, user?: RequestUser | null) {
    // Ownership / existence check through the normal path first.
    await this.bookingsService.findOne(bookingId, user ?? undefined);

    let result: { booking: Booking; revision: BookingRevision; contentChanged: boolean };
    try {
      result = await this.withBookingNumberRetry(() =>
        this.repo.manager.transaction(async (em) => this.applyInTransaction(em, bookingId, dto, user)),
      );
    } catch (err) {
      if (err instanceof RevisionValidationError) throw new BadRequestException(err.message);
      throw err;
    }

    const { booking, revision, contentChanged } = result;

    // Keep the cached itinerary PDF html in step with the new days. Best effort:
    // the amendment is already saved, and a render hiccup must not undo it.
    let latest = booking;
    if (contentChanged) {
      try {
        latest = await this.bookingsService.regeneratePdfHtml(bookingId, user ?? undefined);
      } catch (e: any) {
        this.logger.warn(`PDF html refresh failed after amendment on ${bookingId}: ${e?.message ?? e}`);
      }
    }

    const { snapshot: _omit, ...summary } = revision;
    return {
      booking: latest,
      revision: summary as BookingRevisionSummary,
      // A hand-edited ("Edit PDF") document does not follow day changes on its own.
      pdfBodyStale: contentChanged && !!latest.pdfBodyHtml,
    };
  }

  /**
   * Who may amend a locked booking: the booking's creator, any sales member of the booking's agent, Super Admin / Admin / Administrator, Sales Admin, or an
   * Operation Team member who holds an open "Operation Team" task for it. No user context (internal call) is allowed.
   */
  private async assertMayAmend(booking: Booking, user?: RequestUser | null): Promise<void> {
    if (!user) return;
    if (hasBookingEditorRole(user.roles)) return;
    if (booking.createdBy && booking.createdBy === user.id) return;
    if (await this.agentTeamAccess.isTeamMember(booking, user)) return;
    if (await this.operationAccess.canWork(booking.id, user)) return;
    throw new ForbiddenException(
      'Only the user who created this booking, a sales member of its agent, a super admin, admin or sales admin — or an Operation Team member who has been given this booking — can amend it',
    );
  }

  private async applyInTransaction(
    em: EntityManager,
    bookingId: string,
    dto: CreateBookingRevisionDto,
    user?: RequestUser | null,
  ) {
    // Row lock: two simultaneous amendments queue up instead of both claiming
    // the same revision number or overwriting each other's days.
    const booking = await em.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!booking) throw new NotFoundException(`Booking with ID ${bookingId} not found`);

    // Same "who may edit" rule as BookingsService#assertCanEdit (incl. the Operation member the booking was handed to).
    await this.assertMayAmend(booking, user);

    // Amendments are the ONLY way to change a locked booking; an unlocked one is edited directly.
    if (!LOCKED_BOOKING_STATUSES.includes(booking.status)) {
      throw new BadRequestException(
        'Only a confirmed (locked) booking is amended. This booking is not locked yet — edit it directly instead.',
      );
    }

    // ── Scope rules ────────────────────────────────────────────────────────
    const selected = parseDayNumbers(dto.dayNumbers);
    if (dto.scope === 'invoice' && !dto.updateCosting) {
      throw new RevisionValidationError('An invoice amendment must update the costing');
    }
    if (!dto.updateCosting && (dto.costing !== undefined || dto.totalAmount !== undefined)) {
      throw new RevisionValidationError(
        'A price was sent but this amendment is set to update itinerary details only — nothing about the costing may change',
      );
    }

    // ── Days: merge ONLY the selected days ─────────────────────────────────
    const currentDays: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
    const { days: nextDays, changedDayNumbers } = applyDayUpdates(currentDays, dto.dayUpdates, selected);

    // A vendor whose invoice the Reservation Manager approved is locked: no amendment may touch
    // that vendor's selections (Admin can). Changes to other vendors go through as normal.
    if (changedDayNumbers.length) await this.invoices.assertDaysChangeAllowed(bookingId, currentDays, nextDays, user);

    // ── Costing (only when the user chose to change it) ────────────────────
    let newCosting: any = null;
    let newTotal = Number(booking.totalAmount ?? 0);
    let costingChange: RevisionCostingChange | null = null;
    if (dto.updateCosting) {
      const c = dto.costing as any;
      if (!c || !Array.isArray(c.lines)) {
        throw new RevisionValidationError('A costing with a list of lines is required to update the costing');
      }
      for (const [i, l] of c.lines.entries()) {
        for (const f of ['unitPrice', 'quantity', 'total']) {
          if (!Number.isFinite(Number(l?.[f]))) {
            throw new RevisionValidationError(`Costing line ${i + 1} has an invalid ${f}`);
          }
        }
        if (Number(l.total) < 0) throw new RevisionValidationError(`Costing line ${i + 1} has a negative total`);
      }
      const totalsByCurrency: Record<string, number> =
        c.totalsByCurrency ??
        c.lines.reduce((acc: Record<string, number>, l: any) => {
          acc[l.currency] = (acc[l.currency] ?? 0) + Number(l.total || 0);
          return acc;
        }, {});
      newCosting = {
        lines: c.lines,
        totalsByCurrency,
        groupSize: c.groupSize ?? booking.paxSize,
        generatedAt: c.generatedAt ?? new Date().toISOString(),
      };
      newTotal = dto.totalAmount ?? pickTotal(totalsByCurrency, booking.currency);
      costingChange = buildCostingChange(booking.costing, newCosting, Number(booking.totalAmount ?? 0), newTotal, booking.currency);
    }

    const costingChanged = !!costingChange?.changed;
    if (changedDayNumbers.length === 0 && !costingChanged) {
      throw new RevisionValidationError('Nothing changed — the submitted values match the current booking');
    }

    // ── Baseline: capture revision 1 (the booking as locked) on first amendment ──
    const last = await em.findOne(BookingRevision, { where: { bookingId }, order: { revisionNumber: 'DESC' } });
    if (!last) {
      await em.save(
        em.create(BookingRevision, {
          bookingId,
          revisionNumber: 1,
          kind: 'original',
          scope: null,
          amendedDayNumbers: [],
          costingChanged: false,
          changes: { days: [], costing: null },
          reason: null,
          createdBy: null,
          createdByName: null,
          snapshot: snapshotOf(booking),
        }),
      );
    }
    const revisionNumber = (last?.revisionNumber ?? 1) + 1;

    // ── Diff vs the previous state, then apply to the live booking ─────────
    const changes: RevisionChanges = {
      days: changedDayNumbers.map((n) => ({
        dayNumber: n,
        lines: summarizeDayChange(
          currentDays.find((d) => Number(d?.dayNumber) === n),
          nextDays.find((d) => Number(d?.dayNumber) === n),
        ),
      })),
      costing: costingChange,
    };

    if (changedDayNumbers.length) booking.itinerarySnapshot = nextDays;
    if (costingChanged) {
      booking.costing = newCosting;
      booking.totalAmount = newTotal;
      booking.balanceAmount = Math.max(0, newTotal - Number(booking.paidAmount ?? 0));
    }
    // A block booking has no booking ref number until its first amendment — it is generated here.
    await this.bookingsService.assignBookingNumberIfMissing(booking, em);
    const savedBooking = await em.save(booking);

    const createdByName = await this.resolveName(em, user);
    const revision = await em.save(
      em.create(BookingRevision, {
        bookingId,
        revisionNumber,
        kind: 'amendment',
        scope: dto.scope,
        amendedDayNumbers: selected,
        costingChanged,
        changes,
        reason: dto.reason?.trim() || null,
        createdBy: user?.id ?? null,
        createdByName,
        snapshot: snapshotOf(savedBooking),
      }),
    );

    return { booking: savedBooking, revision, contentChanged: changedDayNumbers.length > 0 };
  }

  // ── Amend trip details: travel dates, pax size, travellers ─────────────────

  async applyTripDetails(bookingId: string, dto: CreateTripRevisionDto, user?: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);

    let result: { booking: Booking; revision: BookingRevision; supplierDatesShifted: number; datesMoved: boolean };
    try {
      result = await this.withBookingNumberRetry(() =>
        this.repo.manager.transaction(async (em) => this.applyTripInTransaction(em, bookingId, dto, user)),
      );
    } catch (err) {
      if (err instanceof RevisionValidationError) throw new BadRequestException(err.message);
      throw err;
    }

    const { booking, revision, supplierDatesShifted, datesMoved } = result;

    // Hotel dates live in the itinerary, so a moved departure changes the PDF too. Best effort, as for day amendments.
    let latest = booking;
    if (datesMoved) {
      try {
        latest = await this.bookingsService.regeneratePdfHtml(bookingId, user ?? undefined);
      } catch (e: any) {
        this.logger.warn(`PDF html refresh failed after trip amendment on ${bookingId}: ${e?.message ?? e}`);
      }
    }

    const { snapshot: _omit, ...summary } = revision;
    return {
      booking: latest,
      revision: summary as BookingRevisionSummary,
      supplierDatesShifted,
      // Dates / pax size do not reprice the booking; the invoice is amended separately.
      priceUnchanged: true,
      pdfBodyStale: datesMoved && !!latest.pdfBodyHtml,
    };
  }

  private async applyTripInTransaction(em: EntityManager, bookingId: string, dto: CreateTripRevisionDto, user?: RequestUser | null) {
    const booking = await em.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!booking) throw new NotFoundException(`Booking with ID ${bookingId} not found`);

    await this.assertMayAmend(booking, user);
    if (!LOCKED_BOOKING_STATUSES.includes(booking.status)) {
      throw new BadRequestException(
        'Only a confirmed (locked) booking is amended. This booking is not locked yet — edit it directly instead.',
      );
    }

    // Moving the travel dates moves every hotel check-in / service date, so it is blocked while any
    // vendor invoice on the booking is approved (pax-only changes are not).
    if (user && !hasAdminTierRole(user.roles) && (dto.departureDate || dto.returnDate) && (await this.invoices.hasApprovedInvoice(bookingId))) {
      const cur = isoDate(booking.departureDate);
      const curReturn = isoDate(booking.returnDate);
      if ((dto.departureDate && dto.departureDate !== cur) || (dto.returnDate && dto.returnDate !== curReturn)) {
        throw new ForbiddenException('A vendor invoice on this booking is approved, so the travel dates are locked. Ask an Admin to approve a change on the Vendor Invoices tab.');
      }
    }

    const plan = planTripAmendment(
      {
        departureDate: toIsoDate(booking.departureDate),
        returnDate: toIsoDate(booking.returnDate),
        adultsCount: booking.adultsCount,
        childrenCount: booking.childrenCount,
        infantsCount: booking.infantsCount,
        paxSize: booking.paxSize,
        paxDetails: (booking.paxDetails ?? []) as any,
        roomAssignments: (booking.roomAssignments ?? []) as any,
      },
      dto as any,
    );
    // A block booking with no booking ref number yet gets one with this amendment, so the amendment
    // is valid (and worth a version) even when nothing else about the trip changed.
    const needsBookingNumber = booking.bookingType === 'block' && !booking.bookingNumber;
    if (plan.changes.length === 0 && !needsBookingNumber) {
      throw new RevisionValidationError('Nothing changed — the submitted values match the current booking');
    }

    // Baseline (revision 1 = the booking as locked), captured the first time it is amended.
    const last = await em.findOne(BookingRevision, { where: { bookingId }, order: { revisionNumber: 'DESC' } });
    if (!last) {
      await em.save(
        em.create(BookingRevision, {
          bookingId,
          revisionNumber: 1,
          kind: 'original',
          scope: null,
          amendedDayNumbers: [],
          costingChanged: false,
          changes: { days: [], costing: null },
          reason: null,
          createdBy: null,
          createdByName: null,
          snapshot: snapshotOf(booking),
        }),
      );
    }
    const revisionNumber = (last?.revisionNumber ?? 1) + 1;

    // ── Apply to the live booking ───────────────────────────────────────────
    if (plan.departureDate) booking.departureDate = new Date(plan.departureDate);
    if (plan.returnDate) booking.returnDate = new Date(plan.returnDate);
    booking.adultsCount = plan.adultsCount;
    booking.childrenCount = plan.childrenCount;
    booking.infantsCount = plan.infantsCount;
    booking.paxSize = plan.paxSize;
    booking.paxDetails = plan.paxDetails as any;
    booking.roomAssignments = plan.roomAssignments as any;

    // Generate the booking ref number for a block booking (year prefix follows the NEW departure date).
    if (needsBookingNumber) {
      await this.bookingsService.assignBookingNumberIfMissing(booking, em, plan.departureDate);
      plan.changes.unshift({ field: 'bookingNumber', label: 'Booking ref number', oldValue: null, newValue: booking.bookingNumber });
    }

    // Hotel check-in / check-out are absolute dates inside the itinerary, so they move with the departure.
    let supplierDatesShifted = 0;
    if (plan.departureShiftDays !== 0 && Number.isInteger(plan.departureShiftDays)) {
      const days = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      booking.itinerarySnapshot = shiftItineraryDates(days, plan.departureShiftDays) as any;
      const res = await em
        .createQueryBuilder()
        .update(BookingSupplierStatus)
        .set({ date: () => `"date" + (${plan.departureShiftDays})::int` })
        .where('booking_id = :bookingId AND "date" IS NOT NULL', { bookingId })
        .execute();
      supplierDatesShifted = res.affected ?? 0;
    }

    const savedBooking = await em.save(booking);

    const createdByName = await this.resolveName(em, user);
    const revision = await em.save(
      em.create(BookingRevision, {
        bookingId,
        revisionNumber,
        kind: 'amendment',
        scope: 'trip',
        amendedDayNumbers: [],
        costingChanged: false,
        changes: { days: [], costing: null, trip: plan.changes },
        reason: dto.reason?.trim() || null,
        createdBy: user?.id ?? null,
        createdByName,
        snapshot: snapshotOf(savedBooking),
      }),
    );

    return { booking: savedBooking, revision, supplierDatesShifted, datesMoved: plan.departureShiftDays !== 0 };
  }

  private async resolveName(em: EntityManager, user?: RequestUser | null): Promise<string | null> {
    if (!user) return null;
    const direct = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    if (direct) return direct;
    try {
      const u = await em.findOne(User, { where: { id: user.id } });
      const name = [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();
      if (name) return name;
    } catch { /* fall through to email */ }
    return user.email ?? null;
  }
}
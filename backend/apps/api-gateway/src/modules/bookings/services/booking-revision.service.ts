import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { hasAdminTierRole, hasBookingEditorRole, User } from '@app/auth';
import { Booking, BookingStatus } from '../entities/booking.entity';
import { BookingRevision, BookingRevisionSnapshot } from '../entities/booking-revision.entity';
import { CreateBookingRevisionDto } from '../dto/create-booking-revision.dto';
import { CreateTripRevisionDto } from '../dto/create-trip-revision.dto';
import { CreateAdditionalBookingDto } from '../dto/create-additional-booking.dto';
import { BookingTicketing } from '../entities/booking-ticketing.entity';
import { BookingVoucher, VoucherStatus } from '../entities/booking-voucher.entity';
import { BookingPdfImage } from '../entities/booking-pdf-image.entity';
import { BookingVendorEmail } from '../entities/booking-vendor-email.entity';
import { BookingSupplierStatus, SupplierBookingStatusValue, SupplierType } from '../entities/booking-supplier-status.entity';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BookingsService, LOCKED_BOOKING_STATUSES } from './bookings.service';
import { BookingVendorInvoiceService } from './booking-vendor-invoice.service';
import { BookingOperationAccessService } from './booking-operation-access.service';
import { BookingTaskService } from './booking-task.service';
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
import { planPaxEdits, planTripAmendment, shiftItineraryDates, toIsoDate } from '../utils/booking-trip-amend.util';
import { canonicalizeLegacyNights } from '../utils/booking-legacy-nights.util';
import {
  AmendLinePlan,
  alignRowsToItems,
  needsRestamp,
  noticesFromPlans,
  pendingOverridesForAllLines,
  planAmendedLines,
  remapLineStatuses,
  freezeConfirmedLineStatuses,
  seedFieldsFor,
  tripChangeResetsStatuses,
} from '../utils/booking-amend-lines.util';
import { AmendmentLogEntry, buildAmendmentLog } from '../utils/booking-amendment-log.util';
import {
  AdditionalKind,
  DayMap,
  KIND_LABEL,
  additionPaxIds,
  applyNightUpdates,
  applyTransferUpdates,
  planNightRemovals,
  syncPaxWithAdditions,
  syncPaxWithNightUpdates,
  syncPaxWithRemovals,
  transferUpdateNotes,
  mapDay,
  mapEntries,
  planAdditions,
  remapCostingDays,
  remapDayKeyedObject,
  remapDayList,
  remapLineStatusKeys,
  remapPackageOffsets,
  remapTicketingKey,
  renumberDays,
} from '../utils/booking-additional.util';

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

/** One row of the report of {@link BookingRevisionService#normalizeLegacyNights}. */
export interface LegacyNightsRow {
  bookingId: string;
  bookingNumber: string | null;
  status: BookingStatus | null;
  /** converted = pre / post nights moved into the itinerary days; skipped = left exactly as it was; failed = an error (nothing written). */
  result: 'converted' | 'skipped' | 'failed';
  /** Why it was skipped / failed. */
  reason?: string;
  preNights?: number;
  postNights?: number;
  /** How many days of the trip itself got a new number (pre nights push them later). Statuses, vouchers, tickets … follow. */
  daysRenumbered?: number;
  /** The booking has a saved PDF body: it was NOT touched, so regenerate it from the PDF tab if it should show the nights. */
  hasSavedPdf?: boolean;
  /** The booking already has saved versions (amendments); older versions keep the numbering they were saved with. */
  revisionCount?: number;
}

export interface LegacyNightsReport {
  applied: boolean;
  total: number;
  converted: number;
  skipped: number;
  failed: number;
  rows: LegacyNightsRow[];
}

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
    private readonly tasks: BookingTaskService,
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

  /**
   * The Amendment Logs of a booking, newest amendment first. Each entry compares the booking as it was right
   * before that amendment (the previous revision's snapshot) with the booking right after it, as readable
   * before → after rows: itinerary, travel dates, pax details, pricing. Read-only; empty until the first amendment.
   */
  async amendmentLogs(bookingId: string): Promise<AmendmentLogEntry[]> {
    const rows = await this.repo.find({ where: { bookingId }, order: { revisionNumber: 'ASC' } });
    const entries: AmendmentLogEntry[] = [];
    rows.forEach((rev, i) => {
      if (rev.kind !== 'amendment') return;
      try {
        entries.push(buildAmendmentLog(rev, i > 0 ? rows[i - 1] : null));
      } catch (e: any) {
        // One unreadable old revision must never hide the rest of the history.
        this.logger.warn(`Amendment log for revision ${rev.revisionNumber} of ${bookingId} could not be built: ${e?.message ?? e}`);
      }
    });
    return entries.reverse();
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

    let result: { booking: Booking; revision: BookingRevision; contentChanged: boolean; linePlans: AmendLinePlan[] };
    try {
      result = await this.withBookingNumberRetry(() =>
        this.repo.manager.transaction(async (em) => this.applyInTransaction(em, bookingId, dto, user)),
      );
    } catch (err) {
      if (err instanceof RevisionValidationError) throw new BadRequestException(err.message);
      throw err;
    }

    const { booking, revision, contentChanged, linePlans } = result;

    // New / updated / removed hotels, transport, flights … : bring their status rows in step (new + updated lines
    // go to Pending), then tell the people linked to the booking. Best effort — the amendment is already saved,
    // and neither step may ever undo or fail it.
    let pendingLines = 0;
    try {
      await this.syncAmendedLines(bookingId, linePlans, user?.id ?? null);
    } catch (e: any) {
      this.logger.warn(`Supplier status sync failed after amendment on ${bookingId}: ${e?.message ?? e}`);
    }
    try {
      const notices = noticesFromPlans(linePlans);
      pendingLines = notices.filter((n) => n.kind !== 'removed').length;
      if (notices.length) {
        void this.tasks.notifyAmendedLines(
          { bookingId, revisionNumber: revision.revisionNumber, lines: notices },
          user ?? undefined,
        );
      }
    } catch (e: any) {
      this.logger.warn(`Amendment notification failed for ${bookingId}: ${e?.message ?? e}`);
    }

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
      // How many hotel / transport / flight … lines were added or updated and now wait for their department to confirm.
      pendingLines,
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

  /**
   * Who may make an ADDITIONAL booking: the user who created the booking, anyone ASSIGNED to it (named on an open
   * task of it, or in a department an open task is routed to — managers included), a sales member of its agent,
   * Super Admin / Admin / Sales Admin, and an Operation member holding the booking. The booking's status (confirmed
   * or not) plays no part. Used ONLY by the additional booking; normal amendments keep assertMayAmend.
   */
  private async mayAddAdditional(booking: Booking, user?: RequestUser | null): Promise<boolean> {
    if (!user) return true;
    if (hasBookingEditorRole(user.roles)) return true;
    if (booking.createdBy && booking.createdBy === user.id) return true;
    if (await this.agentTeamAccess.isTeamMember(booking, user)) return true;
    if (await this.operationAccess.canWork(booking.id, user)) return true;
    return this.operationAccess.isAssigned(booking.id, user);
  }

  private async assertMayAddAdditional(booking: Booking, user?: RequestUser | null): Promise<void> {
    if (await this.mayAddAdditional(booking, user)) return;
    throw new ForbiddenException(
      'Only the user who created this booking, a user assigned to it, a sales member of its agent, a super admin, admin or sales admin — or an Operation Team member who has been given this booking — can make an additional booking',
    );
  }

  /** Lets the booking page know whether to show the Additional booking button to the signed-in user. */
  async additionalAccess(bookingId: string, user?: RequestUser | null): Promise<{ canAdd: boolean }> {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return { canAdd: await this.mayAddAdditional(booking, user) };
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

    // What the amendment did to the hotel / transport / flight … lines. The Department Dashboard's per-row
    // overrides are keyed by position, so they move with their lines here, in the same save.
    const linePlans = changedDayNumbers.length ? planAmendedLines(currentDays, nextDays, changedDayNumbers) : [];
    const remappedLineStatuses = linePlans.length ? remapLineStatuses(booking.lineStatuses, linePlans) : null;

    if (changedDayNumbers.length) booking.itinerarySnapshot = nextDays;
    if (remappedLineStatuses) booking.lineStatuses = remappedLineStatuses;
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

    return { booking: savedBooking, revision, contentChanged: changedDayNumbers.length > 0, linePlans };
  }

  // ── Supplier status rows after a day amendment ─────────────────────────────

  /**
   * The Itinerary table pairs the Nth hotel / transport / flight / guide of a day with the Nth
   * booking_supplier_statuses row of that type and day (ordered by created_at). After an amendment:
   *   • a NEW line gets a fresh row, status Pending,
   *   • an UPDATED line (same vendor, other details) goes back to Pending so it gets re-confirmed,
   *   • a REMOVED line's row is deleted,
   *   • an UNTOUCHED line keeps its row and status exactly as it was.
   * Rows are kept in the same order as the lines, so a replaced or inserted hotel never inherits another
   * line's status. Permits and activity suppliers have no status rows; they are only announced.
   *
   * Runs AFTER the amendment committed, in its own transaction, so a problem here can never undo the amendment.
   */
  private async syncAmendedLines(bookingId: string, plans: AmendLinePlan[], userId: string | null): Promise<void> {
    const work = plans.filter((p) => p.needsSync && p.spec.supplierType);
    if (work.length === 0) return;

    await this.repo.manager.transaction(async (em) => {
      const repo = em.getRepository(BookingSupplierStatus);

      for (const plan of work) {
        const supplierType = plan.spec.supplierType as unknown as SupplierType;
        const rows = await repo.find({
          where: { bookingId, supplierType, dayNumber: plan.dayNumber },
          order: { createdAt: 'ASC', id: 'ASC' },
        });
        const rank = new Map(rows.map((r, i) => [r.id, i]));
        const aligned = alignRowsToItems(plan.spec, plan.oldItems, rows);

        // Lines that are gone → their rows go too (so the remaining rows stay paired with the remaining lines).
        const gone = plan.removed.map((r) => aligned[r.oldIndex]).filter((r): r is BookingSupplierStatus => !!r);
        if (gone.length) await repo.remove(gone);

        // Lines that were updated → back to Pending, with the details the new line carries.
        const ordered = plan.slots.map((slot) => {
          const existing = slot.oldIndex !== null ? aligned[slot.oldIndex] : null;
          return { slot, existing };
        });
        for (const { slot, existing } of ordered) {
          if (slot.state !== 'changed' || !existing) continue;
          const fields = seedFieldsFor(plan.spec, slot.item);
          existing.status = SupplierBookingStatusValue.PENDING;
          existing.confirmedAt = null;
          existing.updatedBy = userId ?? existing.updatedBy;
          // A guide row's name is the guide chosen for the slot — only hotels / transport / flights follow the line's name.
          if (supplierType !== SupplierType.GUIDE) {
            existing.supplierName = fields.supplierName;
            existing.vendorId = fields.vendorId;
          }
          if (supplierType === SupplierType.HOTEL && fields.date) existing.date = fields.date;
          await repo.save(existing);
        }

        // Order of the rows must equal the order of the lines. created_at carries that order, and rows made in one
        // transaction would all get the same now(), so every timestamp is set explicitly — and always later than
        // anything already there.
        const restamp = needsRestamp(ordered.map((o) => ({ existingRank: o.existing ? (rank.get(o.existing.id) ?? 0) : null })));
        const newest = rows.reduce((max, r) => Math.max(max, new Date(r.createdAt).getTime()), 0);
        const base = Math.max(Date.now(), newest + 1);

        for (let i = 0; i < ordered.length; i++) {
          const { slot, existing } = ordered[i];
          const createdAt = new Date(base + i);
          if (existing) {
            if (restamp) await repo.createQueryBuilder().update(BookingSupplierStatus).set({ createdAt }).where('id = :id', { id: existing.id }).execute();
            continue;
          }
          const fields = seedFieldsFor(plan.spec, slot.item);
          await repo.save(
            repo.create({
              bookingId,
              supplierType,
              supplierName: fields.supplierName,
              vendorId: fields.vendorId,
              dayNumber: plan.dayNumber,
              date: fields.date,
              status: SupplierBookingStatusValue.PENDING,
              updatedBy: userId,
              createdAt,
            }),
          );
        }
      }
    });
  }

  // ── Additional booking: pre night, post night, airport arrival / departure ──

  /**
   * Adds days to a LOCKED booking: pre nights and airport arrivals in front of the trip, post nights and airport
   * departures behind it. The existing days keep their content; they only get new day numbers when a day is
   * added in front of them, and every table that stores a day number is moved in the same transaction.
   * Saved as a new version, like any other amendment. The price is not changed.
   */
  async applyAdditional(bookingId: string, dto: CreateAdditionalBookingDto, user?: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);

    let result: { booking: Booking; revision: BookingRevision; linePlans: AmendLinePlan[]; priorRows: BookingSupplierStatus[] };
    try {
      result = await this.withBookingNumberRetry(() =>
        this.repo.manager.transaction(async (em) => this.applyAdditionalInTransaction(em, bookingId, dto, user)),
      );
    } catch (err) {
      if (err instanceof RevisionValidationError) throw new BadRequestException(err.message);
      throw err;
    }

    const { booking, revision, linePlans, priorRows } = result;

    // Same follow-up as a day amendment: the new hotel / transport lines get Pending status rows and the
    // departments are told. Best effort — the booking is already saved and these must never undo it.
    let pendingLines = 0;
    try {
      await this.syncAmendedLines(bookingId, linePlans, user?.id ?? null);
    } catch (e: any) {
      this.logger.warn(`Supplier status sync failed after additional booking on ${bookingId}: ${e?.message ?? e}`);
    }
    // Only the NEW lines may be Pending: every line that was there before keeps its status, PNR, TTL, vehicles ….
    try {
      await this.restorePriorRows(bookingId, priorRows);
    } catch (e: any) {
      this.logger.warn(`Could not restore earlier line statuses after additional booking on ${bookingId}: ${e?.message ?? e}`);
    }
    try {
      const notices = noticesFromPlans(linePlans);
      pendingLines = notices.filter((n) => n.kind !== 'removed').length;
      // Pre / post night → Reservation, airport arrival / departure → Transport: each gets an "Additional booking"
      // task + notification. Then every OTHER open task (e.g. the Operation Team's) hears about it in its thread.
      const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      const items = (revision.changes?.additional ?? []).map((a) => {
        const d = days.find((x) => Number(x?.dayNumber) === a.dayNumber);
        const date = typeof d?._additionalDate === 'string' ? d._additionalDate : '';
        const place = (d?.hotelSelections?.[0]?.vendorName || d?.transportSelections?.[0]?.vendorName || d?.transportSelections?.[0]?.serviceName || '') as string;
        return { kind: a.kind, dayNumber: a.dayNumber, detail: [date, place].filter(Boolean).join(' · ') };
      });
      void (async () => {
        const told = items.length
          ? await this.tasks.notifyAdditionalBooking(
              { bookingId, revisionNumber: revision.revisionNumber, items, bookingWasConfirmed: revision.changes?.additionalFromConfirmed !== false },
              user ?? undefined,
            )
          : [];
        if (notices.length) {
          await this.tasks.notifyAmendedLines(
            { bookingId, revisionNumber: revision.revisionNumber, lines: notices, additional: true, skipSections: told },
            user ?? undefined,
          );
        }
      })();
    } catch (e: any) {
      this.logger.warn(`Additional booking notification failed for ${bookingId}: ${e?.message ?? e}`);
    }

    let latest = booking;
    try {
      latest = await this.bookingsService.regeneratePdfHtml(bookingId, user ?? undefined);
    } catch (e: any) {
      this.logger.warn(`PDF html refresh failed after additional booking on ${bookingId}: ${e?.message ?? e}`);
    }

    const { snapshot: _omit, ...summary } = revision;
    return {
      booking: latest,
      revision: summary as BookingRevisionSummary,
      pdfBodyStale: !!latest.pdfBodyHtml,
      priceUnchanged: true,
      pendingLines,
    };
  }

  private async applyAdditionalInTransaction(
    em: EntityManager,
    bookingId: string,
    dto: CreateAdditionalBookingDto,
    user?: RequestUser | null,
  ) {
    const booking = await em.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
    if (!booking) throw new NotFoundException(`Booking with ID ${bookingId} not found`);

    await this.assertMayAddAdditional(booking, user);
    // An additional booking can be made on a confirmed (locked) booking AND on one that is not confirmed yet (draft /
    // tentative, or one an earlier additional booking took back from Confirmed). `wasLocked` tells them apart: only a
    // booking that is locked right now is taken back to Tentative and has its existing lines pinned as Confirmed.
    const wasLocked = LOCKED_BOOKING_STATUSES.includes(booking.status);
    if (!wasLocked) {
      if (booking.status === BookingStatus.CANCELLED) {
        throw new BadRequestException('A cancelled booking cannot get an additional booking.');
      }
      if (booking.bookingType === 'block') {
        throw new BadRequestException('A block booking gets an additional booking only once it is confirmed.');
      }
    }

    const currentDays: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
    if (currentDays.length === 0) {
      throw new RevisionValidationError('This booking has no itinerary days, so there is nothing to add pre nights, post nights or airport transfers to');
    }

    // A request may add days, change who sleeps where on nights that are already there, remove pre / post nights, or
    // any mix. Editing a saved night is "remove it + add its new version" in ONE request, so it is ONE version.
    const additions: any[] = Array.isArray(dto.additions) ? (dto.additions as any[]) : [];
    const nightUpdates = Array.isArray(dto.nightUpdates) ? dto.nightUpdates : [];
    const transferUpdates = Array.isArray(dto.transferUpdates) ? dto.transferUpdates : [];
    const removal = Array.isArray(dto.removeDayNumbers) && dto.removeDayNumbers.length > 0 ? planNightRemovals(currentDays, dto.removeDayNumbers) : null;
    const removedNumbers = removal ? removal.removed.map((r) => r.dayNumber) : [];
    if (removal) {
      if (nightUpdates.some((u) => removedNumbers.includes(Number(u.dayNumber)))) {
        throw new RevisionValidationError('A night that is being removed cannot also have its pax updated');
      }
      if (transferUpdates.some((u) => removedNumbers.includes(Number(u.dayNumber)))) {
        throw new RevisionValidationError('A transfer that is being removed cannot also have its pax updated');
      }
      if (removal.days.length === 0) {
        throw new RevisionValidationError('Every day of the booking would be removed — a booking keeps at least one day');
      }
    }
    // The days that stay (still numbered as they are now) are what the additions are placed into; the old → new map
    // the plan returns is therefore ONLY about days that stay.
    const plan = planAdditions(removal ? removal.days : currentDays, additions, isoDate(booking.departureDate), isoDate(booking.returnDate), {
      allowEmpty: nightUpdates.length > 0 || transferUpdates.length > 0 || !!removal,
      removedFront: removal?.frontRemoved ?? 0,
      removedBack: removal?.backRemoved ?? 0,
    });

    // Pax placed in the rooms of a new night, or on the flight of a new airport transfer, have to be pax of THIS
    // booking. Only the days added now are checked, so days added earlier never block a later addition.
    const bookingPaxIds = new Set((booking.paxDetails ?? []).map((p) => p?.id));
    for (const day of plan.days) {
      if (!plan.newDayNumbers.includes(Number(day?.dayNumber))) continue;
      for (const id of additionPaxIds(day)) {
        if (!bookingPaxIds.has(id)) {
          throw new RevisionValidationError(
            day?._airportTransfer ? 'A pax placed on a flight is not on this booking' : 'A pax placed in a room is not on this booking',
          );
        }
      }
    }

    // Traveller edits sent with the additions. Validated up front (nothing has been written yet) and applied below,
    // AFTER the baseline version is captured, so "version 1" still shows the travellers as they were.
    const paxEdit = dto.paxDetails !== undefined ? planPaxEdits(booking.paxDetails, dto.paxDetails as any[]) : null;

    // The original days only change their number. Compared against their renumbered selves, so the vendor-invoice
    // lock sees exactly what is new: a night at a hotel whose invoice is approved is refused (Admin can).
    // `renumberedAll` still holds the nights that are being removed (so removing a night of a vendor whose invoice is
    // approved is refused like editing it); `renumbered` is only the days that stay and is what the line plans compare.
    const renumberedAll = renumberDays(currentDays, plan.mapping);
    const renumbered = removal ? renumberDays(removal.days, plan.mapping) : renumberedAll;
    await this.invoices.assertDaysChangeAllowed(bookingId, renumberedAll, plan.days, user);
    if (removal) await this.assertNightsRemovable(em, booking, removal.removed);

    // Who sleeps where on the pre / post nights that were already in the booking. Applied AFTER the invoice check on
    // purpose: only the list of pax per room changes, never a hotel, a booked room or a price. The day numbers of the
    // request are the booking's current ones, so they follow the renumbering of this same request.
    const nightEdit = nightUpdates.length
      ? applyNightUpdates(
          plan.days,
          nightUpdates.map((u) => ({ ...(u as any), dayNumber: mapDay(plan.mapping, Number(u.dayNumber)) })),
          bookingPaxIds,
        )
      : null;
    if (nightEdit) plan.days = nightEdit.days;

    // Who takes the airport arrivals / departures that were already in the booking, and on which flight. Same rule as
    // the nights: only the pax list of the transfer changes, never its service, vendor or price.
    const transferEdit = transferUpdates.length
      ? applyTransferUpdates(
          plan.days,
          transferUpdates.map((u) => ({ ...(u as any), dayNumber: mapDay(plan.mapping, Number(u.dayNumber)) })),
          bookingPaxIds,
        )
      : null;
    if (transferEdit) plan.days = transferEdit.days;
    const updatedDayNumbers = [...(nightEdit ? nightEdit.changes.map((c) => c.dayNumber) : []), ...(transferEdit ? transferEdit.changes.map((c) => c.dayNumber) : [])];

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

    // What the existing status rows look like right now, so they can be put back exactly if anything touches them.
    const priorRows = await em.find(BookingSupplierStatus, { where: { bookingId } });

    // ── Take out what belonged to the removed nights, THEN move the day numbers of the days that stay ──
    if (removal) await this.dropRemovedNights(em, booking, removedNumbers);
    await this.moveStoredDayNumbers(em, booking, plan.mapping);

    const addsDays = plan.newDayNumbers.length > 0;
    const linePlans = addsDays ? planAmendedLines(renumbered, plan.days, plan.newDayNumbers) : [];
    const remapped = linePlans.length ? remapLineStatuses(booking.lineStatuses, linePlans) : null;
    if (remapped) booking.lineStatuses = remapped;
    // The booking is about to leave Confirmed (below): pin every EXISTING line as Confirmed so only new lines are Pending.
    const frozen = addsDays && wasLocked ? freezeConfirmedLineStatuses(booking.lineStatuses, plan.days, plan.newDayNumbers) : null;
    if (frozen) booking.lineStatuses = frozen;

    booking.itinerarySnapshot = plan.days as any;

    // The new nights / transfers still have to be confirmed by their departments, so the booking is taken back from
    // Confirmed to Tentative: unlocked, so the Itinerary can be worked again. It is confirmed again — automatically —
    // once every line is Confirmed (see BookingFulfillmentController#autoConfirmAfterAdditional), or by the Confirm button.
    // A request that only changes who sleeps in nights that already exist adds no line to confirm, so it leaves the
    // status alone.
    // A booking that was not confirmed keeps the status it has (a draft stays a draft, a tentative one stays tentative).
    if (addsDays && wasLocked) booking.status = BookingStatus.TENTATIVE;

    // The rooms and flights entered for the new days live on those days; copy them onto the pax too, so the
    // Travellers cards, the itinerary's flight rows and the pre / post night summaries show them. Done after the
    // baseline revision above was captured, so "version 1" still shows the pax as they were.
    // The edited travellers go in first, so the rooms / flights of the new days are written on top of them.
    if (paxEdit?.changed) booking.paxDetails = paxEdit.paxDetails as any;
    // Pax who slept in a removed night lose that stay first, so the night that replaces it writes its own rooms.
    const removedDayObjects = removal ? currentDays.filter((d) => removedNumbers.includes(Number(d?.dayNumber))) : [];
    const removalPaxSync = removal ? syncPaxWithRemovals(booking.paxDetails, removedDayObjects, removal.days) : null;
    if (removalPaxSync?.changed) booking.paxDetails = removalPaxSync.paxDetails as any;
    const paxSync = syncPaxWithAdditions(booking.paxDetails, plan.days, plan.newDayNumbers, booking.roomAssignments);
    if (paxSync.changed) booking.paxDetails = paxSync.paxDetails as any;
    // Pax added to / removed from nights that already existed: their preNight / postNight follow.
    const nightPaxSync = nightEdit ? syncPaxWithNightUpdates(booking.paxDetails, plan.days, nightEdit.changes, booking.roomAssignments) : null;
    if (nightPaxSync?.changed) booking.paxDetails = nightPaxSync.paxDetails as any;
    // A pax put on a saved transfer (or whose flight changed there) gets that flight on their pax details too, exactly
    // as for a new transfer. A pax taken off a transfer keeps the flight they have: it is still their own flight.
    const transferPaxSync = transferEdit
      ? syncPaxWithAdditions(booking.paxDetails, plan.days, transferEdit.changes.map((c) => c.dayNumber), booking.roomAssignments)
      : null;
    if (transferPaxSync?.changed) booking.paxDetails = transferPaxSync.paxDetails as any;

    if (plan.departureDate && plan.frontDelta !== 0) booking.departureDate = new Date(plan.departureDate);
    if (plan.returnDate && plan.backDelta !== 0) booking.returnDate = new Date(plan.returnDate);

    await this.bookingsService.assignBookingNumberIfMissing(booking, em, plan.departureDate);
    const savedBooking = await em.save(booking);

    const changes: RevisionChanges = {
      days: (removal?.removed ?? []).map((r) => ({
        dayNumber: r.dayNumber,
        lines: [
          `${KIND_LABEL[r.kind]} removed${r.title ? ` — ${r.title}` : ''}`,
          ...(removalPaxSync?.notes.get(r.dayNumber) ?? []),
        ],
      })).concat(plan.added.map((a) => ({
        dayNumber: a.dayNumber,
        lines: [
          `${KIND_LABEL[a.kind]} added`,
          ...summarizeDayChange(undefined, plan.days[a.dayNumber - 1]).filter((l) => !l.startsWith('Title:')),
          ...(paxSync.notes.get(a.dayNumber) ?? []),
        ],
      }))).concat(
        // Nights that already existed and now have different pax in their rooms.
        (nightEdit?.changes ?? []).map((c) => ({
          dayNumber: c.dayNumber,
          lines: [
            `${KIND_LABEL[c.kind]} updated — who stays`,
            ...(nightPaxSync?.notes.get(c.dayNumber) ?? []),
          ],
        })),
      ).concat(
        // Airport transfers that already existed and now have different pax / flights.
        (transferEdit?.changes ?? []).map((c) => ({
          dayNumber: c.dayNumber,
          lines: [
            `${KIND_LABEL[c.kind]} updated — who takes it`,
            ...transferUpdateNotes(c, booking.paxDetails),
            ...(transferPaxSync?.notes.get(c.dayNumber) ?? []),
          ],
        })),
      ),
      costing: null,
      additional: plan.added,
      // false = made on a booking that was not confirmed: such a booking is never confirmed again automatically.
      additionalFromConfirmed: wasLocked,
      ...(paxEdit?.changed ? { trip: paxEdit.changes } : {}),
    };

    const createdByName = await this.resolveName(em, user);
    const revision = await em.save(
      em.create(BookingRevision, {
        bookingId,
        revisionNumber,
        kind: 'amendment',
        scope: 'additional',
        amendedDayNumbers: [...plan.newDayNumbers, ...updatedDayNumbers],
        costingChanged: false,
        changes,
        reason: dto.reason?.trim() || null,
        createdBy: user?.id ?? null,
        createdByName,
        snapshot: snapshotOf(savedBooking),
      }),
    );

    return { booking: savedBooking, revision, linePlans, priorRows };
  }

  /**
   * An additional booking only ADDS lines. Rows that existed before it must come out exactly as they went in; this puts
   * back anything that differs (status, PNR, TTL, vehicles, name). Rows are matched by id, so renumbered days are fine.
   */
  private async restorePriorRows(bookingId: string, prior: BookingSupplierStatus[]): Promise<void> {
    if (!prior?.length) return;
    const repo = this.repo.manager.getRepository(BookingSupplierStatus);
    const now = await repo.find({ where: { bookingId } });
    const byId = new Map(now.map((r) => [r.id, r]));
    const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    for (const old of prior) {
      const cur = byId.get(old.id);
      if (!cur) continue;
      if (
        cur.status === old.status &&
        same(cur.confirmationNumber, old.confirmationNumber) &&
        same(cur.ttlDate, old.ttlDate) &&
        same(cur.vehicleAssignments, old.vehicleAssignments) &&
        cur.supplierName === old.supplierName
      ) continue;
      await repo.update(
        { id: old.id },
        {
          status: old.status,
          confirmedAt: old.confirmedAt ?? null,
          confirmationNumber: old.confirmationNumber,
          ttlDate: old.ttlDate,
          vehicleAssignments: old.vehicleAssignments as any,
          supplierName: old.supplierName,
        } as any,
      );
    }
  }

  /**
   * A pre night / post night / airport transfer is only taken out of a booking when nothing outside the itinerary
   * depends on it:
   *   • a voucher that is not cancelled has been issued for the day — cancel the voucher first;
   *   • its hotel (night) / transport (transfer) line is Confirmed with the vendor — it has to be cancelled with the
   *     vendor first (set the line to Cancelled);
   *   • the costing / invoice carries a price for the day — amend the invoice first.
   * Each refusal says which day and what to do. (A vendor invoice that is approved is refused separately, by the same
   * check every amendment goes through.)
   */
  private async assertNightsRemovable(
    em: EntityManager,
    booking: Booking,
    removed: { dayNumber: number; kind: AdditionalKind; title: string }[],
  ): Promise<void> {
    const kindOf = (n: number) => removed.find((x) => x.dayNumber === n)?.kind;
    const isNightDay = (n: number) => {
      const k = kindOf(n);
      return k === 'pre_night' || k === 'post_night';
    };
    const label = (n: number) => {
      const k = kindOf(n);
      return `${k ? KIND_LABEL[k] : 'The day'} on day ${n}`;
    };
    const what = (n: number) => (isNightDay(n) ? 'night' : 'transfer');
    const numbers = removed.map((r) => r.dayNumber);
    const bookingId = booking.id;

    const vouchers = await em.find(BookingVoucher, { where: { bookingId } });
    const voucher = vouchers.find((v) => v.dayNumber !== null && v.dayNumber !== undefined && numbers.includes(Number(v.dayNumber)) && v.status !== VoucherStatus.CANCELLED);
    if (voucher) {
      throw new RevisionValidationError(`${label(Number(voucher.dayNumber))} has a voucher (${voucher.voucherNumber}). Cancel the voucher first, then remove the ${what(Number(voucher.dayNumber))}.`);
    }

    const rows = await em.find(BookingSupplierStatus, { where: { bookingId } });
    const confirmed = rows.find(
      (r) =>
        r.dayNumber !== null &&
        r.dayNumber !== undefined &&
        numbers.includes(Number(r.dayNumber)) &&
        r.supplierType === (isNightDay(Number(r.dayNumber)) ? SupplierType.HOTEL : SupplierType.TRANSPORT) &&
        r.status === SupplierBookingStatusValue.CONFIRMED,
    );
    if (confirmed) {
      const n = Number(confirmed.dayNumber);
      throw new RevisionValidationError(
        `${label(n)} is confirmed with ${confirmed.supplierName}. Cancel it with the ${isNightDay(n) ? 'hotel' : 'transport vendor'} and set the line to Cancelled first, then remove the ${what(n)}.`,
      );
    }

    const priced = (Array.isArray(booking.costing?.lines) ? booking.costing!.lines : []).find(
      (l: any) => numbers.includes(Number(l?.dayNumber)) && Number(l?.total) > 0,
    );
    if (priced) {
      throw new RevisionValidationError(`${label(Number(priced.dayNumber))} has a price on the invoice (${priced.label ?? 'a line'}). Amend the invoice first, then remove the ${what(Number(priced.dayNumber))}.`);
    }
  }

  /**
   * Takes everything that was stored for the removed nights out, BEFORE the days that stay are renumbered (so a stale
   * "Day 2" can never be mistaken for the day that becomes 2): status rows, PDF images, ticketing, line statuses, PDF
   * overrides, zero-price costing lines, the day lists of vendor emails. A cancelled voucher stays for the record but
   * no longer points at a day.
   */
  private async dropRemovedNights(em: EntityManager, booking: Booking, removedNumbers: number[]): Promise<void> {
    if (removedNumbers.length === 0) return;
    const bookingId = booking.id;
    const gone = new Set(removedNumbers);

    for (const entity of [BookingSupplierStatus, BookingPdfImage, BookingTicketing] as const) {
      await em
        .createQueryBuilder()
        .delete()
        .from(entity as any)
        .where('booking_id = :bookingId AND day_number IN (:...gone)', { bookingId, gone: removedNumbers })
        .execute();
    }

    const vouchers = await em.find(BookingVoucher, { where: { bookingId } });
    for (const v of vouchers) {
      if (v.dayNumber !== null && v.dayNumber !== undefined && gone.has(Number(v.dayNumber))) {
        await em.update(BookingVoucher, { id: v.id }, { dayNumber: null } as any);
      }
    }

    const emails = await em.find(BookingVendorEmail, { where: { bookingId } });
    for (const mail of emails) {
      if (!Array.isArray(mail.dayNumbers) || !mail.dayNumbers.some((n) => gone.has(Number(n)))) continue;
      await em.update(BookingVendorEmail, { id: mail.id }, { dayNumbers: mail.dayNumbers.filter((n) => !gone.has(Number(n))) });
    }

    // Keys of the booking row that carry a day number: `<CODE>:<day>:<index>` line statuses and PDF day overrides.
    if (booking.lineStatuses) {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(booking.lineStatuses)) {
        const parts = key.split(':');
        if (parts.length >= 3 && gone.has(Number(parts[1]))) continue;
        next[key] = value;
      }
      booking.lineStatuses = next;
    }
    if (booking.pdfDayOverrides) {
      const next: Record<string, any> = {};
      for (const [key, value] of Object.entries(booking.pdfDayOverrides)) {
        if (gone.has(Number(key))) continue;
        next[key] = value;
      }
      booking.pdfDayOverrides = next as any;
    }
    if (booking.costing && Array.isArray(booking.costing.lines)) {
      booking.costing = { ...booking.costing, lines: booking.costing.lines.filter((l: any) => !gone.has(Number(l?.dayNumber))) };
    }
  }

  /**
   * Everything that remembers "Day N" has to follow when days are added in front of it:
   *   on the booking row   → line_statuses keys, pdf_day_overrides, deleted_day_numbers, costing lines, packages[].dayOffset
   *   in other tables      → supplier status rows, ticketing rows (+ their line_key), vouchers, PDF images, vendor-email day lists
   * Changes the booking ENTITY in memory (the caller saves it) and writes the other tables directly.
   * Does nothing when no existing day moved (e.g. only post nights / departures were added).
   */
  private async moveStoredDayNumbers(em: EntityManager, booking: Booking, map: DayMap): Promise<void> {
    if (map.size === 0) return;
    const bookingId = booking.id;

    const lineStatuses = remapLineStatusKeys(booking.lineStatuses, map);
    if (lineStatuses) booking.lineStatuses = lineStatuses;
    const overrides = remapDayKeyedObject(booking.pdfDayOverrides, map);
    if (overrides) booking.pdfDayOverrides = overrides;
    const deleted = remapDayList(booking.deletedDayNumbers, map);
    if (deleted) booking.deletedDayNumbers = deleted;
    const costing = remapCostingDays(booking.costing, map);
    if (costing) booking.costing = costing;
    const packages = remapPackageOffsets(booking.packages, map);
    if (packages) booking.packages = packages;

    // Plain integer columns: one UPDATE each, a CASE that only lists the days that move.
    const olds = mapEntries(map).map(([from]) => from);
    const caseSql = (col: string) =>
      `CASE ${col} ${mapEntries(map)
        .map(([from, to]) => `WHEN ${Number(from)} THEN ${Number(to)}`)
        .join(' ')} ELSE ${col} END`;
    for (const entity of [BookingSupplierStatus, BookingPdfImage] as const) {
      await em
        .createQueryBuilder()
        .update(entity as any)
        .set({ dayNumber: () => caseSql('"day_number"') })
        .where('booking_id = :bookingId AND day_number IN (:...olds)', { bookingId, olds })
        .execute();
    }

    // Ticketing: (booking_id, line_key) is unique, and keys like "1:0" → "2:0" would collide with their
    // neighbours while the rows are being moved. So every affected key is parked first, then set for good.
    const tickets = await em.find(BookingTicketing, { where: { bookingId } });
    const moving = tickets.filter((t) => map.has(Number(t.dayNumber)) || remapTicketingKey(t.lineKey, map) !== t.lineKey);
    for (const t of moving) {
      await em.update(BookingTicketing, { id: t.id }, { lineKey: `~${t.id}` });
    }
    for (const t of moving) {
      await em.update(
        BookingTicketing,
        { id: t.id },
        { lineKey: remapTicketingKey(t.lineKey, map), dayNumber: mapDay(map, Number(t.dayNumber)) },
      );
    }

    // Vouchers: the column, and the day number a transfer voucher repeats inside its details.
    const vouchers = await em.find(BookingVoucher, { where: { bookingId } });
    for (const v of vouchers) {
      const col = v.dayNumber === null || v.dayNumber === undefined ? null : mapDay(map, Number(v.dayNumber));
      const det: any = v.details;
      const inner = det && typeof det === 'object' && Number.isInteger(Number(det.dayNumber)) && map.has(Number(det.dayNumber));
      if (col === v.dayNumber && !inner) continue;
      await em.update(BookingVoucher, { id: v.id }, {
        dayNumber: col,
        ...(inner ? { details: { ...det, dayNumber: map.get(Number(det.dayNumber)) } } : {}),
      } as any);
    }

    // Vendor emails remember which days they covered.
    const emails = await em.find(BookingVendorEmail, { where: { bookingId } });
    for (const mail of emails) {
      const next = remapDayList(mail.dayNumbers, map);
      if (next) await em.update(BookingVendorEmail, { id: mail.id }, { dayNumbers: next });
    }
  }

  // ── Bookings made on the New Booking page with pre / post nights ────────────

  /**
   * One-off conversion of the bookings that already exist. Until now, pre / post nights picked on the New Booking
   * page were kept next to the itinerary (Booking.addedItems) instead of in its days, so the booking's Itinerary
   * tab and the Additional booking window never saw them. This moves them into the days, tagged like every other
   * pre / post night (see utils/booking-legacy-nights.util.ts), in the SAME transaction as the renumbering of
   * everything keyed by a day number (line statuses, supplier rows, tickets, vouchers, vendor emails, PDF images /
   * overrides) — the routine "Additional booking" already uses when it puts a night in front of a trip.
   *
   * Nothing else changes: not the price, the costing, the status, the dates, the pax, the PDF text, no
   * notification, no task, no new version. A booking that is not a clear case (deleted days of the older Edit
   * page, damaged days …) is skipped and reported. Safe to run again: a converted booking is no longer a
   * candidate. `apply: false` (the default of the endpoint) only reports what would happen.
   */
  async normalizeLegacyNights(opts: { apply: boolean; bookingNumber?: string; limit?: number }): Promise<LegacyNightsReport> {
    const qb = this.repo.manager
      .getRepository(Booking)
      .createQueryBuilder('b')
      .select(['b.id', 'b.bookingNumber'])
      // jsonb::text of a night day always contains the marker key; the exact check is done in JS below.
      .where('CAST(b.addedItems AS TEXT) LIKE :marker', { marker: '%_nightExtension%' })
      .orderBy('b.createdAt', 'ASC');
    if (opts.bookingNumber) qb.andWhere('b.bookingNumber = :bn', { bn: opts.bookingNumber });
    if (opts.limit && opts.limit > 0) qb.take(opts.limit);
    const candidates = await qb.getMany();

    const rows: LegacyNightsRow[] = [];
    for (const c of candidates) {
      try {
        rows.push(await this.normalizeLegacyNightsOne(c.id, opts.apply));
      } catch (e: any) {
        this.logger.error(`Legacy nights conversion failed for booking ${c.bookingNumber ?? c.id}: ${e?.message ?? e}`);
        rows.push({ bookingId: c.id, bookingNumber: c.bookingNumber ?? null, status: null, result: 'failed', reason: String(e?.message ?? e) });
      }
    }
    const count = (r: LegacyNightsRow['result']) => rows.filter((x) => x.result === r).length;
    return { applied: opts.apply, total: rows.length, converted: count('converted'), skipped: count('skipped'), failed: count('failed'), rows };
  }

  private async normalizeLegacyNightsOne(bookingId: string, apply: boolean): Promise<LegacyNightsRow> {
    return this.repo.manager.transaction(async (em): Promise<LegacyNightsRow> => {
      const booking = await em.findOne(Booking, { where: { id: bookingId }, ...(apply ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
      if (!booking) return { bookingId, bookingNumber: null, status: null, result: 'skipped', reason: 'not-found' };
      const base = { bookingId, bookingNumber: booking.bookingNumber ?? null, status: booking.status };

      const res = canonicalizeLegacyNights({
        itinerarySnapshot: booking.itinerarySnapshot as any,
        addedItems: booking.addedItems,
        deletedDayNumbers: booking.deletedDayNumbers,
        originalItineraryIds: booking.itineraryIds?.length ? booking.itineraryIds : booking.itineraryId ? [booking.itineraryId] : [],
        departureDate: booking.departureDate,
        returnDate: booking.returnDate,
      });
      if (res.status !== 'converted') return { ...base, result: 'skipped', reason: res.reason };

      const revisionCount = await em.count(BookingRevision, { where: { bookingId } });
      const row: LegacyNightsRow = {
        ...base,
        result: 'converted',
        preNights: res.preNights,
        postNights: res.postNights,
        daysRenumbered: res.mapping.size,
        hasSavedPdf: !!booking.pdfBodyHtml,
        revisionCount,
      };
      if (!apply) return row;

      // Day-keyed data moves first (it reads the booking's own columns), then the days themselves are replaced.
      await this.moveStoredDayNumbers(em, booking, res.mapping);
      booking.itinerarySnapshot = res.days as any;
      booking.addedItems = res.addedItems;
      booking.deletedDayNumbers = [];
      await em.save(booking);
      return row;
    });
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

    // Dates / group size / travellers / rooms changed → every hotel, transport, flight, guide and permit line has to
    // be confirmed again. Best effort and after the commit, like the day amendment above: the amendment is already
    // saved and this must never undo or fail it.
    let statusesReset = false;
    if (tripChangeResetsStatuses(revision.changes?.trip)) {
      try {
        await this.resetAllLineStatuses(bookingId, user?.id ?? null);
        statusesReset = true;
      } catch (e: any) {
        this.logger.warn(`Status reset failed after trip amendment on ${bookingId}: ${e?.message ?? e}`);
      }
    }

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
      // True when every hotel / transport / flight / guide / permit line was sent back to Pending.
      statusesReset,
    };
  }

  /**
   * After a change of dates / group size / travellers / rooms: every booked service has to be confirmed again.
   *   • Hotel / Transport / Flight / Guide status rows that were Confirmed go back to Pending
   *     (Cancelled rows are left alone).
   *   • The per-line overrides of every hotel, transport, flight, guide and permit line are set to 'pending'
   *     — that is what flights and permits (which have no status row of their own) show; lines deliberately
   *     marked cancelled / not available / wait listed keep that.
   * One transaction, so it is all or nothing.
   */
  private async resetAllLineStatuses(bookingId: string, userId: string | null): Promise<void> {
    await this.repo.manager.transaction(async (em) => {
      const booking = await em.findOne(Booking, { where: { id: bookingId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) return;

      await em
        .createQueryBuilder()
        .update(BookingSupplierStatus)
        .set({ status: SupplierBookingStatusValue.PENDING, confirmedAt: null, updatedBy: userId })
        .where('booking_id = :bookingId AND status = :confirmed', { bookingId, confirmed: SupplierBookingStatusValue.CONFIRMED })
        .execute();

      const days = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      const next = pendingOverridesForAllLines(booking.lineStatuses, days);
      if (next) await em.update(Booking, { id: bookingId }, { lineStatuses: next });
    });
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
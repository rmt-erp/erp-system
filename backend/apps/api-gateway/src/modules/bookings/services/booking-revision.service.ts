import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { hasBookingEditorRole, User } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingRevision, BookingRevisionSnapshot } from '../entities/booking-revision.entity';
import { CreateBookingRevisionDto } from '../dto/create-booking-revision.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BookingsService, LOCKED_BOOKING_STATUSES } from './bookings.service';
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

  async apply(bookingId: string, dto: CreateBookingRevisionDto, user?: RequestUser | null) {
    // Ownership / existence check through the normal path first.
    await this.bookingsService.findOne(bookingId, user ?? undefined);

    let result: { booking: Booking; revision: BookingRevision; contentChanged: boolean };
    try {
      result = await this.repo.manager.transaction(async (em) => this.applyInTransaction(em, bookingId, dto, user));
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

    // Same "who may edit" rule as BookingsService#assertCanEdit.
    if (user && !hasBookingEditorRole(user.roles) && !(booking.createdBy && booking.createdBy === user.id)) {
      throw new ForbiddenException('Only the user who created this booking, a super admin, admin or sales admin can amend it');
    }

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
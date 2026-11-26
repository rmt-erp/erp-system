import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { promises as fsp } from 'fs';
import { join, resolve, sep } from 'path';
import { User, hasAdminTierRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingTicketing, TicketingSectorClass } from '../entities/booking-ticketing.entity';
import { BookingSupplierStatus, SupplierType } from '../entities/booking-supplier-status.entity';
import { Department } from '../../departments/entities/department.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Quotation } from '../../crm/entities/quotation.entity';
import { MailService } from '../../mail/services/mail.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../../mail/utils/email-design.utils';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { sectionForDepartment } from '../utils/task-section.util';
import { BookingOperationAccessService } from './booking-operation-access.service';
import { BookingSectionTaskAccessService } from './booking-section-task-access.service';
import { BookingTablePermissionService } from './booking-table-permission.service';
import { collectAirlineLines, isEmailedSectorClass, type TicketingAirlineLine } from '../utils/ticketing-sector.util';
import { daysBetween } from '../utils/vendor-final-due.util';
import { styleBareTables } from '../booking-vendor-email.templates';
import {
  TICKETING_EMAIL_TEMPLATE_NAME,
  buildTicketingBodyHtml,
  buildTicketingSubject,
  type TicketingEmailFields,
  type TicketingEmailLine,
} from '../booking-ticketing.templates';
import { SaveSalesFlightInfoDto, SaveTicketingLineDto, SendTicketingEmailDto } from '../dto/booking-ticketing.dto';

/** The reminder goes out this many days before the ticketing time limit. */
export const TTL_REMINDER_DAYS = 5;

// ── Issued-ticket file (uploaded by Ticketing, downloaded by Sales) ─────────
/** Root of every upload — the same folder main.ts serves under /static. */
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
/** Sub-folder (inside UPLOAD_ROOT) the issued tickets are written to. */
const TICKET_SUBDIR = 'booking-tickets';
/** Largest ticket file accepted. */
export const TICKET_MAX_BYTES = 10 * 1024 * 1024;
/** Accepted ticket file types → the extension the file is stored with (never taken from the client's file name). */
export const TICKET_MIME_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

/** First bytes of the file must really look like the type it claims to be. */
function matchesSignature(mime: string, b: Buffer): boolean {
  if (mime === 'application/pdf') return b.subarray(0, 4).toString('latin1') === '%PDF';
  if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

/**
 * Is this the Sales department? Matched loosely on its code and name, exactly like `isSalesDepartment` in the
 * front end (hooks/use-is-sales.ts) — keep the two in step.
 */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/** yyyy-MM-dd of an instant, on the Kathmandu calendar (the airline's and the office's clock). */
export const kathmanduDay = (d: Date | string): string =>
  new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });

/** Whole calendar days from today to the time limit, Kathmandu time. Negative = already past. */
export const daysToTtl = (ttl: Date | string, now = new Date()): number => daysBetween(kathmanduDay(now), kathmanduDay(ttl));

export type TicketingStatus = 'not_started' | 'pnr_added' | 'emailed' | 'ticketed';

export interface TicketingLineView {
  lineKey: string;
  dayNumber: number;
  airlineId: string | null;
  airlineName: string;
  sectorName: string | null;
  flightNumber: string | null;
  travelDate: string | null;
  itineraryTitle: string | null;
  /** The class actually used (saved override, else detected). */
  sectorClass: TicketingSectorClass;
  /** True when Ticketing changed the detected class by hand. */
  sectorClassOverridden: boolean;
  /** STOL + International sectors get the airline email. */
  requiresEmail: boolean;
  pnr: string | null;
  actualFare: number | null;
  fareCurrency: string;
  ticketingTimeLimit: string | null;
  /** Days left until the time limit (negative = overdue); null when no TTL was entered. */
  daysToTtl: number | null;
  ttlReminderSentAt: string | null;
  emailSentAt: string | null;
  emailSentByName: string | null;
  ticketedAt: string | null;
  notes: string | null;
  status: TicketingStatus;
  updatedByName: string | null;
  updatedAt: string | null;
  /** True once Ticketing has uploaded the issued ticket file for this line. */
  hasTicket: boolean;
  ticketFileName: string | null;
  ticketFileSize: number | null;
  ticketUploadedAt: string | null;
  ticketUploadedByName: string | null;
  /** Arrival / Departure details typed in by the Sales department (flight number + 24-hour "HH:mm" time). */
  arrivalFlightNumber: string | null;
  arrivalTime: string | null;
  departureFlightNumber: string | null;
  departureTime: string | null;
}

export interface TicketingAirlineInfo {
  airlineId: string;
  airlineName: string;
  email: string | null;
  salesEmail: string | null;
  contactPerson: string | null;
}

export interface TicketingBookingSummary {
  bookingId: string;
  totalLines: number;
  emailLines: number;
  emailsSent: number;
  withPnr: number;
  ticketed: number;
  /** Earliest open time limit (ISO), if any. */
  nextTtl: string | null;
  nextTtlDays: number | null;
  overdue: boolean;
  status: TicketingStatus;
}

export interface TicketingLineState {
  bookingId: string;
  lineKey: string;
  sectorClass: TicketingSectorClass;
  requiresEmail: boolean;
  pnr: string | null;
  ticketingTimeLimit: string | null;
  daysToTtl: number | null;
  emailSentAt: string | null;
  ticketedAt: string | null;
  status: TicketingStatus;
}

@Injectable()
export class BookingTicketingService {
  private readonly logger = new Logger(BookingTicketingService.name);

  constructor(
    @InjectRepository(BookingTicketing) private readonly repo: Repository<BookingTicketing>,
    @InjectRepository(BookingSupplierStatus) private readonly supplierRepo: Repository<BookingSupplierStatus>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Vendor) private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Quotation) private readonly quotationRepo: Repository<Quotation>,
    private readonly mailService: MailService,
    private readonly emailLogService: EmailLogService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
    private readonly operationAccess: BookingOperationAccessService,
    private readonly sectionTaskAccess: BookingSectionTaskAccessService,
    private readonly tablePermission: BookingTablePermissionService,
  ) {}

  // ── Who may work the ticketing screen ──────────────────────────────────

  private async context(user?: RequestUser | null): Promise<{ isAdmin: boolean; dept: Department | null }> {
    const isAdmin = hasAdminTierRole(user?.roles);
    const row = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    return { isAdmin, dept: row?.department ?? null };
  }

  /** Ticketing (the department that owns the Flight section) and Admin / Super Admin. */
  private mayWork(ctx: { isAdmin: boolean; dept: Department | null }): boolean {
    return ctx.isAdmin || sectionForDepartment(ctx.dept) === 'flight';
  }

  private async assertMayWork(user?: RequestUser | null) {
    const ctx = await this.context(user);
    if (!this.mayWork(ctx)) throw new ForbiddenException('Only the Ticketing department (or an admin) can update ticketing details');
    return ctx;
  }

  /**
   * Like assertMayWork, but ALSO lets through a user who holds an open Flight task for this booking (assigned from the
   * Flight band of the Itinerary table). Used by the editable cells of that band — PNR, TTL date, ticket file. Emailing
   * the airline stays behind assertMayWork (Ticketing / Admin only).
   */
  private async assertMayEditLine(booking: Booking, user?: RequestUser | null) {
    const ctx = await this.context(user);
    if (this.mayWork(ctx)) return ctx;
    if (await this.sectionTaskAccess.holdsOpenTask(booking.id, user, 'flight')) return ctx;
    throw new ForbiddenException('Only the Ticketing department, an admin, or someone assigned a Flight task on this booking can update ticketing details');
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private toView(line: TicketingAirlineLine, rec: BookingTicketing | null, now = new Date()): TicketingLineView {
    // The saved class (set when Ticketing first touched the line, or overridden by hand) wins; otherwise what the itinerary says.
    const cls: TicketingSectorClass = rec ? (rec.sectorClass as TicketingSectorClass) : line.sectorClass;
    const view: TicketingLineView = {
      lineKey: line.lineKey,
      dayNumber: line.dayNumber,
      airlineId: line.airlineId,
      airlineName: line.airlineName,
      sectorName: line.sectorName,
      flightNumber: line.flightNumber,
      travelDate: line.travelDate,
      itineraryTitle: line.itineraryTitle,
      sectorClass: cls,
      sectorClassOverridden: !!rec && rec.sectorClass !== line.sectorClass,
      requiresEmail: isEmailedSectorClass(cls),
      pnr: rec?.pnr ?? null,
      actualFare: rec?.actualFare ?? null,
      fareCurrency: rec?.fareCurrency ?? 'USD',
      ticketingTimeLimit: rec?.ticketingTimeLimit ? new Date(rec.ticketingTimeLimit).toISOString() : null,
      daysToTtl: rec?.ticketingTimeLimit ? daysToTtl(rec.ticketingTimeLimit, now) : null,
      ttlReminderSentAt: rec?.ttlReminderSentAt ? new Date(rec.ttlReminderSentAt).toISOString() : null,
      emailSentAt: rec?.emailSentAt ? new Date(rec.emailSentAt).toISOString() : null,
      emailSentByName: rec?.emailSentByName ?? null,
      ticketedAt: rec?.ticketedAt ? new Date(rec.ticketedAt).toISOString() : null,
      notes: rec?.notes ?? null,
      status: 'not_started',
      updatedByName: rec?.updatedByName ?? null,
      updatedAt: rec?.updatedAt ? new Date(rec.updatedAt).toISOString() : null,
      hasTicket: !!rec?.ticketFilePath,
      ticketFileName: rec?.ticketFilePath ? (rec.ticketFileName ?? 'ticket') : null,
      ticketFileSize: rec?.ticketFilePath ? (rec.ticketFileSize ?? null) : null,
      ticketUploadedAt: rec?.ticketFilePath && rec.ticketUploadedAt ? new Date(rec.ticketUploadedAt).toISOString() : null,
      ticketUploadedByName: rec?.ticketFilePath ? (rec.ticketUploadedByName ?? null) : null,
      arrivalFlightNumber: rec?.arrivalFlightNumber ?? null,
      arrivalTime: rec?.arrivalTime ?? null,
      departureFlightNumber: rec?.departureFlightNumber ?? null,
      departureTime: rec?.departureTime ?? null,
    };
    view.status = view.ticketedAt ? 'ticketed' : view.emailSentAt ? 'emailed' : view.pnr ? 'pnr_added' : 'not_started';
    return view;
  }

  private async airlineInfo(airlineId: string | null, airlineName: string): Promise<TicketingAirlineInfo> {
    // The itinerary stores the airline's SERVICE id, which is not always a Vendor id — try the id, then the name.
    let vendor: Vendor | null = null;
    if (airlineId) vendor = await this.vendorRepo.findOne({ where: { id: airlineId } }).catch(() => null);
    if (!vendor && airlineName) {
      vendor = await this.vendorRepo
        .createQueryBuilder('v')
        .where('LOWER(v.name) = LOWER(:n)', { n: airlineName.trim() })
        .getOne()
        .catch(() => null);
    }
    return {
      airlineId: airlineId ?? '',
      airlineName: vendor?.name ?? airlineName,
      email: vendor?.email ?? null,
      salesEmail: vendor?.salesEmail ?? null,
      contactPerson: vendor?.contactPerson ?? null,
    };
  }

  // ── Reads ───────────────────────────────────────────────────────────────

  /** Every airline line of the booking, merged with what Ticketing has recorded. */
  async list(booking: Booking, user?: RequestUser | null): Promise<{ canEdit: boolean; lines: TicketingLineView[] }> {
    const ctx = await this.context(user);
    const lines = collectAirlineLines(booking);
    const recs = lines.length ? await this.repo.find({ where: { bookingId: booking.id } }) : [];
    const byKey = new Map(recs.map((r) => [r.lineKey, r]));
    const now = new Date();
    return { canEdit: this.mayWork(ctx), lines: lines.map((l) => this.toView(l, byKey.get(l.lineKey) ?? null, now)) };
  }

  /** One small summary per booking for the All Bookings list and the dashboard. */
  async summaries(bookingIds: string[]): Promise<TicketingBookingSummary[]> {
    const ids = [...new Set(bookingIds)].slice(0, 200);
    if (ids.length === 0) return [];
    const [bookings, recs] = await Promise.all([
      this.bookingRepo.find({ where: { id: In(ids) }, select: ['id', 'itinerarySnapshot', 'departureDate'] }),
      this.repo.find({ where: { bookingId: In(ids) } }),
    ]);
    const now = new Date();
    return bookings.map((b) => {
      const lines = collectAirlineLines(b);
      const byKey = new Map(recs.filter((r) => r.bookingId === b.id).map((r) => [r.lineKey, r]));
      const views = lines.map((l) => this.toView(l, byKey.get(l.lineKey) ?? null, now));
      const open = views.filter((v) => v.ticketingTimeLimit && !v.ticketedAt).sort((a, c) => a.ticketingTimeLimit!.localeCompare(c.ticketingTimeLimit!));
      const emailLines = views.filter((v) => v.requiresEmail);
      const ticketed = views.filter((v) => v.ticketedAt).length;
      const emailsSent = emailLines.filter((v) => v.emailSentAt).length;
      const withPnr = views.filter((v) => v.pnr).length;
      const status: TicketingStatus =
        views.length > 0 && ticketed === views.length ? 'ticketed'
          : emailLines.length > 0 && emailsSent === emailLines.length ? 'emailed'
            : withPnr > 0 ? 'pnr_added'
              : 'not_started';
      return {
        bookingId: b.id,
        totalLines: views.length,
        emailLines: emailLines.length,
        emailsSent,
        withPnr,
        ticketed,
        nextTtl: open[0]?.ticketingTimeLimit ?? null,
        nextTtlDays: open[0]?.daysToTtl ?? null,
        overdue: open.some((v) => (v.daysToTtl ?? 1) < 0),
        status,
      };
    });
  }

  /** Per-line ticketing state of many bookings (Ticketing dashboard columns). Actual fare is NOT included. */
  async lineStates(bookingIds: string[]): Promise<TicketingLineState[]> {
    const ids = [...new Set(bookingIds)].slice(0, 300);
    if (ids.length === 0) return [];
    const [bookings, recs] = await Promise.all([
      this.bookingRepo.find({ where: { id: In(ids) }, select: ['id', 'itinerarySnapshot', 'departureDate'] }),
      this.repo.find({ where: { bookingId: In(ids) } }),
    ]);
    const now = new Date();
    const out: TicketingLineState[] = [];
    for (const b of bookings) {
      const byKey = new Map(recs.filter((r) => r.bookingId === b.id).map((r) => [r.lineKey, r]));
      for (const l of collectAirlineLines(b)) {
        const v = this.toView(l, byKey.get(l.lineKey) ?? null, now);
        out.push({
          bookingId: b.id,
          lineKey: v.lineKey,
          sectorClass: v.sectorClass,
          requiresEmail: v.requiresEmail,
          pnr: v.pnr,
          ticketingTimeLimit: v.ticketingTimeLimit,
          daysToTtl: v.daysToTtl,
          emailSentAt: v.emailSentAt,
          ticketedAt: v.ticketedAt,
          status: v.status,
        });
      }
    }
    return out;
  }

  // ── Save PNR / fare / TTL ───────────────────────────────────────────────

  async save(booking: Booking, lineKey: string, dto: SaveTicketingLineDto, user?: RequestUser | null): Promise<TicketingLineView> {
    await this.assertMayEditLine(booking, user);
    const line = collectAirlineLines(booking).find((l) => l.lineKey === lineKey);
    if (!line) throw new NotFoundException('That flight is not on this booking');

    let rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    if (!rec) {
      rec = this.repo.create({
        bookingId: booking.id,
        lineKey,
        dayNumber: line.dayNumber,
        airlineId: line.airlineId,
        airlineName: line.airlineName,
        sectorName: line.sectorName,
        flightNumber: line.flightNumber,
        travelDate: line.travelDate,
        sectorClass: line.sectorClass,
        fareCurrency: 'USD',
      });
    }
    // Keep the snapshot fields fresh in case the booking was amended.
    rec.dayNumber = line.dayNumber;
    rec.airlineId = line.airlineId;
    rec.airlineName = line.airlineName;
    rec.sectorName = line.sectorName;
    rec.flightNumber = line.flightNumber;
    rec.travelDate = line.travelDate;

    if (dto.pnr !== undefined) rec.pnr = dto.pnr?.trim().toUpperCase() || null;
    if (dto.actualFare !== undefined) rec.actualFare = dto.actualFare;
    if (dto.fareCurrency !== undefined) rec.fareCurrency = dto.fareCurrency.trim().toUpperCase() || 'USD';
    if (dto.sectorClass !== undefined) rec.sectorClass = dto.sectorClass;
    if (dto.notes !== undefined) rec.notes = dto.notes?.trim() || null;
    if (dto.ticketingTimeLimit !== undefined) {
      const next = dto.ticketingTimeLimit ? new Date(dto.ticketingTimeLimit) : null;
      const changed = (next?.getTime() ?? null) !== (rec.ticketingTimeLimit ? new Date(rec.ticketingTimeLimit).getTime() : null);
      rec.ticketingTimeLimit = next;
      // A new time limit deserves its own reminder.
      if (changed) rec.ttlReminderSentAt = null;
    }
    if (dto.ticketed !== undefined) rec.ticketedAt = dto.ticketed ? (rec.ticketedAt ?? new Date()) : null;

    rec.updatedById = user?.id ?? null;
    rec.updatedByName = fullName(user);
    const saved = await this.repo.save(rec);
    if (dto.pnr !== undefined || dto.ticketingTimeLimit !== undefined) {
      await this.mirrorToItineraryRow(booking.id, line.dayNumber, lineKey, saved, dto);
    }
    return this.toView(line, saved);
  }

  // ── Arrival / Departure (Sales) ─────────────────────────────────────────

  /**
   * Save the Arrival / Departure details of ONE flight line. This is the Sales department's part of the
   * Flight band — Ticketing's PNR / fare / time limit stay behind `save()` above and Sales cannot touch them.
   *
   * Only the SALES department may call this (Admins who are not in Sales may not) — and the Operation Team member
   * who holds an open "Operation Team" task for this booking (they are Sales' assistants). Works on a confirmed booking
   * too, because arrival details usually arrive late. Only the fields present in the request are changed.
   * It deliberately leaves `updatedBy*` alone, so the Ticketing screen keeps showing who last changed ticketing data.
   */
  async saveSalesFlightInfo(
    booking: Booking,
    lineKey: string,
    dto: SaveSalesFlightInfoDto,
    user?: RequestUser | null,
  ): Promise<TicketingLineView> {
    const { dept } = await this.context(user);
    if (
      !isSalesDepartment(dept) &&
      !(await this.operationAccess.canWork(booking.id, user)) &&
      !(await this.sectionTaskAccess.holdsOpenTask(booking.id, user, 'flight')) &&
      // Ticketing staff whose role holds "bookings.itinerary_update" work the whole Flight band, Arrival / Departure included.
      !(sectionForDepartment(dept) === 'flight' && (await this.tablePermission.holdsItineraryTable(user?.id)))
    ) {
      throw new ForbiddenException('Only the Sales department (or the Operation Team member this booking was handed to, someone assigned a Flight task on it, or Ticketing staff with the itinerary-table permission) can update arrival and departure details');
    }
    const line = collectAirlineLines(booking).find((l) => l.lineKey === lineKey);
    if (!line) throw new NotFoundException('That flight is not on this booking');

    let rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    if (!rec) {
      // Same starting point Ticketing's first save would create.
      rec = this.repo.create({
        bookingId: booking.id,
        lineKey,
        dayNumber: line.dayNumber,
        airlineId: line.airlineId,
        airlineName: line.airlineName,
        sectorName: line.sectorName,
        flightNumber: line.flightNumber,
        travelDate: line.travelDate,
        sectorClass: line.sectorClass,
        fareCurrency: 'USD',
      });
    }

    const flightNo = (v: string | null) => v?.trim().replace(/\s+/g, ' ').toUpperCase() || null;
    if (dto.arrivalFlightNumber !== undefined) rec.arrivalFlightNumber = flightNo(dto.arrivalFlightNumber);
    if (dto.arrivalTime !== undefined) rec.arrivalTime = dto.arrivalTime || null;
    if (dto.departureFlightNumber !== undefined) rec.departureFlightNumber = flightNo(dto.departureFlightNumber);
    if (dto.departureTime !== undefined) rec.departureTime = dto.departureTime || null;

    const saved = await this.repo.save(rec);
    return this.toView(line, saved);
  }

  /**
   * The booking's Itinerary table keeps a PNR (confirmation number) and a TTL DATE on the flight's
   * supplier-status row, and other screens read them from there. Keep that row in step with what
   * Ticketing saves here. The Nth airline selection of a day is the Nth flight row of that day.
   * Best effort: a failure here never blocks the Ticketing save.
   */
  private async mirrorToItineraryRow(
    bookingId: string,
    dayNumber: number,
    lineKey: string,
    rec: BookingTicketing,
    dto: SaveTicketingLineDto,
  ): Promise<void> {
    try {
      const index = Number(lineKey.split(':')[1]);
      const rows = await this.supplierRepo.find({
        where: { bookingId, supplierType: SupplierType.FLIGHT, dayNumber },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      const row = rows[index];
      if (!row) return;
      if (dto.pnr !== undefined) row.confirmationNumber = rec.pnr ?? '';
      if (dto.ticketingTimeLimit !== undefined) {
        row.ttlDate = rec.ticketingTimeLimit ? kathmanduDay(rec.ticketingTimeLimit) : null;
      }
      await this.supplierRepo.save(row);
    } catch (err) {
      this.logger.warn(`Could not mirror ticketing ${lineKey} to the itinerary row: ${(err as Error).message}`);
    }
  }

  // ── Issued ticket file ──────────────────────────────────────────────────
  // Ticketing (and Admins) upload / replace / remove it; anyone who can open the booking may download it.

  /** Absolute path of a stored ticket — and only if it really is inside the tickets folder. */
  private ticketAbsPath(relPath: string): string | null {
    const root = resolve(UPLOAD_ROOT, TICKET_SUBDIR);
    const abs = resolve(UPLOAD_ROOT, relPath);
    return abs.startsWith(root + sep) ? abs : null;
  }

  private async deleteTicketFile(relPath: string | null | undefined): Promise<void> {
    if (!relPath) return;
    const abs = this.ticketAbsPath(relPath);
    if (!abs) return;
    await fsp.unlink(abs).catch(() => undefined); // best effort — a missing file is not an error
  }

  async uploadTicket(
    booking: Booking,
    lineKey: string,
    file: { buffer?: Buffer; originalname?: string; mimetype?: string; size?: number } | undefined,
    user?: RequestUser | null,
  ): Promise<TicketingLineView> {
    await this.assertMayEditLine(booking, user);
    const line = collectAirlineLines(booking).find((l) => l.lineKey === lineKey);
    if (!line) throw new NotFoundException('That flight is not on this booking');

    if (!file?.buffer?.length) throw new BadRequestException('No file received');
    if (file.buffer.length > TICKET_MAX_BYTES) throw new BadRequestException('The ticket file is too large (max 10 MB)');
    const mime = (file.mimetype ?? '').toLowerCase();
    const ext = TICKET_MIME_EXT[mime];
    if (!ext || !matchesSignature(mime, file.buffer)) {
      throw new BadRequestException('Upload the ticket as a PDF, JPG, PNG or WEBP file');
    }

    let rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    if (!rec) {
      rec = this.repo.create({
        bookingId: booking.id,
        lineKey,
        dayNumber: line.dayNumber,
        airlineId: line.airlineId,
        airlineName: line.airlineName,
        sectorName: line.sectorName,
        flightNumber: line.flightNumber,
        travelDate: line.travelDate,
        sectorClass: line.sectorClass,
        fareCurrency: 'USD',
      });
    }
    const previousPath = rec.ticketFilePath;

    await fsp.mkdir(join(UPLOAD_ROOT, TICKET_SUBDIR), { recursive: true });
    // Random, unguessable name — the client's own file name is only kept for display / the downloaded copy.
    const relPath = `${TICKET_SUBDIR}/${randomUUID()}${ext}`;
    await fsp.writeFile(join(UPLOAD_ROOT, relPath), file.buffer);

    const originalName = (file.originalname ?? '').replace(/[\r\n\\/]+/g, ' ').trim().slice(0, 200);
    rec.ticketFilePath = relPath;
    rec.ticketFileName = originalName || `ticket${ext}`;
    rec.ticketFileMime = mime;
    rec.ticketFileSize = file.buffer.length;
    rec.ticketUploadedAt = new Date();
    rec.ticketUploadedByName = fullName(user);
    rec.updatedById = user?.id ?? null;
    rec.updatedByName = fullName(user);

    let saved: BookingTicketing;
    try {
      saved = await this.repo.save(rec);
    } catch (err) {
      await this.deleteTicketFile(relPath); // do not leave an orphan file behind
      throw err;
    }
    await this.deleteTicketFile(previousPath); // replaced — the old copy is no longer needed
    return this.toView(line, saved);
  }

  async removeTicket(booking: Booking, lineKey: string, user?: RequestUser | null): Promise<TicketingLineView> {
    await this.assertMayEditLine(booking, user);
    const line = collectAirlineLines(booking).find((l) => l.lineKey === lineKey);
    if (!line) throw new NotFoundException('That flight is not on this booking');
    const rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    if (!rec?.ticketFilePath) throw new NotFoundException('No ticket has been uploaded for this flight');

    const oldPath = rec.ticketFilePath;
    rec.ticketFilePath = null;
    rec.ticketFileName = null;
    rec.ticketFileMime = null;
    rec.ticketFileSize = null;
    rec.ticketUploadedAt = null;
    rec.ticketUploadedByName = null;
    rec.updatedById = user?.id ?? null;
    rec.updatedByName = fullName(user);
    const saved = await this.repo.save(rec);
    await this.deleteTicketFile(oldPath);
    return this.toView(line, saved);
  }

  /** Where the uploaded ticket of a line is on disk, for the download route. The caller has already proven access to the booking. */
  async getTicketFile(booking: Booking, lineKey: string): Promise<{ absPath: string; fileName: string; mime: string }> {
    const rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    const abs = rec?.ticketFilePath ? this.ticketAbsPath(rec.ticketFilePath) : null;
    if (!rec || !abs) throw new NotFoundException('No ticket has been uploaded for this flight');
    const exists = await fsp.stat(abs).then((st) => st.isFile()).catch(() => false);
    if (!exists) throw new NotFoundException('The ticket file is no longer available — ask Ticketing to upload it again');
    return { absPath: abs, fileName: rec.ticketFileName || 'ticket', mime: rec.ticketFileMime || 'application/octet-stream' };
  }

  // ── The airline email ───────────────────────────────────────────────────

  private async qtRefFor(booking: Booking): Promise<string> {
    if (!booking.quotationId) return '';
    const q = await this.quotationRepo.findOne({ where: { id: booking.quotationId }, select: ['id', 'quotationNumber'] }).catch(() => null);
    return q?.quotationNumber?.trim() ?? '';
  }

  /** Validates the chosen lines: eligible class, one airline, and PNR + fare + time limit all filled in. */
  private async resolveLines(booking: Booking, lineKeys: string[]) {
    const all = collectAirlineLines(booking);
    const recs = await this.repo.find({ where: { bookingId: booking.id, lineKey: In(lineKeys) } });
    const byKey = new Map(recs.map((r) => [r.lineKey, r]));
    const chosen = lineKeys.map((k) => {
      const line = all.find((l) => l.lineKey === k);
      if (!line) throw new BadRequestException(`Flight ${k} is not on this booking`);
      return { line, rec: byKey.get(k) ?? null, view: this.toView(line, byKey.get(k) ?? null) };
    });

    const notEligible = chosen.filter((c) => !c.view.requiresEmail);
    if (notEligible.length) {
      throw new BadRequestException(
        `Only STOL and International sectors are emailed to the airline. Not eligible: ${notEligible.map((c) => c.view.sectorName ?? c.view.lineKey).join(', ')}`,
      );
    }
    const airlines = new Set(chosen.map((c) => (c.view.airlineId ?? c.view.airlineName).toLowerCase()));
    if (airlines.size > 1) throw new BadRequestException('One email goes to one airline — pick the flights of a single airline');

    const missing = chosen
      .map((c) => ({
        lineKey: c.view.lineKey,
        sector: c.view.sectorName ?? c.view.lineKey,
        fields: [
          ...(c.view.pnr ? [] : ['PNR']),
          ...(c.view.actualFare == null ? ['Actual fare'] : []),
          ...(c.view.ticketingTimeLimit ? [] : ['Ticketing time limit']),
        ],
      }))
      .filter((m) => m.fields.length > 0);
    return { chosen, missing };
  }

  private emailFields(booking: Booking, airline: TicketingAirlineInfo, lines: TicketingEmailLine[], qtRefNo: string, user?: RequestUser | null): TicketingEmailFields {
    const fileName = booking.bookingFileName?.trim() || booking.bookingNumber;
    const paxNames = (booking.paxDetails ?? []).map((p) => p?.paxName?.trim()).filter((n): n is string => !!n).join(', ');
    return {
      airlineName: airline.airlineName,
      contactPerson: airline.contactPerson?.trim() || `${airline.airlineName} Team`,
      bookingNumber: booking.bookingNumber,
      bookingFileName: fileName,
      qtRefNo,
      fileRef: [fileName, qtRefNo].filter(Boolean).join(' / '),
      paxNames: paxNames || booking.customerName?.trim() || 'Guest',
      senderName: fullName(user) ?? process.env.MAIL_FROM_NAME ?? 'Ticketing',
      senderEmail: user?.email ?? '',
      companyName: process.env.MAIL_FROM_NAME ?? 'Travel Desk',
      lines,
    };
  }

  private toEmailLine(v: TicketingLineView): TicketingEmailLine {
    return {
      dayNumber: v.dayNumber,
      travelDate: v.travelDate,
      sectorName: v.sectorName,
      flightNumber: v.flightNumber,
      sectorClass: v.sectorClass,
      pnr: v.pnr,
      actualFare: v.actualFare,
      fareCurrency: v.fareCurrency,
      ticketingTimeLimit: v.ticketingTimeLimit,
    };
  }

  async compose(booking: Booking, lineKeys: string[], user?: RequestUser | null) {
    await this.assertMayWork(user);
    const { chosen, missing } = await this.resolveLines(booking, lineKeys);
    const first = chosen[0].view;
    const airline = await this.airlineInfo(first.airlineId, first.airlineName);
    const qtRefNo = await this.qtRefFor(booking);
    const fields = this.emailFields(booking, airline, chosen.map((c) => this.toEmailLine(c.view)), qtRefNo, user);

    const to = [airline.salesEmail, airline.email]
      .filter((e): e is string => !!e?.trim())
      .map((e) => e.trim())
      .filter((e, i, a) => a.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);

    return {
      bookingNumber: booking.bookingNumber,
      airline: { id: airline.airlineId, name: airline.airlineName, contactPerson: airline.contactPerson },
      to,
      cc: [] as string[],
      bcc: [] as string[],
      subject: buildTicketingSubject(fields),
      bodyHtml: buildTicketingBodyHtml(fields),
      templateName: TICKETING_EMAIL_TEMPLATE_NAME,
      lineKeys: chosen.map((c) => c.view.lineKey),
      sectors: chosen.map((c) => ({
        lineKey: c.view.lineKey,
        sectorName: c.view.sectorName,
        sectorClass: c.view.sectorClass,
        travelDate: c.view.travelDate,
        emailSentAt: c.view.emailSentAt,
      })),
      /** Lines still missing PNR / fare / time limit — the dialog blocks sending until these are filled in. */
      missing,
      alreadySent: chosen.filter((c) => c.view.emailSentAt).map((c) => ({ lineKey: c.view.lineKey, sentAt: c.view.emailSentAt })),
    };
  }

  async send(booking: Booking, dto: SendTicketingEmailDto, user?: RequestUser | null) {
    await this.assertMayWork(user);
    const { chosen, missing } = await this.resolveLines(booking, dto.lineKeys);
    if (missing.length) {
      throw new BadRequestException(
        `Fill in ${missing.map((m) => `${m.fields.join(', ')} for ${m.sector}`).join('; ')} before emailing the airline.`,
      );
    }

    // Sent AS the office user, so the airline's reply reaches that person (same rule as every other office email).
    const credential = user?.id ? await this.gmailCredentialService.getCredentialForSend(user.id) : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.

    const subject = dto.subject.trim();
    const cc = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    const bcc = (dto.bcc ?? []).map((e) => e.trim()).filter(Boolean);
    const sentByName = fullName(user);
    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(user?.id, dto.includeSignature);
    const styledBody = styleBareTables(dto.bodyHtml);
    const html = renderDesignedEmailHtml({ design: DEFAULT_EMAIL_DESIGN_KEY, subjectLine: subject, bodyHtml: signature ? signature.appendTo(styledBody) : styledBody });
    const airlineName = chosen[0].view.airlineName;

    const logBase = {
      sourceType: 'booking_ticketing',
      sourceTitle: `${booking.bookingNumber} · ${airlineName} · Ticketing`,
      templateId: null,
      templateName: TICKETING_EMAIL_TEMPLATE_NAME,
      design: DEFAULT_EMAIL_DESIGN_KEY,
      to: dto.to,
      cc,
      subject,
      bodyHtml: signature ? signature.forLog(html) : html,
      attachmentFilename: null,
      sentByUserId: user?.id ?? null,
      sentByName,
      recipientType: 'other' as const,
      recipientName: airlineName,
    };

    try {
      await this.mailService.send({
        to: dto.to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        subject,
        html,
        attachments: signature ? [signature.attachment] : undefined,
        senderOverride: credential ? { ...credential, displayName: sentByName ?? undefined } : undefined,
        ...sharedSenderIdentity(user, !!credential),
      });
    } catch (err: any) {
      await this.emailLogService.record({ ...logBase, status: EmailLogStatus.FAILED, errorMessage: err?.message ?? 'Failed to send email' }).catch(() => null);
      throw err;
    }
    await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT }).catch(() => null);

    // The email is out — stamp each line so the panel, All Bookings and the dashboard show it.
    const now = new Date();
    for (const c of chosen) {
      await this.repo
        .update({ bookingId: booking.id, lineKey: c.view.lineKey }, { emailSentAt: now, emailSentByName: sentByName })
        .catch((e) => this.logger.warn(`Could not stamp email on ${booking.bookingNumber} ${c.view.lineKey}: ${(e as Error).message}`));
    }
    return { sentTo: dto.to, lineKeys: chosen.map((c) => c.view.lineKey), sentAt: now.toISOString() };
  }
}
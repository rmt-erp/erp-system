import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { In, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { Company } from '@app/settings';
import { Booking } from '../entities/booking.entity';
import {
  BookingVendorEmail,
  VendorEmailKind,
  VendorEmailSection,
} from '../entities/booking-vendor-email.entity';
import { VoucherStatus } from '../entities/booking-voucher.entity';
import { BookingTicketing } from '../entities/booking-ticketing.entity';
import { collectAirlineLines, isEmailedSectorClass } from '../utils/ticketing-sector.util';
import { Department } from '../../departments/entities/department.entity';
import { Vendor } from '../../vendors/entities/vendor.entity';
import { Quotation } from '../../crm/entities/quotation.entity';
import { Agent, GuideStaffMember, SalesPerson } from '../../inventory/entities/inventory.entity';
import { Itinerary } from '../../itinerary/entities/itinerary.entity';
import { Service } from '../../services/entities/service.entity';
import { SupplierBookingStatusValue, SupplierType } from '../entities/booking-supplier-status.entity';
import { BookingSupplierStatusService } from './booking-supplier-status.service';
import { BookingVoucherService } from './booking-voucher.service';
import { BookingVendorInvoiceService } from './booking-vendor-invoice.service';
import { BookingTaskService } from './booking-task.service';
import { BookingHotelFinalTaskService } from './booking-hotel-final-task.service';
import { MailService, MailAttachment } from '../../mail/services/mail.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { EmailTemplateService } from '../../mail/services/email-template.service';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../../mail/utils/email-design.utils';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { departmentHandlesAllVendors, departmentOwnsSection, sectionForDepartment, type TaskSection } from '../utils/task-section.util';
import { collectTransportEmailLines, collectVendorLines, fillBlankPackageDays, hasBlankPackageDays, itineraryIdsOf, mainItineraryDates, stayCheckOutOf, type VendorEmailLine } from '../utils/vendor-email-lines.util';
import { lockKey } from '../utils/vendor-invoice-lock.util';
import { earliestDate, finalDueInfo } from '../utils/vendor-final-due.util';
import {
  AMENDMENT_NOTE_MARKER,
  defaultVendorTemplate,
  VENDOR_EMAIL_CATEGORY,
  VENDOR_EMAIL_KIND_LABEL,
  buildFlightPaxDetailsTableHtml,
  buildFlightPaxTableHtml,
  buildServicesListText,
  buildTransportDetailsHtml,
  buildTransportVehicleText,
  buildSalesContactsHtml,
  buildServicesTableHtml,
  buildStayDetailsHtml,
  buildStayPackageServicesHtml,
  buildStayGroupDetailsHtml,
  buildStayServiceVoucherPrefill,
  buildNightVoucherRows,
  buildActivityServiceVoucherPrefill,
  escapeHtml,
  formatEmailDate,
  leftoverPlaceholders,
  mergeVendorBody,
  mergeVendorSubject,
  ensureBookingNoInSubject,
  nightExtensionText,
  roomCodeOf,
  styleBareTables,
  type SalesContact,
  type StayServiceVoucherPrefill,
  type TourLeaderInfo,
  type VendorEmailMergeFields,
} from '../booking-vendor-email.templates';
import { SendBookingVendorEmailDto, VendorEmailComposeQueryDto } from '../dto/booking-vendor-email.dto';

/** The MIME type of a hand-attached flight email file, or null when its name / first bytes don't match a supported type. */
function flightAttachmentKind(filename: string, b: Buffer): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (!ext || b.length < 8) return null;
  const startsWith = (...bytes: number[]) => bytes.every((v, i) => b[i] === v);
  const zip = startsWith(0x50, 0x4b);
  const ole = startsWith(0xd0, 0xcf, 0x11, 0xe0);
  if (ext === 'pdf') return b.subarray(0, 4).toString('latin1') === '%PDF' ? 'application/pdf' : null;
  if (ext === 'jpg' || ext === 'jpeg') return startsWith(0xff, 0xd8, 0xff) ? 'image/jpeg' : null;
  if (ext === 'png') return startsWith(0x89, 0x50, 0x4e, 0x47) ? 'image/png' : null;
  if (ext === 'webp') return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
  if (ext === 'docx') return zip ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : null;
  if (ext === 'xlsx') return zip ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : null;
  if (ext === 'doc') return ole ? 'application/msword' : null;
  if (ext === 'xls') return ole ? 'application/vnd.ms-excel' : null;
  return null;
}

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

/** Requests of these Itinerary-table task sections are answered by an email to a vendor of the given section. */
const TASK_SECTIONS_FOR: Record<VendorEmailSection, TaskSection[]> = {
  stay: ['stay'],
  transport: ['transport'],
  flight: ['flight'],
  suppliers: ['activities', 'suppliers'],
};

/**
 * Every vendor email is sent with a Message-ID we choose (derived from its history row id), so a
 * later FINAL email can reply into the PRELIMINARY email's thread without storing anything extra.
 */
const vendorMessageId = (rowId: string) =>
  `<vendor-email-${rowId}@${process.env.MAIL_MESSAGE_ID_DOMAIN ?? 'travel-erp.local'}>`;

/**
 * One e-mail conversation per vendor per section of ONE booking: every preliminary / amendment / final email to
 * the hotel (or transport / airline / supplier) of this booking goes out in the same thread, and the vendor's
 * replies join it. The same vendor on another booking gets its own thread.
 */
const vendorThreadScope = (bookingId: string, vendorId: string, section: VendorEmailSection) =>
  `booking:${bookingId}:vendor:${vendorId}:${section}`;

const withRe = (subject: string) => (/^\s*re\s*:/i.test(subject) ? subject.trim() : `Re: ${subject.trim()}`);

/** Shown in the compose draft until the vouchers exist — replaced with the real numbers when the email is sent. */
const VOUCHER_TOKEN = '{{voucherNumbers}}';

/** Transport: per service date, the vehicle numbers selected (and the vehicle types booked) on the given lines. */
function vehicleDaysOf(lines: VendorEmailLine[]): NonNullable<VendorEmailVendorRow['vehicleDays']> {
  const byKey = new Map<string, { date: string | null; dayNumber: number; numbers: string[]; booked: string[] }>();
  for (const l of lines) {
    const key = `${l.date ?? ''}|${l.dayNumber}`;
    if (!byKey.has(key)) byKey.set(key, { date: l.date, dayNumber: l.dayNumber, numbers: [], booked: [] });
    const day = byKey.get(key)!;
    for (const v of l.vehicles ?? []) {
      const no = v.vehicleNumber.trim();
      if (no && !day.numbers.includes(no)) day.numbers.push(no);
      const bk = v.vehicleBooked.trim();
      if (bk && !day.booked.includes(bk)) day.booked.push(bk);
    }
  }
  return [...byKey.values()].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.dayNumber - b.dayNumber);
}

/** Vehicle numbers are matched with spacing / case ignored ("BA 1 KHA 1234" = "ba1kha1234"). */
const normVehicleNo = (v: unknown): string => String(v ?? '').replace(/\s+/g, '').toUpperCase();

export interface VendorEmailVendorRow {
  vendorId: string;
  vendorName: string;
  email: string | null;
  salesEmail: string | null;
  contactPerson: string | null;
  phone: string | null;
  lineCount: number;
  dayNumbers: number[];
  itineraryIds: string[];
  itineraryTitles: string[];
  /** Earliest service date of this vendor on the booking (yyyy-MM-dd). */
  firstServiceDate: string | null;
  /** yyyy-MM-dd — the final booking email is due 15 days before the first service. */
  finalDueDate: string | null;
  /** Days from today until the first service (negative = already started). */
  daysToService: number | null;
  /**
   * Transport only. 'service' = a transport service of the itinerary ("Which transport?"); 'vehicle' = a vendor that was
   * only picked in the itinerary table's Vehicle Number column ("Which vendor?").
   */
  group?: 'service' | 'vehicle';
  /**
   * Transport only. The vehicle numbers selected on the itinerary table for this vendor's lines, one entry per service
   * date (date order): `numbers` = the selected vehicle numbers, `booked` = the vehicle type(s) booked when no number is
   * selected yet. Empty for other sections.
   */
  vehicleDays?: { date: string | null; dayNumber: number; numbers: string[]; booked: string[] }[];
  /** True when this vendor's invoice is approved: the service is locked, so no Amendment email can be sent. */
  serviceBlocked: boolean;
  /** Latest successful send per kind, so the UI can show "Preliminary sent 3 Oct". */
  sent: Partial<Record<VendorEmailKind, { sentAt: string; sentByName: string | null; count: number }>>;
}

export interface VendorEmailCompose {
  kind: VendorEmailKind;
  section: VendorEmailSection;
  bookingNumber: string;
  vendor: { id: string; name: string; contactPerson: string | null };
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  templateId: string | null;
  templateName: string;
  /** First entry (id null) is the built-in standard text; the rest are saved templates of this kind. */
  templates: { id: string | null; name: string; isDefault: boolean }[];
  serviceCount: number;
  dayNumbers: number[];
  itineraryTitles: string[];
  /** Final booking only. `supported` = this section produces vouchers (hotels / transport). */
  vouchers: { supported: boolean; existing: { id: string; voucherNumber: string; dayNumber: number | null }[] };
  /** Stay (hotel) emails only: what the Service Order Voucher of the final booking email is pre-filled with. null for other sections. */
  voucherPrefill: StayServiceVoucherPrefill | null;
  /** The latest email already sent to this vendor on this booking — this one joins its thread (null = first email, starts a new thread). */
  replyTo: { sentAt: string; subject: string } | null;
  /** Earlier sends of any kind to this vendor on this booking, newest first. */
  previous: { kind: VendorEmailKind; sentAt: string; sentByName: string | null }[];
}

@Injectable()
export class BookingVendorEmailService {
  private readonly logger = new Logger(BookingVendorEmailService.name);

  constructor(
    @InjectRepository(BookingVendorEmail)
    private readonly repo: Repository<BookingVendorEmail>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Quotation)
    private readonly quotationRepo: Repository<Quotation>,
    @InjectRepository(Agent)
    private readonly agentRepo: Repository<Agent>,
    private readonly voucherService: BookingVoucherService,
    private readonly taskService: BookingTaskService,
    private readonly mailService: MailService,
    private readonly emailLogService: EmailLogService,
    private readonly emailTemplateService: EmailTemplateService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
    private readonly invoices: BookingVendorInvoiceService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(BookingTicketing)
    private readonly ticketingRepo: Repository<BookingTicketing>,
    @InjectRepository(Itinerary)
    private readonly itineraryRepo: Repository<Itinerary>,
    @InjectRepository(SalesPerson)
    private readonly salesPersonRepo: Repository<SalesPerson>,
    @InjectRepository(GuideStaffMember)
    private readonly guideStaffRepo: Repository<GuideStaffMember>,
    private readonly supplierStatus: BookingSupplierStatusService,
  ) {}

  // ── Who may send ────────────────────────────────────────────────────────

  private async senderContext(user?: RequestUser | null): Promise<{ isAdmin: boolean; dept: Department | null }> {
    const isAdmin = hasAdminTierRole(user?.roles);
    const row = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    return { isAdmin, dept: row?.department ?? null };
  }

  /**
   * Vendor emails are sent by the department that owns the section — and by Reservation (the
   * department that owns the Stay section) for EVERY vendor-backed section, because Reservation
   * books "the respective hotel or supplier". Super Admin / Admin may send any. Sales cannot:
   * Sales sends the request, Reservation does the vendor communication.
   */
  private canEmailSection(ctx: { isAdmin: boolean; dept: Department | null }, section: VendorEmailSection): boolean {
    if (ctx.isAdmin) return true;
    if (!ctx.dept) return false;
    if (sectionForDepartment(ctx.dept) === 'stay') return true;
    // Operations works with every vendor, like Reservation.
    if (departmentHandlesAllVendors(ctx.dept)) return true;
    return departmentOwnsSection(ctx.dept, section);
  }

  private async assertMayEmail(user: RequestUser | null | undefined, section: VendorEmailSection) {
    const ctx = await this.senderContext(user);
    if (!this.canEmailSection(ctx, section)) {
      throw new ForbiddenException('Only the Reservation or Operations department (or the department that owns this section) can email vendors');
    }
    return ctx;
  }

  // ── Reads ───────────────────────────────────────────────────────────────

  /** Every email sent for this booking, newest first. */
  history(bookingId: string): Promise<BookingVendorEmail[]> {
    return this.repo.find({ where: { bookingId }, order: { sentAt: 'DESC' }, take: 200 });
  }

  /** The vendors of one section of this booking, with their contact details and what has been sent to each. */
  async listVendors(
    booking: Booking,
    section: VendorEmailSection,
    user?: RequestUser | null,
  ): Promise<{ canSend: boolean; vendors: VendorEmailVendorRow[] }> {
    const ctx = await this.senderContext(user);
    if (!this.canEmailSection(ctx, section)) return { canSend: false, vendors: [] };

    const lines = section === 'transport' ? await this.transportLines(booking) : collectVendorLines(booking, section);
    if (lines.length === 0) return { canSend: true, vendors: [] };

    const vendorIds = [...new Set(lines.map((l) => l.vendorId))];
    const [vendorRows, sentRows] = await Promise.all([
      this.vendorRepo.find({ where: { id: In(vendorIds) } }),
      this.repo.find({ where: { bookingId: booking.id, section, status: 'sent' }, order: { sentAt: 'DESC' } }),
    ]);
    const vendorById = new Map(vendorRows.map((v) => [v.id, v]));
    const lockedKeys = hasAdminTierRole(user?.roles) ? new Set<string>() : await this.invoices.lockedKeys(booking.id);

    const vendors = vendorIds.map((id): VendorEmailVendorRow => {
      const mine = lines.filter((l) => l.vendorId === id);
      const v = vendorById.get(id);
      const sent: VendorEmailVendorRow['sent'] = {};
      for (const row of sentRows.filter((r) => r.vendorId === id)) {
        const cur = sent[row.kind];
        if (!cur) sent[row.kind] = { sentAt: new Date(row.sentAt).toISOString(), sentByName: row.sentByName, count: 1 };
        else cur.count += 1;
      }
      const due = finalDueInfo(earliestDate(mine.map((l) => l.date)));
      return {
        vendorId: id,
        vendorName: v?.name ?? mine[0].vendorName,
        email: v?.email ?? null,
        salesEmail: v?.salesEmail ?? null,
        contactPerson: v?.contactPerson ?? null,
        phone: v?.phone ?? null,
        lineCount: mine.length,
        group: mine.every((l) => l.viaVehicle) ? 'vehicle' : 'service',
        ...(section === 'transport' ? { vehicleDays: vehicleDaysOf(mine) } : {}),
        dayNumbers: [...new Set(mine.map((l) => l.dayNumber))].sort((a, b) => a - b),
        itineraryIds: itineraryIdsOf(mine),
        itineraryTitles: [...new Set(mine.map((l) => l.itineraryTitle).filter((t): t is string => !!t))],
        ...due,
        serviceBlocked: lockedKeys.has(lockKey(section, id, v?.name ?? mine[0].vendorName)) || lockedKeys.has(lockKey(section, null, v?.name ?? mine[0].vendorName)),
        sent,
      };
    });
    // Keep the vendors in ITINERARY order — the order they first appear in the booking's day accordion
    // (Day 1's first hotel first, and so on). `vendorIds` is built from `lines`, which collectVendorLines
    // returns in itinerary order, and Set / map preserve it, so no further sorting is wanted here.
    return { canSend: true, vendors };
  }

  // ── Compose ─────────────────────────────────────────────────────────────

  /** Lines of one vendor, optionally limited to one itinerary (costing package) of a multi-package booking. */
  /**
   * The booking's transport lines: the itinerary's transport services, each with its vehicles (Vehicle Booked / Vehicle
   * Number / Road Captain of the itinerary table), plus the vendors picked in the table's Vehicle Number column.
   */
  private async transportLines(booking: Booking): Promise<VendorEmailLine[]> {
    const rows = (await this.supplierStatus.list(booking.id).catch((): any[] => [])).filter((r) => r.supplierType === SupplierType.TRANSPORT);
    // Ticketing's flight details (flight number, departure / arrival time) by flight line key.
    const tickets = await this.ticketingRepo.find({ where: { bookingId: booking.id } }).catch((): BookingTicketing[] => []);
    const lines = collectTransportEmailLines(booking, rows, new Map(tickets.map((t) => [t.lineKey, t] as const)));

    // A line with no pick-up time set for this booking shows its transport service's own pick-up time (Service.pickupTime).
    const wanted = [...new Set(lines.filter((l) => !l.pickupTime && l.pickupServiceId).map((l) => l.pickupServiceId as string))].filter((id) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
    );
    if (wanted.length > 0) {
      const services = await this.vendorRepo.manager
        .find(Service, { where: { id: In(wanted) }, select: { id: true, pickupTime: true } })
        .catch((): Service[] => []);
      const timeById = new Map(services.map((s) => [s.id, String(s.pickupTime ?? '').trim()]));
      for (const l of lines) {
        if (!l.pickupTime && l.pickupServiceId) l.pickupTime = timeById.get(l.pickupServiceId) ?? '';
      }
    }
    return lines;
  }

  private async linesFor(
    booking: Booking,
    section: VendorEmailSection,
    vendorId: string,
    itineraryId?: string,
    vehicleNumber?: string,
  ): Promise<VendorEmailLine[]> {
    if (itineraryId && !(booking.packages ?? []).some((p) => p.itineraryId === itineraryId)) {
      throw new BadRequestException('That itinerary is not part of this booking');
    }
    const all = section === 'transport' ? await this.transportLines(booking) : collectVendorLines(booking, section);
    const inItinerary = (l: VendorEmailLine) =>
      !itineraryId || !l.itineraryId || l.itineraryId === itineraryId || l.overlapItineraryId === itineraryId;

    // Transport, ONE vehicle number: every transport item of the itinerary that carries this vehicle number — whatever
    // vendor row it sits under — in date order, each narrowed to that vehicle. One number = one email.
    const wantedNo = section === 'transport' ? normVehicleNo(vehicleNumber) : '';
    if (wantedNo) {
      const byVehicle: VendorEmailLine[] = [];
      for (const l of all) {
        if (!inItinerary(l)) continue;
        const mine = (l.vehicles ?? []).filter((v) => normVehicleNo(v.vehicleNumber) === wantedNo);
        if (mine.length > 0) byVehicle.push({ ...l, vehicles: mine });
      }
      byVehicle.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.dayNumber - b.dayNumber);
      if (byVehicle.length === 0 || !byVehicle.some((l) => l.vendorId === vendorId)) {
        throw new BadRequestException('This vehicle number has no transport services on this booking');
      }
      return byVehicle;
    }

    const lines = all.filter((l) => l.vendorId === vendorId && inItinerary(l));
    if (lines.length === 0) {
      throw new BadRequestException('This vendor has no services of that kind on this booking');
    }
    // Package days that are blank in the itinerary's saved copy are read from the vendor as it is now.
    if (section === 'stay' && hasBlankPackageDays(lines)) {
      fillBlankPackageDays(lines, await this.vendorRepo.findOne({ where: { id: vendorId } }));
    }
    return lines;
  }

  /**
   * Room CATEGORY of a stay = the hotel's room inventory the rooms were picked from. It is read from the stay itself
   * (`selectedInventoryName` / `hotelInventory`); a stay saved without that snapshot gets the hotel's first room inventory
   * (Vendor → Room inventory), the same fallback the plan page's room picker uses. Stays with no rooms are left alone.
   */
  private fillStayRoomCategory(lines: VendorEmailLine[], vendor: Vendor | null): void {
    const fallback = (vendor?.hotelRooms ?? []).map((r) => r?.name?.trim()).find((n): n is string => !!n) ?? null;
    if (!fallback) return;
    for (const l of lines) {
      if (l.stay && !l.stay.category && l.stay.rooms.length > 0) l.stay.category = fallback;
    }
  }

  /** The booking's quotation (QT) reference number, or '' when it did not come from a quotation. */
  private async qtRefFor(booking: Booking): Promise<string> {
    if (!booking.quotationId) return '';
    const q = await this.quotationRepo
      .findOne({ where: { id: booking.quotationId }, select: ['id', 'quotationNumber'] })
      .catch(() => null);
    return q?.quotationNumber?.trim() ?? '';
  }

  /**
   * The company that handles this booking's agent (Agent → Invoicing Company, a Company legal name) —
   * the "Greetings from …" line of the stay email. '' when the booking has no agent or the agent has none set.
   */
  private async agentCompanyFor(booking: Booking): Promise<string> {
    if (!booking.agentId) return '';
    const agent = await this.agentRepo
      .findOne({ where: { id: booking.agentId }, select: ['id', 'invoicingCompany'] })
      .catch(() => null);
    return agent?.invoicingCompany?.trim() ?? '';
  }

  /**
   * PAN / VAT number of the company that handles the booking's agent — the Company (Settings → Company) whose legal
   * name is the agent's Invoicing Company. Flight emails only; '' when there is no such company.
   */
  private async agentCompanyPanFor(agentCompany: string, section: VendorEmailSection): Promise<string> {
    const name = agentCompany?.trim();
    if (section !== 'flight' || !name) return '';
    const company = await this.companyRepo
      .createQueryBuilder('c')
      .where('LOWER(c.legalName) = LOWER(:name)', { name })
      .getOne()
      .catch(() => null);
    return company?.vatPan?.trim() ?? '';
  }

  /** The PNR(s) Ticketing entered for these flight lines (Ticketing screen), comma-separated; '' when none yet. */
  private async flightPnrFor(booking: Booking, lines: VendorEmailLine[], section: VendorEmailSection): Promise<string> {
    if (section !== 'flight') return '';
    const keys = lines.map((l) => l.lineKey).filter((k): k is string => !!k);
    if (keys.length === 0) return '';
    const recs = await this.ticketingRepo.find({ where: { bookingId: booking.id, lineKey: In(keys) } }).catch(() => []);
    const pnrByKey = new Map(recs.map((r) => [r.lineKey, r.pnr?.trim() ?? '']));
    return [...new Set(keys.map((k) => pnrByKey.get(k) ?? '').filter(Boolean))].join(', ');
  }

  /** True when the sender has an email-signature image (Profile → Email Signature) that is added on send. */
  private async senderHasSignatureImage(user?: RequestUser | null): Promise<boolean> {
    if (!user?.id) return false;
    return this.signatureService
      .getPublic(user.id)
      .then((s) => s.configured)
      .catch(() => false);
  }

  /**
   * The tour leader of this booking — null when none of its itineraries includes one (Itinerary → "Tour leader").
   *   - count / rooms  from the itinerary (a leader's room is normally a Single, on FOC)
   *   - title / name   the guide that was selected on the booking: the title is the role of the guide line (CEO, Tour Leader …),
   *                    the name is the person chosen for it (Itinerary table → Guide). '' while nobody is chosen yet.
   */
  private async tourLeaderFor(booking: Booking): Promise<TourLeaderInfo | null> {
    const ids = [...new Set([...(booking.itineraryIds ?? []), ...(booking.itineraryId ? [booking.itineraryId] : [])])];
    if (ids.length === 0) return null;
    const itineraries = await this.itineraryRepo
      .find({ where: { id: In(ids) }, select: ['id', 'hasTourLeader', 'tourLeaderCount', 'tourLeaderRooms'] })
      .catch(() => [] as Itinerary[]);
    const withLeader = itineraries.filter((i) => i.hasTourLeader);
    if (withLeader.length === 0) return null;

    const count = Math.max(1, withLeader.reduce((sum, i) => sum + (Number(i.tourLeaderCount) || 0), 0));
    const roomsByCode = new Map<string, number>();
    for (const it of withLeader) {
      for (const r of it.tourLeaderRooms ?? []) {
        const qty = Math.max(1, Math.floor(Number(r?.quantity)) || 1);
        const code = roomCodeOf(r?.roomTypeName ?? '', Number(r?.capacity) || null);
        if (code) roomsByCode.set(code, (roomsByCode.get(code) ?? 0) + qty);
      }
    }
    // No room picked for the leader(s): one Single each.
    if (roomsByCode.size === 0) roomsByCode.set('SGL', count);

    const person = await this.tourLeaderPersonFor(booking);
    return {
      count,
      title: person?.title || 'Tour Leader',
      name: person?.name ?? '',
      contact: person?.contact ?? '',

      rooms: [...roomsByCode.entries()].map(([code, qty]) => ({ code, count: qty })),
    };
  }

  /**
   * The booking's tour leader as a PERSON — the guide selected on the booking's Itinerary table for a leader role
   * (CEO / Tour Leader / Escort …), with the phone number from Inventory → Guides. Unlike tourLeaderFor() this does not
   * depend on the itinerary's "Tour leader" switch, so the Service Order Voucher and the Rooming List show the leader
   * whenever one is chosen on the booking. null when the booking has no guide lines at all.
   * `leaderRoleOnly` = only a guide line whose role is a leader (CEO / Tour Leader / Escort) counts — no fallback to
   * another guide (a City Guide is not a tour leader).
   */
  private async tourLeaderPersonFor(
    booking: Booking,
    opts: { leaderRoleOnly?: boolean } = {},
  ): Promise<{ title: string; name: string; contact: string } | null> {
    // The guide that was selected — same pairing the Itinerary table uses: the Nth guide line of a day goes with the
    // Nth guide status row of that day, and the row's supplier name is the person chosen (it starts out as the guide
    // SERVICE name, which does not count as a choice).
    const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
    const rows = (await this.supplierStatus.list(booking.id).catch((): any[] => [])).filter((r) => r.supplierType === SupplierType.GUIDE);
    const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
    const picks: { roleName: string; assigned: string }[] = [];
    days.forEach((day, idx) => {
      const dayNumber: number = day?.dayNumber ?? idx + 1;
      const rowsForDay = rows.filter((r) => r.dayNumber === dayNumber);
      (day?.guideSelections ?? []).forEach((g: any, i: number) => {
        const row = rowsForDay[i];
        const saved = row && row.status !== SupplierBookingStatusValue.CANCELLED ? (row.supplierName ?? '').trim() : '';
        const assigned = saved && norm(saved) !== norm(g?.serviceName) ? saved : '';
        picks.push({ roleName: (g?.roleName ?? '').toString().trim(), assigned });
      });
    });
    const isLeaderRole = (p: { roleName: string }) => /leader|ceo|escort/i.test(p.roleName);
    const pick = opts.leaderRoleOnly
      ? picks.find((p) => isLeaderRole(p) && p.assigned) ?? picks.find(isLeaderRole) ?? null
      : picks.find((p) => isLeaderRole(p) && p.assigned) ??
        picks.find(isLeaderRole) ??
        picks.find((p) => p.assigned) ??
        picks[0] ??
        null;

    // The chosen person's record (Inventory → Guides): its role is the title when the guide line has none, and its
    // phone number follows the name on the Final email.
    const staff = pick?.assigned ? await this.guideStaffRepo.find().catch(() => [] as GuideStaffMember[]) : [];
    const member = pick?.assigned ? staff.find((s) => norm(s.guideName) === norm(pick.assigned)) : undefined;
    if (!pick) return null;
    const title = pick.roleName || member?.roleName?.trim() || '';
    return {
      title,
      name: pick.assigned ?? '',
      contact: member?.contactNumber?.trim() ?? '',
    };
  }

  /**
   * The booking's tour leader (name + phone) for the Service Order Voucher and the Rooming List.
   *   - an itinerary of the booking has the "Tour leader" switch on → the same person the stay email names;
   *   - otherwise → the guide chosen for a leader role (CEO / Tour Leader / Escort) on the Itinerary table, if any.
   * { name: '', contact: '' } when nobody is chosen yet.
   */
  async bookingTourLeader(booking: Booking): Promise<{ name: string; contact: string }> {
    const ids = [...new Set([...(booking.itineraryIds ?? []), ...(booking.itineraryId ? [booking.itineraryId] : [])])];
    const itineraries = ids.length
      ? await this.itineraryRepo.find({ where: { id: In(ids) }, select: ['id', 'hasTourLeader'] }).catch(() => [] as Itinerary[])
      : [];
    const hasLeader = itineraries.some((i) => i.hasTourLeader);
    const person = await this.tourLeaderPersonFor(booking, { leaderRoleOnly: !hasLeader }).catch(() => null);
    return { name: person?.name?.trim() ?? '', contact: person?.contact?.trim() ?? '' };
  }

  /** The sales members assigned to the booking's agent (Inventory → Agent → Sales Persons): name and phone. */
  private async salesContactsFor(booking: Booking): Promise<SalesContact[]> {
    if (!booking.agentId) return [];
    const agent = await this.agentRepo
      .findOne({ where: { id: booking.agentId }, select: ['id', 'salesPersonId', 'salesPersonIds'] })
      .catch(() => null);
    if (!agent) return [];
    const ids = (agent.salesPersonIds ?? []).length > 0 ? agent.salesPersonIds : agent.salesPersonId ? [agent.salesPersonId] : [];
    if (ids.length === 0) return [];
    const rows = await this.salesPersonRepo.find({ where: { id: In(ids) } }).catch(() => [] as SalesPerson[]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    // Same order as on the agent's record.
    return ids
      .map((id) => byId.get(id))
      .filter((s): s is SalesPerson => !!s)
      .map((s) => ({ name: (s.name ?? '').trim(), contact: (s.phone ?? '').trim() || (s.email ?? '').trim() }))
      .filter((s) => !!s.name);
  }

  /** Tour leader + sales contacts of the stay preliminary email ({} for every other section). */
  private async stayExtrasFor(
    booking: Booking,
    section: VendorEmailSection,
    kind: VendorEmailKind,
  ): Promise<{ tourLeader?: TourLeaderInfo | null; salesContacts?: SalesContact[]; kind?: VendorEmailKind }> {
    if (section !== 'stay') return {};
    const [tourLeader, salesContacts] = await Promise.all([this.tourLeaderFor(booking), this.salesContactsFor(booking)]);
    return { tourLeader, salesContacts, kind };
  }

  /** Rooming list → who sleeps in which room type, and how many guests share one room of that type. */
  private roomingOf(booking: Booking): { members: Map<string, string[]>; occupancy: Map<string, number> } {
    const paxById = new Map((booking.paxDetails ?? []).map((p) => [p.id, p.paxName?.trim() || (p.label ? `Pax ${p.label}` : '')]));
    const members = new Map<string, string[]>();
    const occupancy = new Map<string, number>();
    for (const ra of booking.roomAssignments ?? []) {
      const type = ra.roomTypeName ?? '';
      if (!type) continue;
      const names = (ra.paxIds ?? []).map((id) => paxById.get(id)).filter((n): n is string => !!n);
      members.set(type, [...(members.get(type) ?? []), ...names.filter((n) => !(members.get(type) ?? []).includes(n))]);
      occupancy.set(type, Math.max(occupancy.get(type) ?? 0, (ra.paxIds ?? []).length));
    }
    return { members, occupancy };
  }

  /** "4 Adults" / "2 Adults + 1 Child" / "2 Adults + 1 Child + 1 Infant". */
  private guestsText(booking: Booking): string {
    const children = Math.max(0, Number(booking.childrenCount) || 0);
    const infants = Math.max(0, Number(booking.infantsCount) || 0);
    // paxSize is the booking's total pax count (adults + children); it wins when the adult count was left at its default.
    const total = Math.max(Number(booking.paxSize) || 0, (Number(booking.adultsCount) || 0) + children);
    const adults = Math.max(0, total - children);
    const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '');
    return [part(adults, 'Adult', 'Adults'), part(children, 'Child', 'Children'), part(infants, 'Infant', 'Infants')]
      .filter(Boolean)
      .join(' + ');
  }

  /**
   * The email thread of this vendor on this booking: the first email sent (its subject is the thread's subject) and the
   * latest one (the message the next email replies to). Any kind counts — preliminary, amendment or final.
   * null when nothing has been sent yet, i.e. the next email starts the thread.
   */
  private async vendorThread(
    bookingId: string,
    vendorId: string,
    section: VendorEmailSection,
  ): Promise<{ first: BookingVendorEmail; last: BookingVendorEmail } | null> {
    const where = { bookingId, vendorId, section, status: 'sent' as const };
    const [first, last] = await Promise.all([
      this.repo.findOne({ where, order: { sentAt: 'ASC' } }),
      this.repo.findOne({ where, order: { sentAt: 'DESC' } }),
    ]);
    return first && last ? { first, last } : null;
  }

  private mergeFields(
    booking: Booking,
    vendor: { name: string; contactPerson: string | null },
    lines: VendorEmailLine[],
    section: VendorEmailSection,
    user: RequestUser | null | undefined,
    voucherNumbers: string,
    qtRefNo = '',
    agentCompany = '',
    hasSignatureImage = false,
    flight: { pnr?: string; agentCompanyPan?: string } = {},
    stayExtras: { tourLeader?: TourLeaderInfo | null; salesContacts?: SalesContact[]; kind?: VendorEmailKind } = {},
  ): VendorEmailMergeFields {
    let tripStart = booking.departureDate ? String(booking.departureDate).slice(0, 10) : null;
    let tripEnd = booking.returnDate ? String(booking.returnDate).slice(0, 10) : null;

    // Pre-nights / Post-nights are extra one-night days added before / after the itinerary, and the booking's departure /
    // return dates are moved to include them. Arrival and departure of the ITINERARY itself exclude them: arrival is the
    // first day after the pre-nights, departure is the last day before the post-nights (an Airport departure day, stored
    // after the post-nights, is not the itinerary's last day either — see mainItineraryDates).
    const mainDates = mainItineraryDates(Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [], tripStart, tripEnd);
    tripStart = mainDates.start;
    tripEnd = mainDates.end;

    // Service Required Date: when THIS vendor is needed — first check-in / service date to last
    // check-out / service date. Falls back to the trip dates if the lines carry none.
    // Stays: the extra Pre / Post nights are not part of the arrival / departure (they are listed on their own).
    const requiredLines = section === 'stay' && lines.some((l) => !l.nightKind) ? lines.filter((l) => !l.nightKind) : lines;
    const starts = requiredLines.map((l) => l.date).filter((d): d is string => !!d).sort();
    // A stay line's check-out is the day after its last night: the next day for an ordinary night, later for a
    // multi-day hotel package or an explicit check-out (see stayCheckOutOf).
    const ends = requiredLines
      .map((l) => (section === 'stay' ? stayCheckOutOf(l) ?? l.date : l.endDate ?? l.date))
      .filter((d): d is string => !!d)
      .sort();
    const serviceStart = starts[0] ?? tripStart;
    const serviceEnd = ends[ends.length - 1] ?? tripEnd;

    // Every distinct date this vendor is needed on (one date for a single-day service).
    const distinctDates = [...new Set(lines.map((l) => l.date).filter((d): d is string => !!d))].sort();
    const serviceDates = distinctDates.length
      ? distinctDates.map((d) => formatEmailDate(d)).join(', ')
      : formatEmailDate(serviceStart);

    const fileName = booking.bookingFileName?.trim() || booking.bookingNumber;
    // Same reference the stay email's "Booking Reference" row shows: the QT number, else the booking's own number.
    const bookingReference = qtRefNo || booking.bookingNumber || '';
    // "GPAANEA261204-O1 (GPAANEA262105)" — no brackets when the file name is missing / the same as the reference.
    const fileAndReference =
      fileName && bookingReference && fileName !== bookingReference ? `${fileName} (${bookingReference})` : fileName || bookingReference;
    const paxNames = (booking.paxDetails ?? [])
      .map((p) => p?.paxName?.trim())
      .filter((n): n is string => !!n)
      .join(', ');

    const senderName = fullName(user) ?? process.env.MAIL_FROM_NAME ?? 'Reservations';
    const senderEmail = user?.email ?? '';
    const companyName = process.env.MAIL_FROM_NAME ?? 'Travel Desk';

    // Flight emails: sector and date of each of this airline's flights, in itinerary order. The two lists line up
    // position by position, so an identical sector + date pair is only listed once.
    const isFlight = section === 'flight';
    const flightPairs = isFlight
      ? lines
          .map((l) => [l.service, formatEmailDate(l.date)] as const)
          .filter((p, i, all) => all.findIndex((x) => x[0] === p[0] && x[1] === p[1]) === i)
      : [];

    return {
      vendorName: vendor.name,
      contactPerson: vendor.contactPerson?.trim() || `${vendor.name} Team`,
      bookingNumber: booking.bookingNumber,
      guestName: booking.customerName?.trim() || 'Guest',
      destination: booking.destination ?? '',
      pax: String(booking.paxSize ?? ''),
      arrivalDate: formatEmailDate(tripStart),
      departureDate: formatEmailDate(tripEnd),
      voucherNumbers,
      senderName,
      senderEmail,
      companyName,
      bookingFileName: fileName,
      qtRefNo,
      fileRef: [fileName, qtRefNo].filter(Boolean).join(' / '),
      fileAndReference,
      paxNames: paxNames || booking.customerName?.trim() || 'Guest',
      servicesListText: buildServicesListText(lines),
      serviceArrivalDate: formatEmailDate(serviceStart),
      serviceDepartureDate: formatEmailDate(serviceEnd),
      serviceDates,
      servicesTableHtml: buildServicesTableHtml(lines, section),
      agentCompany: agentCompany || companyName,
      preNightDates: section === 'stay' ? nightExtensionText(lines, 'pre') : '',
      postNightDates: section === 'stay' ? nightExtensionText(lines, 'post') : '',
      stayDetailsHtml:
        section === 'stay'
          ? buildStayDetailsHtml(lines, {
              // The QT reference number; a booking that did not come from a quotation falls back to its own number.
              bookingReference: qtRefNo || booking.bookingNumber,
              bookingFileName: fileName,
              guests: this.guestsText(booking),
            })
          : '',
      // Stay preliminary: trip details, visit dates and extra-night tables, then the agent's sales contacts.
      groupDetailsHtml:
        section === 'stay'
          ? (() => {
              const rooming = this.roomingOf(booking);
              return buildStayGroupDetailsHtml(lines, {
                bookingFileName: fileName,
                bookingReference,
                paxCount: Math.max(0, Number(booking.paxSize) || 0),
                tourLeader: stayExtras.tourLeader ?? null,
                variant: stayExtras.kind === VendorEmailKind.FINAL ? 'final' : 'preliminary',
                membersByRoomType: rooming.members,
                occupancyByRoomType: rooming.occupancy,
                paxNameById: new Map((booking.paxDetails ?? []).map((p) => [p.id, p.paxName?.trim() || (p.label ? `Pax ${p.label}` : '')] as [string, string])),
              });
            })()
          : '',
      packageServicesHtml: section === 'stay' ? buildStayPackageServicesHtml(lines) : '',
      salesContactsHtml: section === 'stay' ? buildSalesContactsHtml(stayExtras.salesContacts ?? []) : '',
      // The sender's signature image is added at the end on send; without one, sign off with name / email / company.
      senderSignatureHtml: hasSignatureImage
        ? ''
        : `<p>${[senderName, senderEmail, companyName].filter(Boolean).map(escapeHtml).join('<br/>')}</p>`,
      flightSectors: flightPairs.map((p) => p[0]).join('; '),
      flightDates: flightPairs.map((p) => p[1]).join('; '),
      pnr: isFlight ? flight.pnr || '—' : '',
      agentCompanyPan: isFlight ? flight.agentCompanyPan || '—' : '',
      flightPaxTableHtml: isFlight ? buildFlightPaxTableHtml(booking.paxDetails ?? []) : '',
      flightPaxDetailsTableHtml: isFlight ? buildFlightPaxDetailsTableHtml(booking.paxDetails ?? []) : '',
      transportDetailsHtml: section === 'transport' ? buildTransportDetailsHtml(lines) : '',
      vehicleNumbers: section === 'transport' ? buildTransportVehicleText(lines, 'vehicleNumber') : '',
      roadCaptains: section === 'transport' ? buildTransportVehicleText(lines, 'roadCaptain') : '',
    };
  }

  /** Saved template of this kind's category — the one asked for, else the default, else null (= built-in text). */
  private async pickTemplate(kind: VendorEmailKind, section: VendorEmailSection, templateId?: string) {
    const category = VENDOR_EMAIL_CATEGORY[kind];
    // findAll(category) also returns "general" templates; vendor emails only use their own categories.
    const saved = (await this.emailTemplateService.findAll(category)).filter((t) => t.category === category);
    // The Stay preliminary and final emails always open with the built-in text (Reservation Team format);
    // a saved template — the shared "default" one included — is only used when the sender picks it by hand.
    // The flight preliminary and final emails likewise always open with the built-in Ticketing format.
    const builtInIsDefault =
      (section === 'stay' && (kind === VendorEmailKind.PRELIMINARY || kind === VendorEmailKind.FINAL || kind === VendorEmailKind.AMENDMENT)) ||
      (section === 'flight' && (kind === VendorEmailKind.PRELIMINARY || kind === VendorEmailKind.FINAL));
    const chosen =
      (templateId ? saved.find((t) => t.id === templateId) : null) ??
      (builtInIsDefault ? null : saved.find((t) => t.isDefault)) ??
      null;
    return { saved, chosen, builtInIsDefault };
  }

  async compose(
    booking: Booking,
    q: VendorEmailComposeQueryDto,
    user?: RequestUser | null,
  ): Promise<VendorEmailCompose> {
    await this.assertMayEmail(user, q.section);
    const lines = await this.linesFor(booking, q.section, q.vendorId, q.itineraryId, q.vehicleNumber);
    // Every vendor the lines sit under (one vendor, except for a vehicle-number email whose number runs under several).
    const involvedIds = [...new Set(lines.map((l) => l.vendorId))];
    // Preliminary and final emails still go out after approval (they change nothing); an amendment does.
    if (q.kind === VendorEmailKind.AMENDMENT) {
      for (const id of involvedIds) {
        await this.invoices.assertVendorUnlocked(booking.id, q.section, id, lines.find((l) => l.vendorId === id)!.vendorName, user);
      }
    }
    const vendor = await this.vendorRepo.findOne({ where: { id: q.vendorId } });
    this.fillStayRoomCategory(lines, vendor);
    const vendorInfo = { name: vendor?.name ?? lines[0].vendorName, contactPerson: vendor?.contactPerson ?? null };

    const { saved, chosen, builtInIsDefault } = await this.pickTemplate(q.kind, q.section, q.templateId);
    const builtIn = defaultVendorTemplate(q.kind, q.section);
    const subjectSrc = chosen?.subject ?? builtIn.subject;
    const bodySrc = chosen?.bodyHtml ?? builtIn.bodyHtml;

    // Voucher numbers don't exist until the final email is sent — leave the token in place.
    const [qtRefNo, agentCompany, hasSignatureImage, pnr] = await Promise.all([
      this.qtRefFor(booking),
      this.agentCompanyFor(booking),
      this.senderHasSignatureImage(user),
      this.flightPnrFor(booking, lines, q.section),
    ]);
    const agentCompanyPan = await this.agentCompanyPanFor(agentCompany, q.section);
    const stayExtras = await this.stayExtrasFor(booking, q.section, q.kind);
    // Service Order Voucher (stay and activity supplier): the booking's tour leader, whether or not the itinerary's "Tour leader" switch is on.
    const voucherLeader = q.section === 'stay' || q.section === 'suppliers' ? await this.bookingTourLeader(booking).catch(() => null) : null;
    const fields = this.mergeFields(booking, vendorInfo, lines, q.section, user, VOUCHER_TOKEN, qtRefNo, agentCompany, hasSignatureImage, {
      pnr,
      agentCompanyPan,
    }, stayExtras);

    // Every email the supplier has on file goes in To (sales desk first, then the general inbox);
    // the sender can still add more by hand in the dialog.
    // A vehicle number that runs under several vendors goes to all of them in ONE email (the primary vendor's addresses first).
    const otherVendors = involvedIds.length > 1 ? await this.vendorRepo.find({ where: { id: In(involvedIds.filter((id) => id !== q.vendorId)) } }) : [];
    const to = [vendor, ...otherVendors]
      .flatMap((v) => [v?.salesEmail, v?.email])
      .filter((e): e is string => !!e?.trim())
      .map((e) => e.trim())
      .filter((e, i, all) => all.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);

    const [existingVouchers, previous] = await Promise.all([
      q.kind === VendorEmailKind.FINAL
        ? this.voucherService.list(booking.id).then((all) =>
            all
              .filter((v) => involvedIds.includes(v.vendorId as string) && v.status !== VoucherStatus.CANCELLED)
              .map((v) => ({ id: v.id, voucherNumber: v.voucherNumber, dayNumber: v.dayNumber })),
          )
        : Promise.resolve([]),
      this.repo.find({
        where: { bookingId: booking.id, vendorId: q.vendorId, status: 'sent' },
        order: { sentAt: 'DESC' },
        take: 10,
      }),
    ]);

    // Every email after the first one is a reply in the same thread (same subject with "Re: " in front — mail
    // clients only group messages with a matching subject), whatever its kind or saved template.
    const thread = await this.vendorThread(booking.id, q.vendorId, q.section);
    // The Stay amendment has its own subject ("Amended Booking …") instead of the thread's first subject. Whatever the
    // subject is, the sender can edit it in the dialog and the edited text is what goes out (see send()).
    // Transport emails always carry their own subject ("Preliminary / Amendment / Final Booking - (…)") instead of the thread's first one.
    const keepOwnSubject = (q.section === 'stay' && q.kind === VendorEmailKind.AMENDMENT) || q.section === 'transport';
    const mergedOwnSubject = mergeVendorSubject(subjectSrc, fields);
    const subject =
      thread && !keepOwnSubject
        ? withRe(thread.first.subject)
        : // Transport: the booking number (as in the modal title) always follows the file name, even when a saved template's subject does not carry it.
          q.section === 'transport'
          ? ensureBookingNoInSubject(mergedOwnSubject, fields.bookingFileName, fields.bookingNumber)
          : mergedOwnSubject;

    return {
      kind: q.kind,
      section: q.section,
      bookingNumber: booking.bookingNumber,
      vendor: { id: q.vendorId, name: vendorInfo.name, contactPerson: vendorInfo.contactPerson },
      to,
      cc: [],
      bcc: [],
      subject,
      bodyHtml: mergeVendorBody(bodySrc, fields, q.kind),
      templateId: chosen?.id ?? null,
      templateName: chosen?.name ?? builtIn.name,
      templates: [
        { id: null, name: builtIn.name, isDefault: builtInIsDefault || !saved.some((t) => t.isDefault) },
        ...saved.map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault && !builtInIsDefault })),
      ],
      serviceCount: lines.length,
      dayNumbers: [...new Set(lines.map((l) => l.dayNumber))].sort((a, b) => a - b),
      itineraryTitles: [...new Set(lines.map((l) => l.itineraryTitle).filter((t): t is string => !!t))],
      vouchers: {
        supported: q.section === 'stay' || q.section === 'transport',
        existing: existingVouchers,
      },
      voucherPrefill:
        q.section === 'stay'
          ? this.withNightRows(booking, lines, buildStayServiceVoucherPrefill(lines, {
              bookingReference: qtRefNo || booking.bookingNumber || '',
              tripCode: booking.bookingFileName?.trim() || booking.bookingNumber || '',
              // Name of the Service Provider = the hotel this email goes to (not the agent).
              serviceProvider: vendorInfo.name?.trim() || lines[0]?.vendorName?.trim() || '',
              tourLeaderName: voucherLeader?.name || stayExtras.tourLeader?.name?.trim() || '',
              paxCount: Math.max(0, Number(booking.paxSize) || 0),
              agentCompany,
              // Same tour leader / rooming list the email body uses, so "Room Required" matches its "ROOMS REQUIRED" line.
              tourLeader: stayExtras.tourLeader ?? null,
              occupancyByRoomType: this.roomingOf(booking).occupancy,
            }))
          : q.section === 'suppliers'
            ? buildActivityServiceVoucherPrefill(lines, vendor?.activityVendorRates ?? [], {
                bookingReference: qtRefNo || booking.bookingNumber || '',
                tripCode: booking.bookingFileName?.trim() || booking.bookingNumber || '',
                serviceProvider: vendorInfo.name?.trim() || lines[0]?.vendorName?.trim() || '',
                tourLeaderName: voucherLeader?.name || '',
                paxCount: Math.max(0, Number(booking.paxSize) || 0),
                agentCompany,
              })
            : null,
      replyTo: thread ? { sentAt: new Date(thread.last.sentAt).toISOString(), subject: thread.last.subject } : null,
      previous: previous.map((p) => ({ kind: p.kind, sentAt: new Date(p.sentAt).toISOString(), sentByName: p.sentByName })),
    };
  }

  /** Adds the guests of the Pre / Post night vouchers to the stay voucher pre-fill. */
  private withNightRows(booking: Booking, lines: VendorEmailLine[], prefill: StayServiceVoucherPrefill): StayServiceVoucherPrefill {
    const ctx = {
      membersByRoomType: this.roomingOf(booking).members,
      paxNameById: new Map((booking.paxDetails ?? []).map((p) => [p.id, p.paxName?.trim() || (p.label ? `Pax ${p.label}` : '')] as [string, string])),
    };
    return { ...prefill, preNightRows: buildNightVoucherRows(lines, 'pre', ctx), postNightRows: buildNightVoucherRows(lines, 'post', ctx) };
  }

  /** Stamp "airline emailed" on the Ticketing records of this airline's STOL / International lines. Best effort. */
  private async markTicketingEmailed(booking: Booking, vendorId: string, vendorName: string, sentByName: string | null): Promise<void> {
    const name = (vendorName ?? '').trim().toLowerCase();
    const keys = collectAirlineLines(booking)
      .filter((l) => isEmailedSectorClass(l.sectorClass) && (l.airlineId === vendorId || (!!name && l.airlineName.trim().toLowerCase() === name)))
      .map((l) => l.lineKey);
    if (!keys.length) return;
    const recs = await this.ticketingRepo.find({ where: { bookingId: booking.id, lineKey: In(keys) } });
    const now = new Date();
    for (const rec of recs) {
      rec.emailSentAt = now;
      rec.emailSentByName = sentByName;
    }
    if (recs.length) await this.ticketingRepo.save(recs);
  }

  // ── Send ────────────────────────────────────────────────────────────────

  async send(
    booking: Booking,
    dto: SendBookingVendorEmailDto,
    user?: RequestUser | null,
  ): Promise<{
    id: string;
    sentTo: string[];
    attachments: string[];
    voucherNumbers: string[];
    requestsMovedToOngoing: number;
  }> {
    await this.assertMayEmail(user, dto.section);
    const lines = await this.linesFor(booking, dto.section, dto.vendorId, dto.itineraryId, dto.vehicleNumber);
    const involvedIds = [...new Set(lines.map((l) => l.vendorId))];
    if (dto.kind === VendorEmailKind.AMENDMENT) {
      for (const id of involvedIds) {
        await this.invoices.assertVendorUnlocked(booking.id, dto.section, id, lines.find((l) => l.vendorId === id)!.vendorName, user);
      }
    }
    const vendor = await this.vendorRepo.findOne({ where: { id: dto.vendorId } });
    this.fillStayRoomCategory(lines, vendor);
    const vendorInfo = { name: vendor?.name ?? lines[0].vendorName, contactPerson: vendor?.contactPerson ?? null };

    // Sent AS the office user (so the vendor's reply reaches that person) — same rule as emailing the customer PDF.
    const credential = user?.id ? await this.gmailCredentialService.getCredentialForSend(user.id) : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.

    // 1) Vouchers (final booking of a hotel / transport vendor) — made BEFORE sending; if a PDF cannot
    //    be produced nothing is sent, so a "final" email never goes out without its voucher.
    // Flights (ticketing) have no service voucher.
    const wantsVouchers = dto.kind === VendorEmailKind.FINAL && dto.section !== 'flight' && dto.attachVouchers !== false;
    const vouchers: Awaited<ReturnType<BookingVoucherService['ensureForVendor']>> = [];
    if (wantsVouchers) {
      for (const id of involvedIds) vouchers.push(...(await this.voucherService.ensureForVendor(booking, id, dto.section, user?.id)));
    }
    const attachments: MailAttachment[] = [];
    for (const v of vouchers) {
      let content: Buffer;
      try {
        content = await this.voucherService.getPdfBuffer(booking.id, v.id);
      } catch (err: any) {
        throw new BadRequestException(`Could not create the PDF for voucher ${v.voucherNumber}: ${err?.message ?? 'unknown error'}`);
      }
      attachments.push({ filename: `${v.voucherNumber}.pdf`, content, contentType: 'application/pdf' });
    }
    const voucherNumbers = vouchers.map((v) => v.voucherNumber);

    // Final booking of a HOTEL: files built in the browser and sent along with this request — the Rooming List (Excel) that the
    // booking page's "Guest Lists" menu produces, and PDFs (the Service Order Voucher, invoices). Only a real .xlsx or .pdf is accepted.
    // Transport final emails send only the invoice PDFs this way.
    if (dto.kind === VendorEmailKind.FINAL && (dto.section === 'stay' || dto.section === 'suppliers' || dto.section === 'transport')) {
      for (const f of dto.extraAttachments ?? []) {
        const filename = (f.filename ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 120);
        const content = Buffer.from(f.contentBase64 ?? '', 'base64');
        if (/\.pdf$/i.test(filename)) {
          // A PDF starts with "%PDF".
          if (content.length < 5 || content.length > 5 * 1024 * 1024 || content.subarray(0, 4).toString('latin1') !== '%PDF') {
            throw new BadRequestException(`The attachment ${filename} is not a valid PDF file — nothing was sent.`);
          }
          attachments.push({ filename, content, contentType: 'application/pdf' });
          continue;
        }
        // An .xlsx is a zip file: it starts with "PK".
        if (!/\.xlsx$/i.test(filename) || content.length < 4 || content.length > 5 * 1024 * 1024 || content[0] !== 0x50 || content[1] !== 0x4b) {
          throw new BadRequestException('The rooming list attachment is not a valid Excel (.xlsx) file — nothing was sent.');
        }
        attachments.push({
          filename,
          content,
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      }
    }

    // Final booking of a FLIGHT: the files the sender attached by hand in the dialog (tickets and the like). The type is
    // checked from the file's first bytes, not just its name.
    if (dto.kind === VendorEmailKind.FINAL && dto.section === 'flight') {
      let total = 0;
      for (const f of dto.extraAttachments ?? []) {
        const filename = (f.filename ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 120);
        const content = Buffer.from(f.contentBase64 ?? '', 'base64');
        total += content.length;
        const kind = flightAttachmentKind(filename, content);
        if (!kind) throw new BadRequestException(`The attachment ${filename || 'file'} is not a supported file (PDF, image, Word or Excel) — nothing was sent.`);
        if (content.length > 5 * 1024 * 1024 || total > 8 * 1024 * 1024) {
          throw new BadRequestException('The attachments are too large (max 5 MB each, 8 MB in total) — nothing was sent.');
        }
        attachments.push({ filename, content, contentType: kind });
      }
    }

    // 2) Merge once more (resolves {{voucherNumbers}} and any placeholder the sender typed in by hand).
    const [qtRefNo, agentCompany, hasSignatureImage, pnr] = await Promise.all([
      this.qtRefFor(booking),
      this.agentCompanyFor(booking),
      this.senderHasSignatureImage(user),
      this.flightPnrFor(booking, lines, dto.section),
    ]);
    const agentCompanyPan = await this.agentCompanyPanFor(agentCompany, dto.section);
    const stayExtras = await this.stayExtrasFor(booking, dto.section, dto.kind);
    const fields = this.mergeFields(booking, vendorInfo, lines, dto.section, user, voucherNumbers.join(', ') || '—', qtRefNo, agentCompany, hasSignatureImage, {
      pnr,
      agentCompanyPan,
    }, stayExtras);
    const mergedSubject = mergeVendorSubject(dto.subject, fields);
    const mergedBody = mergeVendorBody(dto.bodyHtml, fields, dto.kind);

    const leftovers = [...leftoverPlaceholders(mergedSubject), ...leftoverPlaceholders(mergedBody)];
    if (leftovers.length) {
      throw new BadRequestException(`Replace or remove these merge fields before sending: ${[...new Set(leftovers)].join(', ')}`);
    }
    if (dto.kind === VendorEmailKind.AMENDMENT && mergedBody.includes(AMENDMENT_NOTE_MARKER)) {
      throw new BadRequestException(`Describe what changed — replace "${AMENDMENT_NOTE_MARKER}" in the message before sending.`);
    }

    // 3) Send.
    const template = dto.templateId ? await this.emailTemplateService.findOne(dto.templateId).catch(() => null) : null;
    const design = template?.design ?? DEFAULT_EMAIL_DESIGN_KEY;
    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(user?.id, dto.includeSignature);
    // Every email after the first replies into this vendor's thread of this booking (see vendorThread).
    const thread = await this.vendorThread(booking.id, dto.vendorId, dto.section);
    const replyTarget = thread?.last ?? null;
    // The subject the sender saw (and may have edited) in the compose dialog — the compose step already starts from
    // the thread's "Re: …" subject where there is one.
    const subject = mergedSubject;

    const styledBody = styleBareTables(mergedBody);
    const html = renderDesignedEmailHtml({ design, subjectLine: subject, bodyHtml: signature ? signature.appendTo(styledBody) : styledBody });
    const cc = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    const bcc = (dto.bcc ?? []).map((e) => e.trim()).filter(Boolean);
    const sentByName = fullName(user);

    const rowId = randomUUID();
    const base = {
      id: rowId,
      bookingId: booking.id,
      section: dto.section,
      kind: dto.kind,
      vendorId: dto.vendorId,
      vendorName: vendorInfo.name,
      itineraryIds: itineraryIdsOf(lines),
      dayNumbers: [...new Set(lines.map((l) => l.dayNumber))].sort((a, b) => a - b),
      toEmails: dto.to,
      ccEmails: cc,
      subject,
      templateId: template?.id ?? null,
      templateName: template?.name ?? null,
      voucherIds: vouchers.map((v) => v.id),
      sentById: user?.id ?? null,
      sentByName,
    };
    const logBase = {
      sourceType: 'booking_vendor',
      bookingId: booking.id,
      // stay / transport / flight / suppliers — the section the vendor belongs to.
      department: dto.section as string,
      sourceTitle: `${booking.bookingNumber} · ${vendorInfo.name} · ${VENDOR_EMAIL_KIND_LABEL[dto.kind]}`,
      templateId: template?.id ?? null,
      templateName: template?.name ?? null,
      design,
      to: dto.to,
      cc,
      subject,
      bodyHtml: signature ? signature.forLog(html) : html,
      attachmentFilename: attachments.map((a) => a.filename).join(', ') || null,
      // The real files (vouchers, rooming list, tickets ...) — kept on the log so they can be opened / deleted there.
      attachments: attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
      sentByUserId: user?.id ?? null,
      sentByName,
      recipientType: 'other' as const,
      recipientName: vendorInfo.name,
    };

    let sentSubject = subject;
    try {
      const sent = await this.mailService.send({
        to: dto.to,
        cc: cc.length ? cc : undefined,
        bcc: bcc.length ? bcc : undefined,
        messageId: vendorMessageId(rowId),
        // One thread per vendor per booking: MailService replies to the newest message of that thread; this is the
        // fallback parent (the last email we know of) for a thread that has no stored Message-IDs yet.
        threadScope: vendorThreadScope(booking.id, dto.vendorId, dto.section),
        inReplyTo: replyTarget ? vendorMessageId(replyTarget.id) : undefined,
        subject,
        // The subject is the one typed in the dialog, even inside a running thread (it is still sent as a reply).
        keepSubject: true,
        html,
        // The signature image rides along inline; it is deliberately NOT in `attachments`, which also feeds the log's file list.
        attachments: attachments.length || signature ? [...attachments, ...(signature ? [signature.attachment] : [])] : undefined,
        senderOverride: credential ? { ...credential, displayName: sentByName ?? undefined } : undefined,
        ...sharedSenderIdentity(user, !!credential),
      });
      // The subject that really went out (the thread's subject), so the history and the log show it.
      sentSubject = sent.subject || subject;
    } catch (err: any) {
      const failedLog = await this.emailLogService
        .record({ ...logBase, status: EmailLogStatus.FAILED, errorMessage: err?.message ?? 'Failed to send email' })
        .catch(() => null);
      await this.repo.save(
        this.repo.create({ ...base, status: 'failed', errorMessage: err?.message ?? 'Failed to send email', emailLogId: failedLog?.id ?? null }),
      );
      throw err;
    }

    const log = await this.emailLogService.record({ ...logBase, subject: sentSubject, status: EmailLogStatus.SENT }).catch(() => null);

    // 4) Everything below is best-effort — the email is already out.
    let movedTaskIds: string[] = [];
    if (dto.kind === VendorEmailKind.PRELIMINARY) {
      try {
        movedTaskIds = await this.taskService.markSectionRequestsOngoing(
          booking.id,
          TASK_SECTIONS_FOR[dto.section],
          { itineraryIds: itineraryIdsOf(lines) },
          user,
          `sent the preliminary booking email to ${vendorInfo.name}`,
        );
      } catch (err) {
        this.logger.warn(`Could not move requests to On going for ${booking.bookingNumber}: ${(err as Error)?.message}`);
      }
    }
    for (const v of vouchers) {
      await this.voucherService.markSent(booking.id, v.id).catch(() => undefined);
    }
    // The final email of an airline also counts as "Airline emailed" on the Ticketing tab for its STOL / International sectors.
    if (dto.kind === VendorEmailKind.FINAL && dto.section === 'flight') {
      await this.markTicketingEmailed(booking, dto.vendorId, vendorInfo.name, sentByName).catch((err) =>
        this.logger.warn(`Could not mark the ticketing lines as emailed for ${booking.bookingNumber}: ${(err as Error)?.message}`),
      );
    }
    // The Reservation "Final booking due" task for this hotel is done once its final email is out.
    if (dto.kind === VendorEmailKind.FINAL && dto.section === 'stay') {
      await this.hotelFinalTasks.closeAfterFinalEmail(booking, dto.vendorId, user);
    }

    const row = await this.repo.save(
      this.repo.create({ ...base, subject: sentSubject, status: 'sent', taskIds: movedTaskIds, emailLogId: log?.id ?? null }),
    );

    return {
      id: row.id,
      sentTo: dto.to,
      attachments: attachments.map((a) => a.filename),
      voucherNumbers,
      requestsMovedToOngoing: movedTaskIds.length,
    };
  }
}
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, hasAdminTierRole } from '@app/auth';
import { Department } from '../departments/entities/department.entity';
import { Booking, BookingStatus, BookingCostingLine, BookingCostingSummary } from '../bookings/entities/booking.entity';
import { Vendor } from '../vendors/entities/vendor.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus, OPEN_TASK_STATUSES, isOpenTaskStatus } from '../bookings/entities/booking-task.entity';
import {
  BookingSupplierStatus,
  SupplierType,
  SupplierBookingStatusValue,
} from '../bookings/entities/booking-supplier-status.entity';
import { BookingSupplierStatusService } from '../bookings/services/booking-supplier-status.service';
import { LOCKED_BOOKING_STATUSES } from '../bookings/services/bookings.service';
import { BookingTaskService, prettyStatus } from '../bookings/services/booking-task.service';
import { BookingHotelFinalTaskService } from '../bookings/services/booking-hotel-final-task.service';
import { BookingAutoConfirmService } from '../bookings/services/booking-auto-confirm.service';
import { BookingSectionTaskAccessService } from '../bookings/services/booking-section-task-access.service';
import { SECTION_BY_DASHBOARD_CODE } from '../bookings/utils/task-section.util';
import type { ItineraryDay } from '../itinerary/entities/itinerary.entity';
import type { RequestUser } from '../itinerary/services/itinerary.service';
import { MailService } from '../mail/services/mail.service';
import { EmailLogService } from '../mail/services/email-log.service';
import { EmailLogStatus } from '../mail/entities/email-log.entity';
import { EmailTemplateService } from '../mail/services/email-template.service';
import { UserGmailCredentialService } from '../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../mail/utils/shared-sender.util';
import { renderDesignedEmailHtml, DEFAULT_EMAIL_DESIGN_KEY } from '../mail/utils/email-design.utils';
import { SendVendorEmailDto } from './dto/send-vendor-email.dto';
import { DashboardLineStatus, DASHBOARD_LINE_STATUSES } from './dto/update-line-status.dto';

// ── Query shape ──────────────────────────────────────────────────────────────

export interface DepartmentDashboardQuery {
  /** Only honored for super_admin users — see canSwitchDepartment(). */
  departmentCode?: string;
  search?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  /**
   * Reservation (Hotel) only — which of Sales' requests to show: 'open' (default, to do + in
   * progress), 'resolved' (closed by the person who sent them) or 'all'. Ignored for every
   * other department.
   */
  requestStatus?: string;
}

/**
 * One request Sales sent to this department from the booking's Itinerary table
 * ("Send request" on a section band) — what the Reservation dashboard is driven by.
 */
export interface DashboardRequest {
  taskId: string;
  /** Sales' instruction for the department. */
  note: string | null;
  sentById: string | null;
  sentByName: string | null;
  /** ISO timestamp the request was sent. */
  sentAt: string;
  /** yyyy-MM-dd, or null when Sales set no due date. */
  dueDate: string | null;
  priority: BookingTaskPriority;
  taskStatus: BookingTaskStatus;
  /** Multi-package bookings: the itinerary the request is for (null = whole booking). */
  itineraryId: string | null;
  itineraryTitle: string | null;
}

// ── One flattened line item per department type ──────────────────────────────
// Every row carries the same booking-context fields plus whatever's specific
// to that selection type, so the frontend can render one table per
// department without needing to know the underlying itinerary shape.

interface BookingContext {
  bookingId: string;
  bookingNumber: string;
  itineraryTitle: string | null;
  destination: string | null;
  customerName: string | null;
  departureDate: string | null;
  returnDate: string | null;
  /**
   * Status of THIS row only (one of DASHBOARD_LINE_STATUSES, or '' when
   * nobody has set one and the booking itself isn't confirmed/cancelled).
   * Set per row — see lineKey and BookingContext#bookingStatus.
   */
  status: string;
  /** Status of the booking as a whole (BookingStatus) — what the Bookings list shows. */
  bookingStatus: string;
  /** Identifies this single row: `<DEPT_CODE>:<dayNumber>:<index within that day>`. */
  lineKey: string;
  dayNumber: number;
  /**
   * Multi-package bookings only: the costing package (itinerary) this row's day belongs to.
   * Null on single-package bookings.
   */
  itineraryId: string | null;
  /**
   * Reservation (Hotel) only: the Sales request(s) that put this row on the dashboard, most
   * pressing first (open before resolved, then earliest due date, then priority, then newest).
   * `request` is requests[0]. Always null / [] for other departments.
   */
  request: DashboardRequest | null;
  requests: DashboardRequest[];
}

/** Vendor contact snapshot attached to any item that references a vendor, so the
 *  dashboard can offer "email this vendor" without a second round-trip. */
interface VendorContact {
  vendorId: string | null;
  vendorEmail: string | null;
  /** Sales-desk address, when the vendor has one on file — preferred over the general inbox for booking correspondence. */
  vendorSalesEmail: string | null;
  vendorPhone: string | null;
  vendorContactPerson: string | null;
}

export interface TransportDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  serviceName: string | null;
  vehicleTypeName: string | null;
  capacity: number | null;
  isReserved: boolean;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
  notes: string | null;
  /**
   * The reviewed itinerary-costing-sheet figure for this vendor line, when
   * it can be matched unambiguously (see resolveExactNettPayable). Null
   * when there's no costing sheet on this booking, or the vendor/service
   * appears more than once in the booking and the costing sheet merged
   * those occurrences into one line — in that case `totalPrice` above
   * (the itinerary-snapshot value) is the best available figure and the
   * frontend should fall back to it.
   */
  exactNettPayable: number | null;
}

export interface HotelRoomLineItem {
  roomTypeName: string;
  capacity: number;
  nettPayable: number;
  fitPrice: number;
  gitPrice: number;
}

/** One meal plan / package line for the stay, e.g. "AP Package" with its validity window. */
export interface HotelPackageLineItem {
  name: string;
  duration: string | null;
}

export interface HotelDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  checkIn: string | null;
  checkOut: string | null;
  rooms: HotelRoomLineItem[];
  /**
   * Meal plan / package selected for the stay (e.g. "AP Package"). Reads the
   * current `packageLines` mechanism first and falls back to the legacy
   * per-meal `mealLines` capture when a hotel selection predates packages —
   * without this fallback, older/other bookings silently showed "Not set"
   * even though a meal plan had in fact been chosen at itinerary time.
   */
  mealPackages: string[];
  /** Same package selections as `mealPackages`, with duration for detail views. */
  packages: HotelPackageLineItem[];
  /** Additional products/add-ons booked alongside the room (e.g. airport transfer). */
  addOns: string[];
  currency: string;
  notes: string | null;
  /** Costing-sheet total for this whole hotel selection (all rooms), when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactNettPayable: number | null;
}

export interface PermitDashboardItem extends BookingContext {
  serviceName: string;
  permitName: string | null;
  totalNpr: number;
  totalUsd: number;
  currency: string;
  notes: string | null;
  /** Costing-sheet USD total for this permit line, when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactTotalUsd: number | null;
  /** Costing-sheet NPR total for this permit line, when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactTotalNpr: number | null;
}

export interface TicketingDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  sectorName: string | null;
  flightNumber: string | null;
  sellingPrice: number;
  currency: string;
  notes: string | null;
  /** Costing-sheet total for this fare, when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactNettPayable: number | null;
}

/** Guides are an internal service, not a vendor — no VendorContact here. */
export interface GuideDashboardItem extends BookingContext {
  serviceName: string;
  roleName: string | null;
  totalPrice: number;
  perPersonPrice: number | null;
  currency: string;
  notes: string | null;
  /** Costing-sheet total for this guide line, when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactNettPayable: number | null;
}

export interface ActivitySupplierDashboardItem extends BookingContext, VendorContact {
  vendorName: string;
  activityName: string | null;
  totalUsd: number;
  currency: string;
  notes: string | null;
  /** Costing-sheet total for this activity line, when unambiguously matched. See TransportDashboardItem#exactNettPayable. */
  exactNettPayable: number | null;
}

export type DashboardItem =
  | TransportDashboardItem
  | HotelDashboardItem
  | PermitDashboardItem
  | TicketingDashboardItem
  | GuideDashboardItem
  | ActivitySupplierDashboardItem;

/** Deduplicated vendor referenced by at least one item in the current result set — powers the "Email Vendors" picker without the frontend having to recompute it from `items`. */
export interface DashboardVendorSummary {
  id: string;
  name: string;
  email: string | null;
  salesEmail: string | null;
  phone: string | null;
  contactPerson: string | null;
  /** How many line items in the current result set reference this vendor. */
  itemCount: number;
}

export interface DepartmentDashboardResponse {
  department: { id: string; name: string; code: string; color: string | null } | null;
  /** True for admin/super_admin/manager users — controls whether the frontend shows a department switcher. */
  canSwitchDepartment: boolean;
  availableDepartments: { id: string; name: string; code: string; color: string | null }[];
  supported: boolean;
  /**
   * True when this department's dashboard is driven by Sales' requests (Reservation / Hotel):
   * only bookings with a request routed to it appear, and every row carries `request`.
   */
  requestsEnabled: boolean;
  stats: {
    totalBookings: number;
    totalItems: number;
    upcomingCount: number;
    totalsByCurrency: Record<string, number>;
    /** Distinct Sales requests behind the rows currently shown (0 unless requestsEnabled). */
    requestCount: number;
  };
  items: DashboardItem[];
  /** Vendors behind the current items, for the "Email Vendors" feature. Empty for departments (e.g. Permit) with no vendor concept. */
  vendors: DashboardVendorSummary[];
}

@Injectable()
export class DepartmentDashboardService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(BookingSupplierStatus)
    private readonly supplierRepo: Repository<BookingSupplierStatus>,
    @InjectRepository(BookingTask)
    private readonly taskRepo: Repository<BookingTask>,
    private readonly supplierStatusService: BookingSupplierStatusService,
    private readonly bookingTaskService: BookingTaskService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
    private readonly autoConfirm: BookingAutoConfirmService,
    private readonly sectionTaskAccess: BookingSectionTaskAccessService,
    private readonly mailService: MailService,
    private readonly emailLogService: EmailLogService,
    private readonly emailTemplateService: EmailTemplateService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
  ) {}

  // ── Access helpers ───────────────────────────────────────────────────────────
  // Department dashboard access is strictly scoped: a super_admin can see
  // every department (and switch between them via ?departmentCode=), while
  // every other role — regardless of seniority (admin, *_manager, etc.) — is
  // pinned to their own assigned department only (Transport user → Transport
  // view, Hotel/Accommodation user → Hotel view, and so on). This is
  // intentionally narrower than the old "admin or *_manager" convention used
  // by itinerary.unlock — that concern is allowed to diverge from this one.
  private canSwitchDepartment(currentUser?: RequestUser | null): boolean {
    if (!currentUser) return true;
    const roles = currentUser.roles ?? [];
    return roles.includes('super_admin');
  }

  private async resolveOwnDepartment(currentUser?: RequestUser | null): Promise<Department | null> {
    if (!currentUser) return null;
    const user = await this.userRepo.findOne({
      where: { id: currentUser.id },
      relations: ['department'],
    });
    return user?.department ?? null;
  }

  // ── Selection-array key per department code ───────────────────────────────
  private static readonly SUPPORTED_CODES = new Set(['TRANSPORT', 'HOTEL', 'PERMIT', 'TICKETING', 'GUIDE', 'ACTIVITY_SUPPLIER']);
  /**
   * Departments whose rows are ALSO tracked on the booking detail page's
   * Itinerary table (booking_supplier_statuses). For these, the itinerary
   * table and this dashboard share one status — see effectiveLineStatus().
   */
  private static readonly SUPPLIER_TYPE_BY_CODE: Record<string, SupplierType> = {
    HOTEL: SupplierType.HOTEL,
    TRANSPORT: SupplierType.TRANSPORT,
    GUIDE: SupplierType.GUIDE,
    TICKETING: SupplierType.FLIGHT,
  };
  /**
   * Departments whose dashboard is DRIVEN BY SALES' REQUESTS: nothing shows up until Sales
   * presses "Send request" on that department's section of a booking's Itinerary table. The
   * value is the Itinerary-table section(s) whose requests feed the dashboard.
   * (Other departments keep showing every booking, as before.)
   */
  private static readonly REQUEST_SECTIONS_BY_CODE: Record<string, string[]> = {
    HOTEL: ['stay'],
  };
  /** Departments whose line items carry a vendor (Permit is service-based; Guide is an internal service — neither is vendor-based). */
  private static readonly VENDOR_BACKED_CODES = new Set(['TRANSPORT', 'HOTEL', 'TICKETING', 'ACTIVITY_SUPPLIER']);

  async getSummary(query: DepartmentDashboardQuery, currentUser?: RequestUser): Promise<DepartmentDashboardResponse> {
    const canSwitch = this.canSwitchDepartment(currentUser);
    const ownDepartment = await this.resolveOwnDepartment(currentUser);

    let targetDepartment: Department | null = ownDepartment;

    if (query.departmentCode) {
      const code = query.departmentCode.trim().toUpperCase();
      if (!canSwitch && (!ownDepartment || ownDepartment.code !== code)) {
        throw new ForbiddenException('You can only view your own department\'s dashboard');
      }
      const requested = await this.departmentRepo.findOne({ where: { code } });
      if (!requested) throw new BadRequestException(`Unknown department code "${code}"`);
      targetDepartment = requested;
    }

    if (!targetDepartment) {
      if (canSwitch) {
        // Admin/manager with no department of their own — default to the
        // first active department so the page isn't just empty on first load.
        targetDepartment = await this.departmentRepo.findOne({
          where: { isActive: true },
          order: { isDefault: 'DESC', name: 'ASC' },
        });
      }
      if (!targetDepartment) {
        return {
          department: null,
          canSwitchDepartment: canSwitch,
          availableDepartments: canSwitch ? await this.listAvailableDepartments() : [],
          supported: false,
          requestsEnabled: false,
          stats: { totalBookings: 0, totalItems: 0, upcomingCount: 0, totalsByCurrency: {}, requestCount: 0 },
          items: [],
          vendors: [],
        };
      }
    }

    const availableDepartments = canSwitch ? await this.listAvailableDepartments() : [];
    const code = targetDepartment.code.toUpperCase();
    const supported = DepartmentDashboardService.SUPPORTED_CODES.has(code);

    const departmentSummary = {
      id: targetDepartment.id,
      name: targetDepartment.name,
      code: targetDepartment.code,
      color: targetDepartment.color,
    };

    if (!supported) {
      return {
        department: departmentSummary,
        canSwitchDepartment: canSwitch,
        availableDepartments,
        supported: false,
        requestsEnabled: false,
        stats: { totalBookings: 0, totalItems: 0, upcomingCount: 0, totalsByCurrency: {}, requestCount: 0 },
        items: [],
        vendors: [],
      };
    }

    // ── Request-driven departments (Reservation / Hotel) ─────────────────────
    // Only bookings Sales has sent THIS department a request for are shown, and each
    // row carries the request(s) behind it. A request that names one itinerary of a
    // multi-package booking only brings in that itinerary's days.
    const requestSections = DepartmentDashboardService.REQUEST_SECTIONS_BY_CODE[code];
    const requestsEnabled = !!requestSections;
    let requestsByBooking: Map<string, BookingTask[]> | undefined;
    let bookingIdFilter: string[] | undefined;
    if (requestsEnabled && requestSections) {
      requestsByBooking = await this.loadRequests(
        targetDepartment.id,
        requestSections,
        DepartmentDashboardService.normalizeRequestStatus(query.requestStatus),
        currentUser,
      );
      bookingIdFilter = Array.from(requestsByBooking.keys());
      if (bookingIdFilter.length === 0) {
        return {
          department: departmentSummary,
          canSwitchDepartment: canSwitch,
          availableDepartments,
          supported: true,
          requestsEnabled: true,
          stats: { totalBookings: 0, totalItems: 0, upcomingCount: 0, totalsByCurrency: {}, requestCount: 0 },
          items: [],
          vendors: [],
        };
      }
    }

    const bookings = await this.queryBookings(query, bookingIdFilter);
    const supplierRows = await this.loadSupplierRows(code, bookings.map((b) => b.id));
    const built = this.buildItems(code, bookings, supplierRows, requestsByBooking);
    let items = built.items;
    let bookingIdsWithItems = requestsEnabled ? new Set(items.map((it) => it.bookingId)) : built.bookingIdsWithItems;

    // Status filter — matches the row-level Status column.
    const wantedStatus = query.status?.trim().toLowerCase();
    if (wantedStatus) {
      items = items.filter((it) => it.status === wantedStatus);
      bookingIdsWithItems = new Set(items.map((it) => it.bookingId));
    }

    // ── Vendor contact enrichment ────────────────────────────────────────────
    // Selections only carry vendorId/vendorName (frozen at booking time) —
    // fetch the live Vendor rows in one bulk query so the dashboard can show
    // (and email) up-to-date contact details instead of a second lookup per row.
    const vendors = DepartmentDashboardService.VENDOR_BACKED_CODES.has(code)
      ? await this.enrichWithVendorContacts(items as (TransportDashboardItem | HotelDashboardItem | TicketingDashboardItem | ActivitySupplierDashboardItem)[])
      : [];

    const today = new Date().toISOString().slice(0, 10);
    const totalsByCurrency: Record<string, number> = {};
    let upcomingCount = 0;

    for (const item of items) {
      const currency = item.currency || 'NPR';
      const value = this.itemValue(code, item);
      totalsByCurrency[currency] = (totalsByCurrency[currency] ?? 0) + value;
      if (item.departureDate && item.departureDate >= today) upcomingCount++;
    }

    return {
      department: departmentSummary,
      canSwitchDepartment: canSwitch,
      availableDepartments,
      supported: true,
      requestsEnabled,
      stats: {
        totalBookings: bookingIdsWithItems.size,
        totalItems: items.length,
        upcomingCount,
        totalsByCurrency,
        requestCount: new Set(items.flatMap((it) => it.requests.map((r) => r.taskId))).size,
      },
      items,
      vendors,
    };
  }

  // ── Update status (inline "Status" dropdown on the dashboard table) ───────
  //
  // A booking can show up as one or more line items across several
  // department dashboards at once (e.g. the same booking has both
  // transport and hotel selections, so it appears on both teams' tables).
  // Changing status here updates the booking's status as a whole — the
  // same field every other view (Bookings list, itinerary, etc.) reads —
  // not some per-department sub-status, since BookingStatus doesn't have
  // one to begin with.
  //
  // Access mirrors getSummary(): a super_admin can update any booking; any
  // other user can only update a booking that actually shows up on their
  // own department's dashboard (i.e. it has at least one line item for
  // their department's code) — this stops, say, a Permit clerk from
  // reaching into a booking they can't even see on their own dashboard via
  // this endpoint.
  async updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    currentUser?: RequestUser,
  ): Promise<{ bookingId: string; status: BookingStatus }> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException(`Booking ${bookingId} not found`);

    if (!this.canSwitchDepartment(currentUser)) {
      const ownDepartment = await this.resolveOwnDepartment(currentUser);
      const code = ownDepartment?.code?.toUpperCase();
      if (!code || !DepartmentDashboardService.SUPPORTED_CODES.has(code)) {
        throw new ForbiddenException('You do not have a department dashboard to update this booking from');
      }
      const { bookingIdsWithItems } = this.buildItems(code, [booking]);
      if (!bookingIdsWithItems.has(booking.id)) {
        throw new ForbiddenException('This booking is not part of your department\'s dashboard');
      }
    }

    // A status that locks the booking is only allowed once every itinerary line is Confirmed / Issued.
    if (LOCKED_BOOKING_STATUSES.includes(status)) {
      await this.supplierStatusService.assertReadyToConfirm(bookingId);
    }

    const previousStatus = booking.status;
    booking.status = status;
    await this.bookingRepo.save(booking);
    if (previousStatus !== booking.status) {
      // Tell the creator + assignees of the booking's tasks (never the person who made the change).
      void this.bookingTaskService.notifyBookingStatusChange(
        { bookingId: booking.id, from: prettyStatus(previousStatus), to: prettyStatus(booking.status) ?? booking.status },
        currentUser,
      );
      // Moving a booking to Confirmed makes it a made booking — flag hotels already inside the 15-day window.
      void this.hotelFinalTasks.syncBooking(booking.id).catch(() => undefined);
    }
    return { bookingId: booking.id, status: booking.status };
  }

  /**
   * Status shown on one dashboard row: the status explicitly set on that
   * row if there is one, otherwise whatever the booking itself implies
   * (confirmed-or-later → "confirmed", cancelled → "cancelled"), otherwise
   * '' (not set yet). Used so rows of already-confirmed bookings keep
   * showing Confirmed until somebody changes that specific row.
   */
  private static effectiveLineStatus(
    booking: Booking,
    lineKey: string,
    itineraryStatus?: SupplierBookingStatusValue,
  ): string {
    // Confirmed / cancelled on the booking's Itinerary table wins — that's
    // the same status, so it must show here too.
    // A flight deliberately set to Issued is Confirmed on the itinerary row too (see updateLineStatus), so the
    // stored 'issued' is what tells the two apart: show Issued only then, otherwise Confirmed.
    if (itineraryStatus === SupplierBookingStatusValue.CONFIRMED) {
      return booking.lineStatuses?.[lineKey] === 'issued' ? 'issued' : 'confirmed';
    }
    if (itineraryStatus === SupplierBookingStatusValue.CANCELLED) return 'cancelled';
    const stored = booking.lineStatuses?.[lineKey];
    // 'pending' is written only by an amendment (the line has to be confirmed again) — it is not a status
    // anyone can pick, so it is not in DASHBOARD_LINE_STATUSES.
    if (stored && ((DASHBOARD_LINE_STATUSES as readonly string[]).includes(stored) || stored === 'pending')) return stored;
    switch (booking.status) {
      case BookingStatus.CONFIRMED:
      case BookingStatus.PARTIALLY_PAID:
      case BookingStatus.FULLY_PAID:
      case BookingStatus.IN_PROGRESS:
      case BookingStatus.COMPLETED:
        return 'confirmed';
      case BookingStatus.CANCELLED:
        return 'cancelled';
      default:
        return '';
    }
  }

  // ── Update ONE row's status (inline "Status" dropdown) ────────────────────
  //
  // Writes only to `bookings.line_statuses[lineKey]` — never to
  // `bookings.status` — so changing one row can't change the booking's other
  // rows (or the Bookings list, locking, payments, etc.).
  //
  // Access mirrors updateBookingStatus(): super_admin can update any row; any
  // other user can only update a row of their OWN department's table that
  // actually exists on the booking.
  async updateLineStatus(
    bookingId: string,
    lineKey: string,
    status: DashboardLineStatus,
    currentUser?: RequestUser,
  ): Promise<{ bookingId: string; lineKey: string; status: DashboardLineStatus }> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException(`Booking ${bookingId} not found`);

    const code = lineKey.split(':')[0]?.toUpperCase();
    if (!code || !DepartmentDashboardService.SUPPORTED_CODES.has(code)) {
      throw new BadRequestException('Invalid row reference');
    }

    // Admin-tier roles may set a row's status from the booking's Itinerary table too (same override that
    // table gives them), so only non-admin users are pinned to their own department's rows.
    if (!this.canSwitchDepartment(currentUser) && !hasAdminTierRole(currentUser?.roles)) {
      const ownDepartment = await this.resolveOwnDepartment(currentUser);
      const ownCode = ownDepartment?.code?.toUpperCase();
      if (!ownCode || ownCode !== code) {
        // A task assigned from this band of the booking's Itinerary table also lets the assignee set its rows' status.
        const section = SECTION_BY_DASHBOARD_CODE[code];
        const viaTask = !!section && (await this.sectionTaskAccess.holdsOpenTask(bookingId, currentUser, section));
        if (!viaTask) {
          throw new ForbiddenException('You can only update rows on your own department\'s dashboard');
        }
      }
    }

    const { items } = this.buildItems(code, [booking]);
    if (!items.some((it) => it.lineKey === lineKey)) {
      throw new NotFoundException('That row no longer exists on this booking');
    }

    // Hotel / Transport / Guide / Ticketing rows are the SAME rows shown in
    // the Itinerary table on the booking detail page, which keeps its own
    // Pending / Confirmed / Cancelled status per supplier. Keep both in sync:
    //   confirmed / cancelled  → set on that itinerary row (and no separate override needed)
    //   issued                 → a flight whose ticket is issued counts as Confirmed: the itinerary row is set to
    //                            Confirmed (so the booking's lock / amend rules treat it as confirmed) and the
    //                            'issued' override is kept, so the row still SHOWS Issued.
    //   not available / wait listed → itinerary row goes back to Pending (it has no
    //                                 such states) and the dashboard keeps the override.
    let clearOverride = false;
    // What the row showed before this change (itinerary status wins, then the stored override, then the booking's own status).
    let itineraryStatusBefore: SupplierBookingStatusValue | undefined;
    const supplierType = DepartmentDashboardService.SUPPLIER_TYPE_BY_CODE[code];
    if (supplierType) {
      const [, dayStr, idxStr] = lineKey.split(':');
      const dayNumber = Number(dayStr);
      const index = Number(idxStr);
      const rows = await this.supplierStatusService.autoSeedFromItinerary(booking);
      const row = rows.filter((r) => r.supplierType === supplierType && r.dayNumber === dayNumber)[index];
      if (row) {
        itineraryStatusBefore = row.status;
        // Approved vendor invoice → the vendor's lines are frozen here too (Admin can still change them).
        await this.supplierStatusService.assertRowUnlocked(bookingId, row.id, currentUser);
        const target =
          status === 'confirmed' || status === 'issued' ? SupplierBookingStatusValue.CONFIRMED
          : status === 'cancelled' ? SupplierBookingStatusValue.CANCELLED
          : SupplierBookingStatusValue.PENDING;
        if (row.status !== target) {
          await this.supplierStatusService.update(bookingId, row.id, { status: target }, currentUser?.id);
        }
        clearOverride = status === 'confirmed' || status === 'cancelled';
      }
    }

    // Atomic jsonb update — two people updating different rows of the same
    // booking at once can't overwrite each other's change.
    const qb = this.bookingRepo.createQueryBuilder().update(Booking).where('id = :bookingId', { bookingId });
    if (clearOverride) {
      await qb
        .set({ lineStatuses: () => `COALESCE("line_statuses", '{}'::jsonb) - CAST(:lineKey AS text)` })
        .setParameters({ lineKey })
        .execute();
    } else {
      await qb
        .set({
          lineStatuses: () =>
            `COALESCE("line_statuses", '{}'::jsonb) || jsonb_build_object(CAST(:lineKey AS text), CAST(:lineStatus AS text))`,
        })
        .setParameters({ lineKey, lineStatus: status })
        .execute();
    }

    // A booking an additional booking took back from Confirmed confirms itself once every line is Confirmed.
    await this.autoConfirm.run(bookingId, currentUser);

    // Report the change to the people on the Sales request(s) for this section (creator + assignees, minus the actor).
    const previousStatus = DepartmentDashboardService.effectiveLineStatus(booking, lineKey, itineraryStatusBefore);
    const section = SECTION_BY_DASHBOARD_CODE[code];
    if (section && previousStatus !== status) {
      const line = items.find((it) => it.lineKey === lineKey) as any;
      const name = line?.vendorName ?? line?.serviceName ?? line?.activityName ?? line?.permitName ?? 'a line';
      void this.bookingTaskService.notifyLineStatusChange(
        {
          bookingId,
          section,
          lineLabel: `${name}${line?.dayNumber ? ` (Day ${line.dayNumber})` : ''}`,
          from: prettyStatus(previousStatus) ?? 'Not set',
          to: prettyStatus(status) ?? status,
        },
        currentUser,
      );
    }

    return { bookingId, lineKey, status };
  }

  private async listAvailableDepartments() {
    const departments = await this.departmentRepo.find({
      where: { isActive: true },
      order: { isDefault: 'DESC', name: 'ASC' },
    });
    return departments.map((d) => ({ id: d.id, name: d.name, code: d.code, color: d.color }));
  }

  private itemValue(code: string, item: DashboardItem): number {
    switch (code) {
      case 'TRANSPORT': {
        const t = item as TransportDashboardItem;
        return t.exactNettPayable ?? t.totalPrice ?? 0;
      }
      case 'HOTEL': {
        const hotel = item as HotelDashboardItem;
        if (hotel.exactNettPayable != null) return hotel.exactNettPayable;
        const rooms = hotel.rooms ?? [];
        return rooms.reduce((sum, r) => sum + (r.nettPayable || 0), 0);
      }
      case 'PERMIT': {
        const permit = item as PermitDashboardItem;
        return (permit.exactTotalUsd ?? permit.totalUsd ?? 0) + (permit.exactTotalNpr ?? permit.totalNpr ?? 0);
      }
      case 'TICKETING': {
        const t = item as TicketingDashboardItem;
        return t.exactNettPayable ?? t.sellingPrice ?? 0;
      }
      case 'GUIDE': {
        const g = item as GuideDashboardItem;
        return g.exactNettPayable ?? g.totalPrice ?? 0;
      }
      case 'ACTIVITY_SUPPLIER': {
        const a = item as ActivitySupplierDashboardItem;
        return a.exactNettPayable ?? a.totalUsd ?? 0;
      }
      default: return 0;
    }
  }

  // ── Costing-sheet lookup (the "exact" itinerary costing) ───────────────────
  //
  // `booking.costing` is the pricing-breakdown/quote sheet the office
  // actually reviewed before creating the booking (see
  // BookingsService#createFromItinerary) — it's computed by the full
  // frontend pricing engine (agent nett pricing, package pricing, GIT/FIT
  // scaling, manual per-cell overrides) and is the authoritative "itinerary
  // costing" figure. It is NOT the same as the raw totalPrice/sellingPrice/
  // totalUsd/totalNpr/nettPayable fields frozen onto `itinerarySnapshot`,
  // which only reflect whatever was auto-computed on the selection itself
  // and can lag behind (or sit at a placeholder 0) if a vendor/service had
  // no rate configured, or a price was only fixed up on the quote sheet.
  //
  // booking.costing.lines is a FLAT, per-vendor/service list consolidated
  // by PricingSheet#buildPricing (see itinerary/components/PricingSheet.tsx)
  // — if the same vendor/service is selected more than once in a booking,
  // those occurrences are merged into a single line with a summed total and
  // `dayNumber` is not preserved. That means a line can only be attributed
  // back to a single department-dashboard row when its label is *unique*
  // within the booking for that department; when it isn't, we deliberately
  // don't guess how to split the merged total and fall back to the
  // itinerarySnapshot value instead.
  private static readonly COSTING_CATEGORY_BY_CODE: Record<string, BookingCostingLine['category']> = {
    TRANSPORT: 'transport',
    HOTEL: 'hotel',
    TICKETING: 'airline',
    GUIDE: 'guide',
    PERMIT: 'permit',
    ACTIVITY_SUPPLIER: 'activity',
  };

  // Label formulas below intentionally mirror PricingSheet#buildPricing
  // EXACTLY (not booking-costing.util.ts's calculateItineraryCosting, whose
  // labels differ) — booking.costing is populated from PricingSheet's
  // output whenever the office has reviewed a costing breakdown, which is
  // the common case this fix targets.
  private transportCostingLabel(t: any): string {
    return t.vendorName;
  }

  private hotelCostingLabel(h: any): string {
    if (h?._usePackagePricing && Array.isArray(h?._assignedPackages) && h._assignedPackages.length > 0) {
      const pkgNames = (h._assignedPackages as Array<{ packageName: string }>).map((p) => p.packageName).join(', ');
      return `${h.vendorName} – ${pkgNames}`;
    }
    return h.vendorName;
  }

  private airlineCostingLabel(a: any): string {
    return `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ''}`;
  }

  private guideCostingLabel(g: any): string {
    return `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ''}`;
  }

  private permitCostingLabel(p: any): string {
    return p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName;
  }

  private activitySupplierCostingLabel(sup: any): string {
    return sup.activityName ? `${sup.vendorName} – ${sup.activityName}` : sup.vendorName;
  }

  /** How many times each department-relevant label occurs across this booking's days — used to detect merged/ambiguous costing lines. */
  private countCostingLabels(days: ItineraryDay[], code: string): Map<string, number> {
    const counts = new Map<string, number>();
    const bump = (label: string) => counts.set(label, (counts.get(label) ?? 0) + 1);

    for (const day of days) {
      switch (code) {
        case 'TRANSPORT':
          for (const t of (day as any).transportSelections ?? []) bump(this.transportCostingLabel(t));
          break;
        case 'HOTEL':
          for (const h of (day as any).hotelSelections ?? []) bump(this.hotelCostingLabel(h));
          break;
        case 'TICKETING':
          for (const a of (day as any).airlineSelections ?? []) bump(this.airlineCostingLabel(a));
          break;
        case 'GUIDE':
          for (const g of (day as any).guideSelections ?? []) bump(this.guideCostingLabel(g));
          break;
        case 'PERMIT':
          for (const p of (day as any).permitSelections ?? []) bump(this.permitCostingLabel(p));
          break;
        case 'ACTIVITY_SUPPLIER':
          for (const sup of (day as any).activitySupplierSelections ?? []) bump(this.activitySupplierCostingLabel(sup));
          break;
      }
    }
    return counts;
  }

  /** Index of costing-sheet lines for one category, keyed by label. */
  private buildCostingIndex(costing: BookingCostingSummary | null | undefined, category: BookingCostingLine['category']): Map<string, number> {
    const map = new Map<string, number>();
    for (const line of costing?.lines ?? []) {
      if (line.category !== category) continue;
      map.set(line.label, Number(line.total) || 0);
    }
    return map;
  }

  /** Currency of the matched costing line for `label` in `category`, if any — used by PERMIT to decide which of its two currency columns to override. */
  private findCostingLineCurrency(costing: BookingCostingSummary | null | undefined, category: BookingCostingLine['category'], label: string): string | null {
    const line = (costing?.lines ?? []).find((l) => l.category === category && l.label === label);
    return line ? (line.currency ?? null) : null;
  }

  /** Returns the costing-sheet figure for `label`, or null when unavailable/ambiguous (see class of comments above). */
  private resolveExactAmount(label: string, labelCounts: Map<string, number>, costingIndex: Map<string, number>): number | null {
    if ((labelCounts.get(label) ?? 0) !== 1) return null;
    return costingIndex.has(label) ? (costingIndex.get(label) as number) : null;
  }

  private async queryBookings(query: DepartmentDashboardQuery, bookingIds?: string[]): Promise<Booking[]> {
    let qb = this.bookingRepo.createQueryBuilder('b');

    // Request-driven departments: only the bookings Sales has sent a request for.
    if (bookingIds) {
      if (bookingIds.length === 0) return [];
      qb = qb.andWhere('b.id IN (:...bookingIds)', { bookingIds });
    }

    // NOTE: `query.status` is deliberately NOT applied here. The dashboard's
    // Status column is per-row, so that filter is applied to the built rows
    // in getSummary() instead of to the booking as a whole.
    if (query.search) {
      qb = qb.andWhere(
        '(b.booking_number ILIKE :q OR b.customer_name ILIKE :q OR b.itinerary_title ILIKE :q)',
        { q: `%${query.search}%` },
      );
    }
    if (query.fromDate) {
      qb = qb.andWhere('b.departure_date >= :fromDate', { fromDate: query.fromDate });
    }
    if (query.toDate) {
      qb = qb.andWhere('b.departure_date <= :toDate', { toDate: query.toDate });
    }

    return qb.orderBy('b.departure_date', 'ASC').getMany();
  }

  /** Itinerary-table status rows for these bookings, grouped by booking, in the same order the itinerary table pairs them with selections. */
  private async loadSupplierRows(code: string, bookingIds: string[]): Promise<Map<string, BookingSupplierStatus[]>> {
    const byBooking = new Map<string, BookingSupplierStatus[]>();
    const supplierType = DepartmentDashboardService.SUPPLIER_TYPE_BY_CODE[code];
    if (!supplierType || !bookingIds.length) return byBooking;
    const rows = await this.supplierRepo.find({
      where: { bookingId: In(bookingIds), supplierType },
      order: { dayNumber: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
    for (const r of rows) {
      if (!byBooking.has(r.bookingId)) byBooking.set(r.bookingId, []);
      byBooking.get(r.bookingId)!.push(r);
    }
    return byBooking;
  }

  private buildItems(
    code: string,
    bookings: Booking[],
    supplierRowsByBooking?: Map<string, BookingSupplierStatus[]>,
    /** Request-driven departments only: Sales' requests per booking. When given, a day's rows are kept only if a request covers that day. */
    requestsByBooking?: Map<string, BookingTask[]>,
  ): { items: DashboardItem[]; bookingIdsWithItems: Set<string> } {
    const items: DashboardItem[] = [];
    const bookingIdsWithItems = new Set<string>();

    for (const booking of bookings) {
      // Bookings freeze the itinerary's `days` into `itinerarySnapshot` at
      // creation time (see BookingsService#createFromItinerary) — that
      // frozen copy, not the live itinerary, is the correct source here so
      // a department's dashboard always matches what was actually quoted
      // and confirmed for that booking, even if the master itinerary has
      // since been edited. `days` used to also silently accept a
      // non-array/undefined snapshot without normalizing it, which meant a
      // booking created before a given selection type existed could throw
      // instead of just contributing zero rows for it.
      const rawDays = booking.itinerarySnapshot;
      const days: ItineraryDay[] = Array.isArray(rawDays) ? rawDays : [];

      // Costing-sheet lookup for this booking/department — see the
      // "Costing-sheet lookup" section above for why this is scoped per
      // booking and keyed by label rather than day/index.
      // Itinerary-table status rows for this booking, by day — the Nth row of
      // a day pairs with the Nth selection of that day (same as the itinerary table).
      const supplierByDay = new Map<string, BookingSupplierStatus[]>();
      for (const r of supplierRowsByBooking?.get(booking.id) ?? []) {
        const k = String(r.dayNumber ?? '');
        if (!supplierByDay.has(k)) supplierByDay.set(k, []);
        supplierByDay.get(k)!.push(r);
      }

      // Multi-package bookings: each snapshot day is tagged with the package it came from
      // (`packageItineraryId`); a handover day shared with the next package carries that
      // package in `_overlapPackageItineraryId`.
      const dayPackageId = (d: any): string | null => d?.packageItineraryId ?? d?._packageItineraryId ?? null;
      const distinctPackageIds = new Set(days.map(dayPackageId).filter((id): id is string => !!id));
      const isMultiPackage = distinctPackageIds.size > 1;
      const bookingRequests = requestsByBooking?.get(booking.id) ?? [];

      const costingLabelCounts = this.countCostingLabels(days, code);
      const costingCategory = DepartmentDashboardService.COSTING_CATEGORY_BY_CODE[code];
      const costingIndex = this.buildCostingIndex(booking.costing, costingCategory);

      const context: Omit<BookingContext, 'dayNumber'> = {
        bookingId: booking.id,
        bookingNumber: booking.bookingNumber,
        itineraryTitle: booking.itineraryTitle,
        destination: booking.destination,
        customerName: booking.customerName,
        departureDate: booking.departureDate ? this.toDateString(booking.departureDate) : null,
        returnDate: booking.returnDate ? this.toDateString(booking.returnDate) : null,
        // Row-level status + key are filled in per row at the end of each
        // day below (they depend on the row's position within the day).
        status: '',
        bookingStatus: booking.status,
        lineKey: '',
        itineraryId: null,
        request: null,
        requests: [],
      };

      for (const day of days) {
        // `dayNumber` should always be set on a saved day, but fall back to
        // the day's position in the array so a malformed/legacy record
        // still renders instead of showing "Day undefined".
        const dayNumber = day?.dayNumber ?? days.indexOf(day) + 1;
        const dayStart = items.length;

        if (code === 'TRANSPORT') {
          for (const sel of day.transportSelections ?? []) {
            const label = this.transportCostingLabel(sel);
            items.push({
              ...context,
              dayNumber,
              vendorId: sel.vendorId ?? null,
              vendorName: sel.vendorName,
              vendorEmail: null,
              vendorSalesEmail: null,
              vendorPhone: null,
              vendorContactPerson: null,
              serviceName: sel.serviceName ?? null,
              vehicleTypeName: sel.vehicleTypeName ?? null,
              capacity: sel.capacity ?? null,
              isReserved: !!sel.isReserved,
              totalPrice: sel.totalPrice ?? 0,
              perPersonPrice: sel.perPersonPrice ?? null,
              currency: sel.currency ?? 'NPR',
              notes: sel.notes ?? null,
              exactNettPayable: this.resolveExactAmount(label, costingLabelCounts, costingIndex),
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        if (code === 'HOTEL') {
          for (const sel of day.hotelSelections ?? []) {
            // Meal plan / package: prefer the current `packageLines`
            // mechanism, but fall back to the legacy per-meal `mealLines`
            // capture so a stay priced before packages existed still shows
            // its meal plan instead of "Not set". Both are surfaced —
            // `mealPackages` for the compact table cell, `packages` with
            // duration for anywhere that wants the full detail.
            const packageLines = sel.packageLines ?? [];
            const packages: HotelPackageLineItem[] = packageLines.length
              ? packageLines
                  .filter((p) => !!p?.name)
                  .map((p) => ({ name: p.name, duration: p.duration ?? null }))
              : (sel.mealLines ?? [])
                  .filter((m) => !!m?.name)
                  .map((m) => ({ name: m.name, duration: null }));
            const addOns = (sel.productLines ?? [])
              .map((p) => p?.name)
              .filter(Boolean) as string[];

            const hotelLabel = this.hotelCostingLabel(sel);

            items.push({
              ...context,
              dayNumber,
              vendorId: sel.vendorId ?? null,
              vendorName: sel.vendorName,
              vendorEmail: null,
              vendorSalesEmail: null,
              vendorPhone: null,
              vendorContactPerson: null,
              checkIn: sel.checkIn ?? null,
              checkOut: sel.checkOut ?? null,
              // `r.nettPayable`/`fitPrice`/`gitPrice` are written onto the
              // room directly at itinerary-save time (see
              // ResolvePricing#materializeDaysPricing on the frontend) so
              // they're already the exact tier/agent-adjusted figure the
              // itinerary costing engine computed — no need to re-derive or
              // positionally match against booking.costing.lines here
              // (that list is consolidated per-vendor, not per-room, so
              // matching it 1:1 to `rooms` only happened to line up for
              // single-room selections — the root cause of prices showing
              // for some hotels and not others).
              rooms: (sel.rooms ?? []).map((r) => ({
                roomTypeName: r.roomTypeName,
                capacity: r.capacity,
                nettPayable: r.nettPayable ?? 0,
                fitPrice: r.fitPrice ?? 0,
                gitPrice: r.gitPrice ?? 0,
              })),
              mealPackages: packages.map((p) => p.name),
              packages,
              addOns,
              currency: sel.currency ?? 'NPR',
              notes: sel.notes ?? null,
              exactNettPayable: this.resolveExactAmount(hotelLabel, costingLabelCounts, costingIndex),
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        if (code === 'PERMIT') {
          for (const sel of day.permitSelections ?? []) {
            const label = this.permitCostingLabel(sel);
            const exact = this.resolveExactAmount(label, costingLabelCounts, costingIndex);
            // The matched costing line carries its own currency (see
            // calculateItineraryCosting / PricingSheet — permits are
            // usually costed in USD); apply it to whichever of the two
            // columns that currency corresponds to and leave the other
            // as-is rather than guessing a conversion.
            const matchedLine = exact != null ? costingIndex.get(label) : null;
            const matchedCurrency = this.findCostingLineCurrency(booking.costing, 'permit', label);
            items.push({
              ...context,
              dayNumber,
              serviceName: sel.serviceName,
              permitName: sel.permitName ?? null,
              totalNpr: sel.totalNpr ?? 0,
              totalUsd: sel.totalUsd ?? 0,
              currency: sel.currency ?? 'NPR',
              notes: sel.notes ?? null,
              exactTotalUsd: matchedLine != null && matchedCurrency !== 'NPR' ? matchedLine : null,
              exactTotalNpr: matchedLine != null && matchedCurrency === 'NPR' ? matchedLine : null,
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        if (code === 'TICKETING') {
          for (const sel of day.airlineSelections ?? []) {
            const label = this.airlineCostingLabel(sel);
            items.push({
              ...context,
              dayNumber,
              vendorId: sel.vendorId ?? null,
              vendorName: sel.vendorName,
              vendorEmail: null,
              vendorSalesEmail: null,
              vendorPhone: null,
              vendorContactPerson: null,
              sectorName: sel.sectorName ?? null,
              flightNumber: sel.flightNumber ?? null,
              sellingPrice: sel.sellingPrice ?? 0,
              currency: sel.currency ?? 'NPR',
              notes: sel.notes ?? null,
              exactNettPayable: this.resolveExactAmount(label, costingLabelCounts, costingIndex),
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        if (code === 'GUIDE') {
          for (const sel of day.guideSelections ?? []) {
            const label = this.guideCostingLabel(sel);
            items.push({
              ...context,
              dayNumber,
              serviceName: sel.serviceName,
              roleName: sel.roleName ?? null,
              totalPrice: sel.totalPrice ?? 0,
              perPersonPrice: sel.perPersonPrice ?? null,
              currency: sel.currency ?? 'USD',
              notes: sel.notes ?? null,
              exactNettPayable: this.resolveExactAmount(label, costingLabelCounts, costingIndex),
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        if (code === 'ACTIVITY_SUPPLIER') {
          for (const sel of day.activitySupplierSelections ?? []) {
            const label = this.activitySupplierCostingLabel(sel);
            items.push({
              ...context,
              dayNumber,
              vendorId: sel.vendorId ?? null,
              vendorName: sel.vendorName,
              vendorEmail: null,
              vendorSalesEmail: null,
              vendorPhone: null,
              vendorContactPerson: null,
              activityName: sel.activityName ?? null,
              totalUsd: sel.totalUsd ?? 0,
              currency: sel.currency ?? 'USD',
              notes: sel.notes ?? null,
              exactNettPayable: this.resolveExactAmount(label, costingLabelCounts, costingIndex),
            });
            bookingIdsWithItems.add(booking.id);
          }
        }

        // Every selection above pushed exactly one row, in order, and only
        // the current department's block runs — so a row's position among
        // the rows added for this day is its stable index within the day.
        for (let i = dayStart; i < items.length; i++) {
          const lineKey = `${code}:${dayNumber}:${i - dayStart}`;
          items[i].lineKey = lineKey;
          const supplier = supplierByDay.get(String(dayNumber))?.[i - dayStart];
          items[i].status = DepartmentDashboardService.effectiveLineStatus(booking, lineKey, supplier?.status);
          if (isMultiPackage) {
            items[i].itineraryId = dayPackageId(day);
            items[i].itineraryTitle = (day as any)?.packageTitle ?? null;
          }
        }

        // Request-driven departments: keep this day's rows only when a Sales request covers it.
        // (Done AFTER lineKey/status are assigned — a row's index within its day must not
        // depend on which rows are hidden.)
        if (requestsByBooking) {
          const covering = bookingRequests.filter((t) => {
            if (!t.itineraryId || !isMultiPackage) return true; // whole-booking request
            return t.itineraryId === dayPackageId(day) || t.itineraryId === (day as any)?._overlapPackageItineraryId;
          });
          if (covering.length === 0) {
            items.length = dayStart;
            continue;
          }
          const requests = DepartmentDashboardService.sortRequests(covering.map((t) => this.toDashboardRequest(t)));
          for (let i = dayStart; i < items.length; i++) {
            items[i].requests = requests;
            items[i].request = requests[0] ?? null;
          }
        }
      }
    }

    return { items, bookingIdsWithItems };
  }

  // ── Sales requests (Reservation / Hotel dashboard) ───────────────────────────

  private static normalizeRequestStatus(v?: string): 'open' | 'resolved' | 'all' {
    const x = (v ?? '').trim().toLowerCase();
    return x === 'resolved' || x === 'all' ? x : 'open';
  }

  /**
   * The requests Sales sent to this department, grouped by booking (only the ones this user may see — see below). A request is an
   * "Assign Task" / "Send request" task (`section` set) routed to the department; cancelled
   * ones never show. By default only open ones (to do, on going, and the vendor's answer) do.
   */
  private async loadRequests(
    departmentId: string,
    sections: string[],
    wanted: 'open' | 'resolved' | 'all',
    currentUser?: RequestUser | null,
  ): Promise<Map<string, BookingTask[]>> {
    const qb = this.taskRepo
      .createQueryBuilder('t')
      .where('t.section IN (:...sections)', { sections })
      .andWhere('t.departmentIds @> CAST(:dept AS jsonb)', { dept: JSON.stringify([departmentId]) })
      .andWhere('t.status != :cancelled', { cancelled: BookingTaskStatus.CANCELLED });
    if (wanted === 'open') {
      qb.andWhere('t.status IN (:...open)', { open: OPEN_TASK_STATUSES });
    } else if (wanted === 'resolved') {
      qb.andWhere('t.status = :done', { done: BookingTaskStatus.DONE });
    }
    let tasks = await qb.orderBy('t.createdAt', 'DESC').getMany();

    // A request sent to NAMED people is private to them (and to whoever sent it): the rest of the department
    // must not see it on its dashboard. A request sent to the whole department (nobody named) shows for everyone.
    // Admin-tier users and system calls (no user) keep the full view.
    if (currentUser?.id && !hasAdminTierRole(currentUser.roles)) {
      const me = currentUser.id;
      tasks = tasks.filter((t) => {
        const named = [...(t.assignees ?? []).map((a) => a.id), ...(t.assigneeId ? [t.assigneeId] : [])];
        return named.length === 0 || named.includes(me) || t.authorId === me;
      });
    }

    const byBooking = new Map<string, BookingTask[]>();
    for (const t of tasks) {
      if (!byBooking.has(t.bookingId)) byBooking.set(t.bookingId, []);
      byBooking.get(t.bookingId)!.push(t);
    }
    return byBooking;
  }

  private toDashboardRequest(t: BookingTask): DashboardRequest {
    return {
      taskId: t.id,
      note: t.description ?? null,
      sentById: t.authorId ?? null,
      sentByName: t.authorName ?? null,
      sentAt: new Date(t.createdAt).toISOString(),
      dueDate: t.dueDate ? this.toDateString(t.dueDate) : null,
      priority: t.priority,
      taskStatus: t.status,
      itineraryId: t.itineraryId ?? null,
      itineraryTitle: t.itineraryTitle ?? null,
    };
  }

  /** Open before resolved, then earliest due date (none last), then highest priority, then newest. */
  private static sortRequests(list: DashboardRequest[]): DashboardRequest[] {
    const isOpen = (r: DashboardRequest) => isOpenTaskStatus(r.taskStatus);
    const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    return [...list].sort(
      (a, b) =>
        Number(isOpen(b)) - Number(isOpen(a)) ||
        (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
        (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) ||
        b.sentAt.localeCompare(a.sentAt),
    );
  }

  /**
   * Mutates the vendor-backed items in place with live contact details, and
   * returns a deduplicated vendor list for the "Email Vendors" picker.
   * One bulk `IN (...)` query regardless of how many line items reference
   * the same vendor across multiple bookings/days.
   */
  private async enrichWithVendorContacts(
    items: (TransportDashboardItem | HotelDashboardItem | TicketingDashboardItem | ActivitySupplierDashboardItem)[],
  ): Promise<DashboardVendorSummary[]> {
    const vendorIds = Array.from(new Set(items.map((i) => i.vendorId).filter((id): id is string => !!id)));
    if (!vendorIds.length) return [];

    const vendorRows = await this.vendorRepo.find({ where: { id: In(vendorIds) } });
    const byId = new Map(vendorRows.map((v) => [v.id, v]));

    const summaryById = new Map<string, DashboardVendorSummary>();

    for (const item of items) {
      if (!item.vendorId) continue;
      const vendor = byId.get(item.vendorId);
      item.vendorEmail = vendor?.email ?? null;
      item.vendorSalesEmail = vendor?.salesEmail ?? null;
      item.vendorPhone = vendor?.phone ?? null;
      item.vendorContactPerson = vendor?.contactPerson ?? null;

      const existing = summaryById.get(item.vendorId);
      if (existing) {
        existing.itemCount += 1;
        continue;
      }
      summaryById.set(item.vendorId, {
        id: item.vendorId,
        name: vendor?.name ?? item.vendorName,
        email: vendor?.email ?? null,
        salesEmail: vendor?.salesEmail ?? null,
        phone: vendor?.phone ?? null,
        contactPerson: vendor?.contactPerson ?? null,
        itemCount: 1,
      });
    }

    return Array.from(summaryById.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  private toDateString(d: unknown): string {
    if (d instanceof Date) return d.toISOString().slice(0, 10);
    return String(d).slice(0, 10);
  }

  // ── "Email Vendors" — department dashboard action ──────────────────────────
  // Lets whoever's viewing a vendor-backed department dashboard (e.g. Hotel /
  // Reservation staff looking at accommodation bookings) email one or more of
  // the vendors behind the rows they're looking at — availability checks,
  // rate confirmations, meal-plan confirmations, etc. — without leaving the
  // dashboard or hunting down the vendor's contact details separately.
  async sendVendorEmail(
    dto: SendVendorEmailDto,
    sentBy?: { id: string | null; name: string | null; email?: string | null },
  ): Promise<{ sentTo: string[]; skipped: { vendorId: string; reason: string }[] }> {
    const vendorIds = Array.from(new Set(dto.vendorIds ?? []));
    if (!vendorIds.length) {
      throw new BadRequestException('Select at least one vendor to email.');
    }

    const vendors = await this.vendorRepo.find({ where: { id: In(vendorIds) } });
    const byId = new Map(vendors.map((v) => [v.id, v]));

    const skipped: { vendorId: string; reason: string }[] = [];
    const recipients: { vendor: Vendor; email: string }[] = [];
    for (const id of vendorIds) {
      const vendor = byId.get(id);
      if (!vendor) {
        skipped.push({ vendorId: id, reason: 'Vendor not found' });
        continue;
      }
      const email = vendor.salesEmail || vendor.email;
      if (!email) {
        skipped.push({ vendorId: id, reason: `${vendor.name} has no email on file` });
        continue;
      }
      recipients.push({ vendor, email });
    }

    if (!recipients.length) {
      throw new BadRequestException('None of the selected vendors have an email address on file.');
    }

    const ccEmails = (dto.cc ?? []).map((e) => e.trim()).filter(Boolean);
    const subject = dto.subject.trim();

    // Template is purely informational at this point — the office may have
    // edited the subject/body further in the compose dialog after picking
    // it — but its `design` (visual shell) still applies, and its id/name
    // get logged so the Sent Emails page shows which template a given send
    // started from, same as the itinerary Send Email modal.
    const template = dto.templateId ? await this.emailTemplateService.findOne(dto.templateId).catch(() => null) : null;
    const design = template?.design ?? DEFAULT_EMAIL_DESIGN_KEY;

    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(sentBy?.id, dto.includeSignature);

    const designedHtml = renderDesignedEmailHtml({
      design,
      subjectLine: subject,
      bodyHtml: signature ? signature.appendTo(dto.bodyHtml) : dto.bodyHtml,
    });

    // Send as the office user who's on the dashboard, same convention as
    // ItineraryService#sendPlanEmail — falls back to the shared SMTP_*
    // mailbox when the caller has no Gmail sender connected/no user context.
    const senderCredential = sentBy?.id ? await this.gmailCredentialService.getCredentialForSend(sentBy.id) : null;

    const toEmails = recipients.map((r) => r.email);
    const logBase = {
      sourceType: 'department_vendor',
      department: 'vendor',
      sourceTitle: recipients.map((r) => r.vendor.name).join(', '),
      templateId: template?.id ?? null,
      templateName: template?.name ?? null,
      design,
      to: toEmails,
      cc: ccEmails,
      subject,
      bodyHtml: signature ? signature.forLog(designedHtml) : designedHtml,
      sentByUserId: sentBy?.id ?? null,
      sentByName: sentBy?.name ?? null,
      recipientType: 'other' as const,
    };

    try {
      await this.mailService.send({
        to: toEmails,
        cc: ccEmails.length ? ccEmails : undefined,
        subject,
        html: designedHtml,
        attachments: signature ? [signature.attachment] : undefined,
        senderOverride: senderCredential
          ? { ...senderCredential, displayName: sentBy?.name ?? undefined }
          : undefined,
        ...sharedSenderIdentity(sentBy, !!senderCredential),
      });

      await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT });

      return { sentTo: toEmails, skipped };
    } catch (err: any) {
      await this.emailLogService.record({
        ...logBase,
        status: EmailLogStatus.FAILED,
        errorMessage: err?.message ?? 'Failed to send email',
      });
      throw err;
    }
  }
}
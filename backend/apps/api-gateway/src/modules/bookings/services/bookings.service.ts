import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { hasAdminTierRole, hasBookingEditorRole, hasSuperAdminRole, normalizeRoleName, User } from '@app/auth';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import { Booking, BookingPaxDetail, BookingStatus } from '../entities/booking.entity';
import { BookingPdfImage } from '../entities/booking-pdf-image.entity';
import { BookingSupplierStatus, SupplierBookingStatusValue, SupplierType } from '../entities/booking-supplier-status.entity';
import {
  alignRowsToItems,
  findUpdatedLines,
  pendingOverridesForAllLines,
  pendingOverridesForLines,
  seedFieldsFor,
  UpdatedLine,
} from '../utils/booking-amend-lines.util';
import { CreateBookingFromItineraryDto, BookingCostingLineDto, BookingPaxDetailDto } from '../dto/create-booking.dto';
import { UpdateBookingDto } from '../dto/update-booking.dto';
import { UpdateBookingPdfDto } from '../dto/update-booking-pdf.dto';
import { AiDayFillDto } from '../../itinerary/dto/ai-day-fill.dto';
import { UpdateBookingCountsDto } from '../dto/update-booking-counts.dto';
import { SendBookingEmailDto } from '../dto/send-booking-email.dto';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { ItineraryService, RequestUser } from '../../itinerary/services/itinerary.service';
import { calculateItineraryCosting } from '../utils/booking-costing.util';
import { combineBookingItineraryDays, applyDeletedDayNumbers } from '../utils/booking-itinerary-combine.util';
import { canonicalizeLegacyNights } from '../utils/booking-legacy-nights.util';
import { remapPackageOffsets } from '../utils/booking-additional.util';
import { paxNameFields } from '../utils/pax-name.util';
import { sectionForDepartment } from '../utils/task-section.util';
import { BookingEditLog } from '../entities/booking-edit-log.entity';
import { BookingEditSnapshot, EditLogEntry, buildEditLogSections, editLogHeadline, editSnapshotOf } from '../utils/booking-edit-log.util';
import { BookingPdfService } from './booking-pdf.service';
import { BookingItineraryPdfService, BookingPdfOverrides, BookingBodyDetailLevel } from './booking-itinerary-pdf.service';
import type { BodyDetailLevel } from '../../itinerary/services/itinerary-pdf.service';
import type { AiRephraseMode, AiTone } from '../../itinerary/services/itinerary-ai.service';
import { BookingOperationAccessService } from './booking-operation-access.service';
import { BookingAgentTeamAccessService } from './booking-agent-team-access.service';
import { MailService } from '../../mail/services/mail.service';
import { EmailLogService } from '../../mail/services/email-log.service';
import { EmailLogStatus } from '../../mail/entities/email-log.entity';
import { UserGmailCredentialService } from '../../mail/services/user-gmail-credential.service';
import { UserEmailSignatureService } from '../../mail/services/user-email-signature.service';
import { sharedSenderIdentity } from '../../mail/utils/shared-sender.util';
import { withSavedPdfVersion } from '../../shared/pdf-saved-versions';
import { QuotationsService } from '../../crm/services/quotations.service';
import { CommunicationsService } from '../../crm/services/communications.service';
import { AutoPostingService } from '../../finance/services/auto-posting.service';
import type { FinanceActor } from '../../finance/finance.types';

/**
 * Once a booking is confirmed it is LOCKED — read-only for everyone, admins
 * included — for that status and every stage after it. Replaces the old manual
 * freeze / unfreeze. MUST mirror LOCKED_BOOKING_STATUSES in
 * frontend/src/lib/booking-lock.ts.
 */
export const LOCKED_BOOKING_STATUSES: readonly BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.PARTIALLY_PAID,
  BookingStatus.FULLY_PAID,
  BookingStatus.IN_PROGRESS,
  BookingStatus.COMPLETED,
];

/** The rooms sent with a new booking, as stored in Booking.roomAssignments (a block booking has none). */
function roomAssignmentsOf(dto: CreateBookingFromItineraryDto) {
  if (dto.bookingType === 'block') return [];
  return (dto.roomAssignments ?? []).map((r, i) => ({
    id: r.id ?? `room-${i + 1}`,
    roomTypeId: r.roomTypeId ?? null,
    roomTypeName: r.roomTypeName ?? null,
    paxIds: Array.isArray(r.paxIds) ? r.paxIds : [],
  }));
}

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(BookingPdfImage)
    private readonly imageRepository: Repository<BookingPdfImage>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly itineraryService: ItineraryService,
    private readonly pdfService: BookingPdfService,
    private readonly mailService: MailService,
    private readonly gmailCredentialService: UserGmailCredentialService,
    private readonly signatureService: UserEmailSignatureService,
    private readonly quotationsService: QuotationsService,
    private readonly communicationsService: CommunicationsService,
    private readonly autoPosting: AutoPostingService,
    private readonly operationAccess: BookingOperationAccessService,
    private readonly agentTeamAccess: BookingAgentTeamAccessService,
    // The booking PDF page's engine — renders through the same ItineraryPdfService as the itinerary PDF page.
    private readonly itineraryPdf: BookingItineraryPdfService,
    private readonly emailLogService: EmailLogService,
  ) {}

  // ── Ownership helpers ─────────────────────────────────────────────────────────
  // Bookings is a shared list: anyone who holds the `bookings.view` permission
  // (Super Admin, Sales Agent, Sales Manager, Travel Consultant, etc. — see
  // permissions.yml) sees every booking, not just the ones they created.
  // Ownership is therefore no longer restrictive here; `currentUser` is kept
  // on the signature for auditing/future use.

  private canBypassOwnership(_currentUser?: RequestUser | null): boolean {
    return true;
  }

  private assertOwner(booking: Booking, currentUser?: RequestUser | null): void {
    if (this.canBypassOwnership(currentUser)) return;
    if (booking.createdBy !== currentUser!.id) {
      throw new ForbiddenException('You do not have access to this booking');
    }
  }

  /**
   * Who may EDIT a booking (Booking Edit page → PATCH /bookings/:id), confirm it, or amend it:
   *   • the user who created the booking,
   *   • any other sales member of the booking's agent — when user A creates a booking for agent "Atravel", every
   *     sales member of Atravel works on it exactly like A (see BookingAgentTeamAccessService),
   *   • Super Admin / Admin / Administrator,
   *   • Sales Admin, and
   *   • an Operation Team member who holds an OPEN "Operation Team" task for THIS booking (Sales handed
   *     them the booking to complete — see BookingOperationAccessService).
   * Everyone else (who can still VIEW the booking) gets a 403. Role names
   * are matched on a normalised name, see hasBookingEditorRole in
   * libs/auth/src/utils/role-access.ts. Calls with no user context
   * (internal/system use) are always allowed.
   */
  private async assertCanEdit(booking: Booking, currentUser?: RequestUser | null): Promise<void> {
    if (!currentUser) return;
    if (hasBookingEditorRole(currentUser.roles)) return;
    if (booking.createdBy && booking.createdBy === currentUser.id) return;
    if (await this.agentTeamAccess.isTeamMember(booking, currentUser)) return;
    if (await this.operationAccess.canWork(booking.id, currentUser)) return;
    throw new ForbiddenException(
      'Only the user who created this booking, a sales member of its agent, a super admin, admin or sales admin — or an Operation Team member who has been given this booking — can edit it',
    );
  }

  /**
   * Operation Team members may only work the bookings they were handed. The PDF / image / e-mail routes are
   * gated by the bookings.edit permission only (no per-booking owner rule), so an Operation member who holds
   * that permission is held to their open Operation task here. Admins, Sales Admin, the booking's creator and
   * every non-Operation user are NOT affected — their behaviour is exactly what it was before.
   */
  private async assertOperationScope(booking: Booking, currentUser?: RequestUser | null): Promise<void> {
    if (!currentUser?.id) return;
    if (hasBookingEditorRole(currentUser.roles)) return;
    if (booking.createdBy && booking.createdBy === currentUser.id) return;
    if (await this.agentTeamAccess.isTeamMember(booking, currentUser)) return;
    const { member, canWork } = await this.operationAccess.standing(booking.id, currentUser);
    if (member && !canWork) {
      throw new ForbiddenException(
        'You can only work on a booking while an Operation Team task for it is open and assigned to you',
      );
    }
  }

  // ── Confirmed bookings are locked ─────────────────────────────────────────

  /**
   * Throws if the booking is confirmed (or beyond). Called at the top of every
   * mutating path (update, PDF content, images, delete, supplier statuses,
   * amendments). Applies to EVERYONE — admins included. Public so the
   * fulfilment controller can reuse it.
   */
  assertNotLocked(booking: Booking): void {
    if (LOCKED_BOOKING_STATUSES.includes(booking.status)) {
      throw new ForbiddenException('This booking is confirmed and locked, so it can no longer be modified.');
    }
  }

  // ── Listing / lookup ──────────────────────────────────────────────────────

  /**
   * Limits the All Bookings list for everyone EXCEPT Super Admin / Admin /
   * Administrator / Sales Admin (hasBookingEditorRole), the Ticketing department (sees every booking) and
   * internal calls with no user. Everyone else — sales users AND department users (Reservation,
   * Transport, Ticketing, ...) — sees only:
   *   • bookings they created,
   *   • bookings of an agent they have also booked for (several sales users sharing one
   *     agent all see that agent's bookings),
   *   • bookings of any agent they are a listed sales person of (Inventory → Agents → "Sales
   *     Persons"), whoever on that agent's team created them — so when user X books for Agent 1,
   *     every sales person on Agent 1 (users A, B, C…) sees that booking too, and
   *   • bookings they sent a task on (they are the task's author — e.g. the Sales consultant who handed a
   *     booking to the Operation Team, or the Operation member who then handed it to Reservation),
   *   • bookings they are assigned to: a booking task assigned to them
   *     (single or multi assignee), an "Assign Task" section task routed to their
   *     department, or a task routed to their department with nobody named
   *     (same visibility rule as BookingTaskService#canSeeTask).
   */
  private async scopeListToMine(
    qb: SelectQueryBuilder<Booking>,
    currentUser?: RequestUser | null,
  ): Promise<void> {
    if (!currentUser?.id) return; // internal / system call
    if (hasBookingEditorRole(currentUser.roles)) return;

    let departmentId: string | null = null;
    try {
      const row = await this.userRepository.findOne({
        where: { id: currentUser.id },
        relations: ['department'],
      });
      departmentId = row?.departmentId ?? null;
      // Ticketing (Airline / Flight) works the flight lines of EVERY booking file (QT number), so it sees the whole
      // list, not only the bookings it was handed a task on. Read-only: editing is still governed by assertCanEdit.
      if (sectionForDepartment(row?.department) === 'flight') return;
    } catch {
      /* department lookup is best-effort: fall back to created + directly-assigned */
    }

    const deptClause = departmentId
      ? ' OR (bt.department_ids @> CAST(:myDeptJson AS jsonb) AND (bt.assignee_id IS NULL AND (bt.assignees IS NULL OR bt.assignees = CAST(\'[]\' AS jsonb))))'
      : '';
    // Shared agents: if I have created a booking for an agent (e.g. agent Ram), I also see every other
    // sales user's bookings for that same agent. Only agents I have myself booked for count, so users
    // who never created a booking (department users) gain nothing from this clause.
    //
    // Agent sales team: Inventory lists the sales persons of each agent (agents.sales_person_ids /
    // sales_person_id). Those rows are not linked to login accounts by id, only by email — the same
    // match the itinerary module uses (case/space-insensitive). Every booking made for an agent
    // therefore shows up for all of that agent's sales persons, including ones who never booked for it.
    const myEmail = currentUser.email?.trim();
    const teamAgentClause = myEmail
      ? `OR (booking.agentId IS NOT NULL AND booking.agentId IN (
          SELECT ta.id FROM inventory_schema.agents ta
          JOIN inventory_schema.sales_persons tsp
            ON (CAST(tsp.id AS text) = ANY(ta.sales_person_ids) OR tsp.id = ta.sales_person_id)
          WHERE LOWER(TRIM(tsp.email)) = LOWER(TRIM(:myEmail))
            AND ta.deleted_at IS NULL AND tsp.deleted_at IS NULL
        ))`
      : '';
    qb.andWhere(
      `(booking.createdBy = :ownerId
        OR (booking.agentId IS NOT NULL AND booking.agentId IN (
          SELECT mine.agent_id FROM booking_schema.bookings mine
          WHERE mine.created_by = :ownerId AND mine.agent_id IS NOT NULL AND mine.deleted_at IS NULL
        ))
        ${teamAgentClause}
        OR EXISTS (
          SELECT 1 FROM booking_schema.booking_tasks bt
          WHERE bt.booking_id = booking.id
            AND (CAST(bt.assignee_id AS text) = :meText
                 OR CAST(bt.author_id AS text) = :meText
                 OR bt.assignees @> CAST(:meJson AS jsonb)${deptClause})
        ))`,
      {
        ownerId: currentUser.id,
        meText: currentUser.id,
        meJson: JSON.stringify([{ id: currentUser.id }]),
        ...(departmentId ? { myDeptJson: JSON.stringify([departmentId]) } : {}),
        ...(myEmail ? { myEmail } : {}),
      },
    );
  }

  /**
   * Turns a typed travel date into "yyyy-MM-dd", or null when the text is not a complete date.
   * Understands 2026-10-20, 20/10/2026 (day first), 20 Oct 2026 and Oct 20, 2026.
   */
  private parseSearchDate(text: string): string | null {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    let y: number, m: number, d: number;
    let g: RegExpMatchArray | null;
    if ((g = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
      y = +g[1]; m = +g[2]; d = +g[3];
    } else if ((g = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) {
      d = +g[1]; m = +g[2]; y = +g[3];
    } else if ((g = text.match(/^(\d{1,2})\s+([a-zA-Z]{3,9})\.?,?\s+(\d{4})$/))) {
      d = +g[1]; m = months.indexOf(g[2].slice(0, 3).toLowerCase()) + 1; y = +g[3];
    } else if ((g = text.match(/^([a-zA-Z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/))) {
      m = months.indexOf(g[1].slice(0, 3).toLowerCase()) + 1; d = +g[2]; y = +g[3];
    } else {
      return null;
    }
    if (!m || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt.toISOString().slice(0, 10);
  }

  /**
   * Free-text search for the bookings list. One box matches ANY of:
   *   • booking number, customer, booking file name
   *   • agent name                         (Agent wise)
   *   • the sales user who created it      (Sales team member wise — name or email)
   *   • travel dates                       (Travel date wise — departure / return date as text, e.g.
   *       "oct 2026", "20 oct", "2026-10"; and a complete date such as "2026-10-20" or "20/10/2026"
   *       also finds every booking that is travelling ON that day)
   * Only narrows the list — scopeListToMine still decides which bookings a user may see.
   */
  private applySearch(qb: SelectQueryBuilder<Booking>, search: string): void {
    const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const dateTextFormats = [
      'YYYY-MM-DD',
      'FMDD Mon YYYY',
      'FMDD FMMonth YYYY',
      'FMMon FMDD, YYYY',
      'FMMonth FMDD, YYYY',
    ];
    const dateClauses = ['booking.departureDate', 'booking.returnDate'].flatMap((col) =>
      dateTextFormats.map((f) => `to_char(${col}, '${f}') ILIKE :searchQ`),
    );
    const clauses = [
      'booking.bookingNumber ILIKE :searchQ',
      'booking.customerName ILIKE :searchQ',
      'booking.bookingFileName ILIKE :searchQ',
      'booking.agentName ILIKE :searchQ',
      `booking.createdBy IN (
        SELECT u.id FROM auth_schema.users u
        WHERE (u.first_name || ' ' || u.last_name) ILIKE :searchQ OR u.email ILIKE :searchQ
      )`,
      ...dateClauses,
    ];
    const params: Record<string, string> = { searchQ: like };
    const day = this.parseSearchDate(search);
    if (day) {
      clauses.push('(booking.departureDate <= :searchDay AND booking.returnDate >= :searchDay)');
      params.searchDay = day;
    }
    qb.andWhere(`(${clauses.join(' OR ')})`, params);
  }

  /**
   * Narrows to bookings built from one itinerary. A booking can combine several itineraries
   * (itineraryIds); the primary one is also kept in itineraryId — match either. 'none' matches
   * bookings with no itinerary at all (service-only).
   */
  private applyItineraryFilter(qb: SelectQueryBuilder<Booking>, itineraryId: string): void {
    if (itineraryId === 'none') {
      qb.andWhere(
        `(booking.itineraryId IS NULL AND (booking.itineraryIds IS NULL OR booking.itineraryIds = CAST('[]' AS jsonb)))`,
      );
      return;
    }
    qb.andWhere(
      `(booking.itineraryId = CAST(:filterItineraryId AS uuid) OR booking.itineraryIds @> CAST(:filterItineraryJson AS jsonb))`,
      { filterItineraryId: itineraryId, filterItineraryJson: JSON.stringify([itineraryId]) },
    );
  }

  /**
   * Block bookings grouped by the itinerary they use — drives the "Block Booking" landing view on
   * the All Bookings page. A block booking built from several itineraries counts under each of
   * them; one with no itinerary lands in a single "No itinerary" group (id 'none').
   * Visibility follows the same rules as the list (scopeListToMine).
   */
  async listBlockItineraries(currentUser?: RequestUser) {
    const qb = this.bookingRepository.createQueryBuilder('booking');
    await this.scopeListToMine(qb, currentUser);
    qb.andWhere("booking.bookingType = 'block'");
    const rows = await qb.getMany();

    type Group = {
      itineraryId: string;
      title: string;
      destination: string | null;
      bookingCount: number;
      singleRooms: number;
      doubleTwinRooms: number;
      nextDeparture: string | null;
    };
    const groups = new Map<string, Group>();
    const today = new Date().toISOString().slice(0, 10);

    for (const b of rows) {
      const ids: string[] = b.itineraryIds?.length ? b.itineraryIds : b.itineraryId ? [b.itineraryId] : [];
      const keys = ids.length ? ids : ['none'];
      for (const key of keys) {
        const pkg = (b.packages ?? []).find((p: any) => p?.itineraryId === key);
        let g = groups.get(key);
        if (!g) {
          g = {
            itineraryId: key,
            title: key === 'none' ? 'No itinerary (services only)' : pkg?.title || (ids.length === 1 ? b.itineraryTitle : '') || 'Itinerary',
            destination: key === 'none' ? null : pkg?.destination ?? ((b.destination as any) || null),
            bookingCount: 0,
            singleRooms: 0,
            doubleTwinRooms: 0,
            nextDeparture: null,
          };
          groups.set(key, g);
        }
        g.bookingCount += 1;
        g.singleRooms += Number(b.blockSingleRooms) || 0;
        g.doubleTwinRooms += Number(b.blockDoubleTwinRooms) || 0;
        const dep = b.departureDate ? String(b.departureDate).slice(0, 10) : null;
        if (dep && dep >= today && (!g.nextDeparture || dep < g.nextDeparture)) g.nextDeparture = dep;
      }
    }

    return Array.from(groups.values()).sort(
      (a, b) => b.bookingCount - a.bookingCount || a.title.localeCompare(b.title),
    );
  }

  async findAll(filterDto: BookingFilterDto, currentUser?: RequestUser) {
    const { status, customerId, leadId, agentId, search, fromDate, toDate, sortBy, bookingType, itineraryId, page = 1, limit = 10 } = filterDto;
    const qb = this.bookingRepository.createQueryBuilder('booking');

    // Scope the LIST to "my bookings" (created by me OR assigned to me) for
    // everyone except Super Admin / Admin / Administrator / Sales Admin — see
    // scopeListToMine. Skipped for agentId lookups (Agent 360 needs every
    // rep's bookings for that agent). This only narrows the list; opening a
    // booking by id (e.g. from a task link) is unchanged.
    if (!agentId) await this.scopeListToMine(qb, currentUser);

    // The itinerary of an extra sale that is linked to a QT booking is shown on THAT booking's Itinerary tab ("Extra
    // itinerary"), so its own companion booking is kept out of the list. A stand-alone extra sale stays listed under
    // its EX number.
    qb.andWhere(
      `NOT EXISTS (SELECT 1 FROM booking_schema.extra_sales xs WHERE xs.extra_booking_id = booking.id AND xs.booking_id IS NOT NULL)`,
    );

    if (status) qb.andWhere('booking.status = :status', { status });
    if (customerId) qb.andWhere('booking.customerId = :customerId', { customerId });
    if (leadId) qb.andWhere('booking.leadId = :leadId', { leadId });
    if (agentId) qb.andWhere('booking.agentId = :agentId', { agentId });
    if (bookingType) qb.andWhere('booking.bookingType = :bookingType', { bookingType });
    if (itineraryId) this.applyItineraryFilter(qb, itineraryId);
    if (search?.trim()) this.applySearch(qb, search.trim());
    if (fromDate) qb.andWhere('booking.departureDate >= :fromDate', { fromDate });
    if (toDate) qb.andWhere('booking.departureDate <= :toDate', { toDate });

    if (sortBy === 'arrival') {
      // Earliest arrival first; createdAt keeps same-day bookings in a stable order.
      qb.orderBy('booking.departureDate', 'ASC').addOrderBy('booking.createdAt', 'DESC');
    } else {
      qb.orderBy('booking.createdAt', 'DESC');
    }
    qb.skip((page - 1) * limit).take(limit);

    const [rows, total] = await qb.getManyAndCount();
    const data = await this.attachAgentTeamFlag(await this.attachCreatorNames(rows), currentUser);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  /**
   * Fills `createdByName` (display name of whoever created the booking) on
   * each booking, using ONE bulk user lookup for the whole list. Falls back
   * to the user's email when they have no name, and to null when the
   * creator is unknown / was deleted. Read-only — never persisted.
   */
  async attachCreatorNames<T extends Booking>(bookings: T[]): Promise<T[]> {
    const ids = Array.from(new Set(bookings.map((b) => b.createdBy).filter((id): id is string => !!id)));
    if (!ids.length) {
      bookings.forEach((b) => { b.createdByName = null; });
      return bookings;
    }
    let nameById = new Map<string, string>();
    try {
      const users = await this.userRepository.find({ where: { id: In(ids) } });
      nameById = new Map(
        users.map((u) => [
          u.id,
          [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || '',
        ]),
      );
    } catch {
      /* a failed name lookup must never break the bookings list */
    }
    bookings.forEach((b) => { b.createdByName = (b.createdBy && nameById.get(b.createdBy)) || null; });
    return bookings;
  }

  /** Same as findOne, plus `createdByName` — used only by the detail endpoint. */
  async findOneWithCreator(id: string, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(id, currentUser);
    await this.attachCreatorNames([booking]);
    await this.attachAgentTeamFlag([booking], currentUser);
    return booking;
  }

  /**
   * Fills `isAgentTeamMember` — true when the signed-in user is on the sales team of the booking's agent — on each
   * booking, using ONE lookup for the whole list. The UI reads it (hooks/use-can-edit-booking.ts) to show Edit /
   * Confirm / Amend to every sales member of the agent, the same rule assertCanEdit enforces. Read-only — never
   * persisted, and a failed lookup simply leaves it false.
   */
  async attachAgentTeamFlag<T extends Booking>(bookings: T[], currentUser?: RequestUser | null): Promise<T[]> {
    if (!currentUser?.id || !bookings.some((b) => b.agentId)) return bookings;
    const agentIds = await this.agentTeamAccess.agentIdsForUser(currentUser);
    bookings.forEach((b) => { b.isAgentTeamMember = !!b.agentId && agentIds.has(b.agentId); });
    return bookings;
  }

  async findOne(id: string, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({ where: { id } });
    if (!booking) throw new NotFoundException(`Booking with ID ${id} not found`);
    // Every other method in this service (update, PDF, images, email…)
    // routes through findOne first, so enforcing ownership here is what
    // protects all of them in one place — same pattern as ItineraryService.
    this.assertOwner(booking, currentUser);
    return booking;
  }

  private async getImages(bookingId: string): Promise<BookingPdfImage[]> {
    return this.imageRepository.find({
      where: { bookingId },
      order: { dayNumber: 'ASC', sortOrder: 'ASC' },
    });
  }

  // ── Delete → Trash → Restore / Permanently delete ──────────────────────────
  //
  // remove() no longer deletes anything: it moves the booking to the Trash
  // (soft delete — `deleted_at` is stamped). TypeORM then hides the row from
  // every normal find / query-builder call, so a trashed booking disappears
  // from the list, detail page, dashboards and schedulers without touching
  // any of those. The booking keeps its number (still reserved by the UNIQUE
  // constraint), so a restore can never collide with a number issued meanwhile.
  // A confirmed / locked booking cannot be deleted by ordinary users. Super Admin / Admin /
  // Administrator may still move one to the Trash: it is a soft delete, so nothing is lost and
  // it can be restored from the Trash page. (Before this, assertNotLocked blocked admins too,
  // so they got a 403 "confirmed and locked" error on every confirmed booking.)

  async remove(id: string, currentUser?: RequestUser): Promise<{ success: true }> {
    const booking = await this.findOne(id, currentUser);
    const isAdminTier = !!currentUser && hasAdminTierRole(currentUser.roles);
    if (!isAdminTier) this.assertNotLocked(booking);

    let deletedByName: string | null = null;
    if (currentUser?.id) {
      try {
        const u = await this.userRepository.findOne({ where: { id: currentUser.id } });
        deletedByName = u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || null : null;
      } catch {
        /* the name is only for display — never block a delete on it */
      }
    }

    await this.bookingRepository.update(id, {
      deletedAt: new Date(),
      deletedBy: currentUser?.id ?? null,
      deletedByName,
    });
    return { success: true };
  }

  /** A booking that is currently in the Trash — 404 for a normal (or unknown) booking. */
  private async findTrashed(id: string, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.bookingRepository.findOne({ where: { id }, withDeleted: true });
    if (!booking || !booking.deletedAt) throw new NotFoundException('Booking not found in the Trash');
    this.assertOwner(booking, currentUser);
    return booking;
  }

  /** The Trash: every soft-deleted booking, most recently deleted first. Same visibility rules as the list. */
  async listTrash(filterDto: BookingFilterDto, currentUser?: RequestUser) {
    const { search, bookingType, page = 1, limit = 10 } = filterDto;
    const qb = this.bookingRepository
      .createQueryBuilder('booking')
      .withDeleted()
      .where('booking.deletedAt IS NOT NULL');

    await this.scopeListToMine(qb, currentUser);
    if (bookingType) qb.andWhere('booking.bookingType = :bookingType', { bookingType });
    if (search?.trim()) this.applySearch(qb, search.trim());

    qb.orderBy('booking.deletedAt', 'DESC').skip((page - 1) * limit).take(limit);

    const [rows, total] = await qb.getManyAndCount();
    const data = await this.attachCreatorNames(rows);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  /** Puts a trashed booking back exactly as it was. */
  async restore(id: string, currentUser?: RequestUser): Promise<Booking> {
    await this.findTrashed(id, currentUser);
    await this.bookingRepository.restore(id);
    await this.bookingRepository.update(id, { deletedBy: null, deletedByName: null });
    return this.findOneWithCreator(id, currentUser);
  }

  /** Removes a trashed booking for good (and its PDF image rows). Cannot be undone. */
  async permanentlyDelete(id: string, currentUser?: RequestUser): Promise<{ success: true }> {
    const booking = await this.findTrashed(id, currentUser);

    // Clean up dependent PDF image rows first so nothing is left orphaned.
    const images = await this.imageRepository.find({ where: { bookingId: id } });
    if (images.length) await this.imageRepository.remove(images);

    await this.bookingRepository.remove(booking);
    return { success: true };
  }

  // ── Change a booking number (Super Admin only) ─────────────────────────────

  /**
   * Lets a Super Admin replace a booking's number (QT) — works for standard and
   * block bookings, and for confirmed / locked ones too (that is the whole point:
   * fixing a wrongly issued number). The new number must not be used by ANY other
   * booking, including bookings sitting in the Trash (they keep their number
   * reserved until they are permanently deleted).
   *
   * A block booking that has no number yet cannot be edited here — its number is
   * issued by the QT Generate step.
   */
  async updateBookingNumber(id: string, rawNumber: string, currentUser?: RequestUser): Promise<Booking> {
    if (!currentUser || !hasSuperAdminRole(currentUser.roles)) {
      throw new ForbiddenException('Only a super admin can change a booking number');
    }
    const bookingNumber = (rawNumber ?? '').trim().toUpperCase();
    if (!bookingNumber) throw new BadRequestException('Booking number is required');

    const booking = await this.findOne(id, currentUser);
    if (!booking.bookingNumber) {
      throw new BadRequestException(
        'This block booking has no booking number yet. Generate its QT first, then the number can be edited.',
      );
    }
    if (booking.bookingNumber === bookingNumber) return booking;

    const taken = (n: string) => this.bookingNumberTakenMessage(n, id);
    const clash = await taken(bookingNumber);
    if (clash) throw new ConflictException(clash);

    const previous = booking.bookingNumber;
    booking.bookingNumber = bookingNumber;
    // The cached itinerary PDF render carries the number in its footer — drop it so it is rebuilt.
    booking.pdfHtml = null;

    let saved: Booking;
    try {
      saved = await this.bookingRepository.save(booking);
    } catch (err: any) {
      const isDuplicate =
        (err?.code === '23505' || err?.driverError?.code === '23505') &&
        `${err?.detail ?? err?.driverError?.detail ?? ''}`.includes('booking_number');
      if (isDuplicate) {
        throw new ConflictException(`Booking number ${bookingNumber} is already used by another booking. Please choose a different number.`);
      }
      throw err;
    }

    this.logger.log(`Booking number changed ${previous} → ${bookingNumber} (booking ${id}) by user ${currentUser.id}`);
    return this.findOneWithCreator(id, currentUser);
  }

  /** null when `number` is free; otherwise a message saying who holds it. Trashed bookings count as holders. */
  private async bookingNumberTakenMessage(number: string, exceptBookingId: string): Promise<string | null> {
    const holder = await this.bookingRepository
      .createQueryBuilder('booking')
      .withDeleted()
      .where('LOWER(booking.bookingNumber) = LOWER(:number)', { number })
      .andWhere('booking.id <> :exceptBookingId', { exceptBookingId })
      .getOne();
    if (!holder) return null;
    const who = holder.customerName || holder.bookingFileName || holder.agentName || null;
    const whoText = who ? ` (${who})` : '';
    return holder.deletedAt
      ? `Booking number ${number} is already used by a booking in the Trash${whoText}. Restore or permanently delete that booking first, or choose a different number.`
      : `Booking number ${number} is already used by another booking${whoText}. Please choose a different number.`;
  }

  // ── Step 1: preview costing for an itinerary before creating a booking ────

  async previewCosting(itineraryId: string, groupSize?: number, currentUser?: RequestUser) {
    const itinerary = await this.itineraryService.findOne(itineraryId, currentUser);
    const size = groupSize ?? itinerary.groupSize ?? 1;
    return {
      itinerary: {
        id: itinerary.id,
        title: itinerary.title,
        destination: itinerary.destination,
        numberOfDays: itinerary.numberOfDays,
        currency: itinerary.currency,
      },
      costing: calculateItineraryCosting(itinerary.days, size, itinerary.currency),
    };
  }

  // ── Booking number generation ───────────────────────────────────────────────

  /**
   * Booking numbers look like `026QT0001`:
   *  - `026` — last 3 digits of the *travel/departure year* (2026 → "026", 2027 → "027")
   *  - `QT`  — fixed booking-file marker
   *  - `0001` — a 4-digit sequence that resets to 0001 every new year
   *
   * The year used for the prefix is the booking's travel (departure) date, so
   * e.g. a booking created today for a trip departing in 2027 gets a
   * `027QT####` number rather than the current year's. When no travel date is
   * available yet (e.g. the "New Booking" screen before a date is picked),
   * this falls back to the current calendar year.
   *
   * The sequence is derived from the highest existing booking number for that
   * year's prefix rather than a separate counter table, so it stays correct
   * even if rows are deleted. Bookings in the Trash still count (their numbers
   * stay reserved), and a Super Admin hand-editing a number never breaks the
   * sequence because the highest one is compared numerically.
   */
  async generateNextBookingNumber(travelDate?: string | Date | null, em?: EntityManager): Promise<string> {
    const year = this.resolveBookingYear(travelDate);
    const yearPrefix = String(year % 1000).padStart(3, '0');
    const prefix = `${yearPrefix}QT`;

    // `em` lets an amendment generate the number inside its own transaction.
    const repo = em ? em.getRepository(Booking) : this.bookingRepository;

    // The highest sequence already used for this year's prefix, compared as a NUMBER (so a
    // hand-set number such as 026QT10000 is still seen as the highest) and counting bookings
    // in the Trash too — their numbers stay reserved by the UNIQUE constraint until they are
    // permanently deleted. Anything that does not look like <prefix><digits> is ignored.
    const row = await repo
      .createQueryBuilder('booking')
      .withDeleted()
      .select(`MAX(CAST(SUBSTRING(booking.bookingNumber FROM ${prefix.length + 1}) AS BIGINT))`, 'maxSeq')
      .where('booking.bookingNumber ~ :pattern', { pattern: `^${prefix}[0-9]{1,15}$` })
      .getRawOne();

    const parsed = row?.maxSeq != null ? Number(row.maxSeq) : NaN;
    const nextSeq = Number.isNaN(parsed) ? 1 : parsed + 1;

    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  /**
   * Block bookings are created WITHOUT a booking ref number. It is generated the first
   * time the (confirmed) block booking is amended — this is called from inside that
   * amendment's transaction, just before the booking row is saved.
   *
   * No-op for standard bookings and for a block booking that already has its number.
   * Returns true when a number was just assigned.
   */
  async assignBookingNumberIfMissing(
    booking: Booking,
    em: EntityManager,
    travelDate?: string | Date | null,
  ): Promise<boolean> {
    if (booking.bookingType !== 'block' || booking.bookingNumber) return false;
    booking.bookingNumber = await this.generateNextBookingNumber(travelDate ?? booking.departureDate, em);
    return true;
  }

  /** Picks the calendar year to base the booking-number prefix on. Falls back
   * to the current year if no valid travel date was supplied. */
  private resolveBookingYear(travelDate?: string | Date | null): number {
    if (travelDate) {
      const parsed = travelDate instanceof Date ? travelDate : new Date(travelDate);
      if (!Number.isNaN(parsed.getTime())) return parsed.getFullYear();
    }
    return new Date().getFullYear();
  }

  /**
   * Read-only preview of the booking number that would be assigned right now
   * (e.g. for the "New Booking" screen to show before the office hits
   * Create). It's not reserved — if another booking is created first, the
   * previewed number may be taken by that booking instead, and this office's
   * booking gets the next one when they actually submit.
   *
   * Pass the currently-selected travel/departure date so the previewed
   * number reflects that year's prefix (e.g. selecting a 2027 travel date
   * previews `027QT####` instead of the current year's number).
   */
  async previewNextBookingNumber(travelDate?: string): Promise<{ bookingNumber: string }> {
    return { bookingNumber: await this.generateNextBookingNumber(travelDate) };
  }

  // ── Step 2: create the booking from the selected itinerary costing package(s) ──

  async createFromItinerary(
    dto: CreateBookingFromItineraryDto,
    createdBy?: string,
    currentUser?: RequestUser,
  ): Promise<Booking> {
    // A booking can be created from one costing package, or several picked
    // together (e.g. "International Arrival Package" + "Cooking Course" +
    // "Annapurna Poonhill Trek" combined into one complete booking). Accept
    // either the legacy singular itineraryId or the new itineraryIds array —
    // see CreateBookingFromItineraryDto's doc comments.
    const itineraryIds = dto.itineraryIds?.length ? dto.itineraryIds : dto.itineraryId ? [dto.itineraryId] : [];

    // The Operation Team completes bookings Sales hands them — it never creates one (whatever its role ticks).
    if (await this.operationAccess.isMember(currentUser)) {
      throw new ForbiddenException('The Operation Team cannot create bookings. Sales creates the booking and assigns it to you.');
    }

    // Neither an itinerary nor service items were selected — nothing to book.
    if (!itineraryIds.length && !dto.customDays?.length) {
      throw new BadRequestException(
        'Select at least one itinerary costing package, or add at least one service/vendor item, to create a booking.',
      );
    }

    // A block booking is a room block held for an agent — it only makes
    // sense with at least one room to hold. (The New Booking screen already
    // enforces this; kept here too so a direct API call can't skip it.)
    if (
      dto.bookingType === 'block' &&
      (dto.blockSingleRooms ?? 0) + (dto.blockDoubleTwinRooms ?? 0) + (dto.blockTourLeaderRooms ?? 0) < 1
    ) {
      throw new BadRequestException('A block booking needs at least one single, double/twin or tour leader room.');
    }

    return itineraryIds.length
      ? this.createFromItineraryPackages(itineraryIds, dto, createdBy, currentUser)
      : this.createFromServiceItems(dto, createdBy, currentUser);
  }

  // ── Path A: from one or more Verified & Locked itinerary costing packages ──

  private async createFromItineraryPackages(
    itineraryIds: string[],
    dto: CreateBookingFromItineraryDto,
    createdBy?: string,
    currentUser?: RequestUser,
  ): Promise<Booking> {
    const sources = await Promise.all(itineraryIds.map((id) => this.itineraryService.findOne(id, currentUser)));

    // Every selected package must have been reviewed and "Verified & Locked"
    // (see Itinerary.isLocked / ItineraryService#lockItinerary) by an HOD
    // (admin/sales manager/super admin) — this is the server-side half of
    // the guard; the frontend also hides/disables "Proceed to Booking" and
    // filters the itinerary/package picker down to locked itineraries only
    // (see bookings/new/page.tsx), but that's UI-only and must not be the
    // only thing stopping a direct/older-client API call.
    const unlocked = sources.filter((it) => !it.isLocked);
    if (unlocked.length) {
      const names = unlocked.map((it) => `"${it.title}"`).join(', ');
      throw new BadRequestException(
        unlocked.length === 1
          ? `${names} has not been verified and locked yet. Ask an admin, sales manager or super admin to verify & lock it before creating a booking.`
          : `${names} have not been verified and locked yet. Ask an admin, sales manager or super admin to verify & lock them before creating a booking.`,
      );
    }

    // Combine every selected package's days into one continuous day
    // sequence (Day 1..N) — nested ids (activities/images) are re-prefixed
    // per source so two packages can never collide on an id in the combined
    // snapshot. Each day is tagged with which package it came from so the
    // booking's day accordion / PDF can still show the office (and the
    // customer) which costing package each leg belongs to.
    //
    // A package flagged in dto.overlapWithPrevious has its own Day 1 folded
    // into the previous package's last day instead of starting a fresh day
    // (e.g. a 2N/3D package's arrival night landing on the same calendar day
    // the previous package already ended on) — see
    // combineBookingItineraryDays for the full rulebook. This mirrors what
    // the office already saw/chose in the New Booking preview
    // (combineItinerariesForBooking on the frontend); without this, the
    // saved itinerarySnapshot silently reverted to plain concatenation
    // regardless of what was shown and chosen there.
    const { days: rawCombinedDays, packages } = combineBookingItineraryDays(sources, dto.overlapWithPrevious ?? []);

    // The office may have deleted a day out of the combined preview on the
    // New Booking page (e.g. dropping Day 3 out of a 4-day combined
    // itinerary) before ever submitting — see BookingDayAccordion's
    // onDeleteDay / bookings/new/page.tsx#handleDeleteItineraryDay. Re-apply
    // that exact drop here too, since this recombination is independent of
    // whatever the frontend preview showed, otherwise the deleted day would
    // silently reappear in the saved booking. Gated behind the same
    // itinerary.deleteDay rule the frontend button is gated behind, kept
    // here too so it can never be bypassed by calling this endpoint directly.
    if (dto.deletedDayNumbers?.length) {
      if (!(await this.itineraryService.canUserDeleteDay(currentUser))) {
        throw new ForbiddenException(
          'Only a super admin, admin or administrator can delete a day from a combined itinerary booking',
        );
      }
    }
    const combinedDays = applyDeletedDayNumbers(rawCombinedDays, dto.deletedDayNumbers ?? []);
    if (!combinedDays.length) {
      throw new BadRequestException('A booking must have at least one day — you deleted every day of the combined itinerary');
    }

    const combinedTitle = sources.map((s) => s.title).join(' + ');
    const destinations = Array.from(new Set(sources.map((s) => s.destination).filter((d): d is string => !!d)));
    const combinedDestination = destinations.length ? destinations.join(', ') : null;

    const groupSize = (dto.adultsCount ?? 2) + (dto.childrenCount ?? 0);
    const currency = dto.currency ?? sources[0].currency ?? 'USD';

    // Prefer the costing the office already reviewed on the "new costing
    // breakdown" (quote sheet) screen — it's computed with the full pricing
    // engine (agent nett pricing, package pricing, GIT/FIT scaling, tour
    // leader costing, per-cell overrides), combined across every selected
    // package client-side, which this backend recalculation does not
    // replicate. Falling back to the simplified itinerary-based calculation
    // — run over the same combined day sequence above — only when the
    // client doesn't send one (e.g. older clients, direct API callers)
    // keeps this endpoint backward compatible.
    // A block booking carries no costing at all (no cost breakdown, invoice
    // or finance) — it is stored with an empty breakdown and a zero total.
    const isBlock = dto.bookingType === 'block';
    const costing = isBlock
      ? {
          lines: [] as BookingCostingLineDto[],
          totalsByCurrency: {} as Record<string, number>,
          groupSize,
          generatedAt: new Date().toISOString(),
        }
      : dto.costing?.lines?.length
      ? {
          lines: dto.costing.lines,
          totalsByCurrency:
            dto.costing.totalsByCurrency ??
            dto.costing.lines.reduce<Record<string, number>>((acc: Record<string, number>, l: BookingCostingLineDto) => {
              acc[l.currency] = (acc[l.currency] ?? 0) + Number(l.total || 0);
              return acc;
            }, {}),
          groupSize: dto.costing.groupSize ?? groupSize,
          generatedAt: dto.costing.generatedAt ?? new Date().toISOString(),
        }
      : calculateItineraryCosting(combinedDays, groupSize, currency);
    const grandTotal = costing.totalsByCurrency[currency] ?? Object.values(costing.totalsByCurrency)[0] ?? 0;

    // Pre / post nights picked on the New Booking page arrive inside `addedItems` (day-number keyed, plus
    // `_insertedDayNumbers` for the leading pre nights). Stored like that they never reach the booking's
    // itinerary: the Itinerary tab and the Additional booking window read itinerarySnapshot only. So they are
    // stored the way nights added on the Edit page or with "Additional booking" are: as ordinary days of the
    // snapshot marked `_nightExtension` (pre nights in front, post nights at the end, everything renumbered
    // 1..N), which the Itinerary tab shows under "Additional booking itinerary" and the window lists as
    // existing nights. The costing above is NOT touched — it already counted these nights — and a booking
    // without nights is stored exactly as before.
    const nights = canonicalizeLegacyNights({
      itinerarySnapshot: combinedDays,
      addedItems: dto.addedItems,
      deletedDayNumbers: [], // already applied to combinedDays above
      originalItineraryIds: itineraryIds,
      departureDate: dto.departureDate,
      returnDate: dto.returnDate,
      // Flights / hotels / transport … added on the Review step must be part of the itinerary, not only of addedItems.
      includeAddedItems: true,
    });
    const storedDays = nights.status === 'converted' ? nights.days : combinedDays;
    const storedAddedItems = nights.status === 'converted' ? nights.addedItems : dto.addedItems ?? {};
    // Package offsets count the days in front of each package: pre nights push them later.
    const storedPackages = nights.status === 'converted' ? remapPackageOffsets(packages, nights.mapping) ?? packages : packages;

    // Pax size defaults to the largest group size across the selected
    // packages when the office doesn't override it (matches
    // ItineraryService#mergeItineraries' own "biggest leg wins" rule).
    const paxSize = dto.paxSize ?? Math.max(1, ...sources.map((s) => s.groupSize || 1)) ?? dto.adultsCount ?? 2;

    const buildBooking = (bookingNumber: string) =>
      this.bookingRepository.create({
        bookingNumber,
        sourceType: 'itinerary',
        bookingType: isBlock ? 'block' : 'standard',
        blockSingleRooms: isBlock ? dto.blockSingleRooms ?? 0 : 0,
        blockDoubleTwinRooms: isBlock ? dto.blockDoubleTwinRooms ?? 0 : 0,
        blockTourLeaderRooms: isBlock ? dto.blockTourLeaderRooms ?? 0 : 0,
        itineraryId: sources[0].id,
        itineraryIds,
        packages: storedPackages,
        itinerarySnapshot: storedDays,
        itineraryTitle: combinedTitle,
        destination: combinedDestination,
        // CRM funnel link — copied straight across from the *first* selected
        // package (set either via its "Link to CRM" picker or automatically
        // when the itinerary was built from a quotation), so the booking
        // stays traceable to at least one Lead/Quotation without the office
        // re-linking anything at booking time. See the convertToBooking
        // loop below for the other half of closing this loop across every
        // selected package that has one.
        leadId: sources[0].leadId ?? null,
        quotationId: sources[0].quotationId ?? null,
        agentId: dto.agentId ?? null,
        agentName: dto.agentName ?? null,
        bookingFileName: dto.bookingFileName ?? null,
        customerId: dto.customerId ?? null,
        customerName: dto.customerName ?? null,
        customerEmail: dto.customerEmail ?? null,
        customerPhone: dto.customerPhone ?? null,
        departureDate: new Date(dto.departureDate),
        returnDate: new Date(dto.returnDate),
        adultsCount: dto.adultsCount ?? 2,
        childrenCount: dto.childrenCount ?? 0,
        infantsCount: dto.infantsCount ?? 0,
        paxSize,
        paxDetails: (dto.paxDetails ?? []).map((p: BookingPaxDetailDto, i: number) => ({
          id: p.id ?? `pax-${i + 1}`,
          label: p.label ?? String(i + 1),
          // Full name, plus first / last name (last name in capitals) when the form sent them; an old-style pax is stored as sent.
          ...paxNameFields(p),
          email: p.email ?? null,
          nationality: p.nationality ?? null,
          gender: p.gender ?? '',
          dob: p.dob ?? null,
          passportNo: p.passportNo ?? null,
          passportExpiry: p.passportExpiry ?? null,
          dietaryRestriction: p.dietaryRestriction ?? null,
          maritalStatus: p.maritalStatus ?? null,
          flightDate: p.flightDate ?? null,
          flightTime: p.flightTime ?? null,
          flightNumber: p.flightNumber ?? null,
          departureFlightDate: p.departureFlightDate ?? null,
          departureFlightTime: p.departureFlightTime ?? null,
          departureFlightNumber: p.departureFlightNumber ?? null,
          // Only present when the office assigned at least one itinerary flight, so every other pax keeps its old shape.
          ...(Array.isArray(p.assignedFlights) && p.assignedFlights.length
            ? { assignedFlights: Array.from(new Set(p.assignedFlights.map((k) => String(k).trim()).filter(Boolean))) }
            : {}),
          roomTypeId: p.roomTypeId ?? null,
          roomTypeName: p.roomTypeName ?? null,
        })),
        // The room sharing picked on the New Booking page. The itinerary's Stay → No. of Rooms reads it.
        roomAssignments: roomAssignmentsOf(dto),
        costing,
        // Fixed reference point for the Original vs Updated comparison on
        // the Edit page — the costing exactly as first created, before any
        // later edit ever adds items on top of it.
        originalCosting: costing,
        // Days/items the office added on top of the selected itinerary(ies)
        // right here on the New Booking page — e.g. an extra day, or an
        // extra hotel/transport/activity item on an existing day — before
        // the booking even existed yet. Same shape/convention as an edit
        // made later on the booking Edit page (BookingAddedServicesAccordion),
        // just captured at creation time instead of afterwards.
        addedItems: storedAddedItems,
        totalAmount: grandTotal,
        balanceAmount: grandTotal,
        currency,
        status: BookingStatus.DRAFT,
        pdfIntro: `Dear ${dto.customerName ?? 'Guest'},\n\nThank you for choosing us. Please find your personalised itinerary for ${combinedDestination ?? 'your trip'} below.`,
        pdfOutro: 'We look forward to hosting you. Please reach out with any questions.',
        pdfDayOverrides: {},
        showCostingInPdf: !isBlock,
        notes: dto.notes ?? null,
        createdBy,
      });

    // A block booking is saved WITHOUT a booking ref number — it gets one the first
    // time it is amended after confirmation (see assignBookingNumberIfMissing).
    const saved = isBlock
      ? await this.bookingRepository.save(buildBooking(''))
      : await this.saveWithUniqueBookingNumber(buildBooking, dto.departureDate);

    // Close the CRM funnel loop automatically: if any of this booking's
    // selected packages was linked to a quotation (either by hand via the
    // itinerary's "Link to CRM" picker, or automatically via "Build
    // Itinerary from this Quotation"), mark every one of those quotations
    // converted now — the office no longer has to flip a separate manual
    // status flag on each quotation once the combined booking exists.
    // Best-effort per quotation: a failure on one (e.g. it was deleted)
    // shouldn't block the others or the booking that was just created.
    const quotationIds = Array.from(new Set(sources.map((s) => s.quotationId).filter((q): q is string => !!q)));
    for (const quotationId of quotationIds) {
      try {
        await this.quotationsService.convertToBooking(quotationId, saved.id);
      } catch { /* non-fatal — booking creation already succeeded */ }
    }

    // Render an initial PDF preview immediately so the office can review it.
    return this.regeneratePdfHtml(saved.id, currentUser);
  }

  // ── Path B: service-only booking — selected vendors/services directly, ──
  // no itinerary at all. Reached when the office used "Add Service/Vendor"
  // instead of "Select Itinerary" on the reversed /bookings/new flow (the
  // same Add Item popup as the itinerary Day Accordion, just not attached
  // to any itinerary). Mirrors createFromItineraryPackages above wherever
  // the two paths overlap, but skips everything that only makes sense for
  // a real itinerary: the isLocked review gate, package metadata, and the
  // quotation-conversion loop (a service-only booking was never linked to
  // a Lead/Quotation through an itinerary in the first place).
  private async createFromServiceItems(
    dto: CreateBookingFromItineraryDto,
    createdBy?: string,
    currentUser?: RequestUser,
  ): Promise<Booking> {
    // Renumber defensively — the office may have added/reordered/removed
    // days on the client, so don't trust dayNumber to already be a clean
    // 1..N sequence.
    const combinedDays: any[] = (dto.customDays ?? []).map((day, i) => ({
      ...day,
      dayNumber: i + 1,
    }));

    const bookingTitle = dto.bookingTitle?.trim() || 'Service Booking';
    const destination = dto.bookingDestination?.trim() || null;
    const groupSize = dto.paxSize ?? (dto.adultsCount ?? 2) + (dto.childrenCount ?? 0);
    const currency = dto.currency ?? 'USD';

    // Same rule as the itinerary path: prefer the costing the office
    // already reviewed on the Cost Breakdown screen; fall back to the
    // simplified calculation over the submitted days only if the client
    // didn't send one.
    // A block booking carries no costing at all (no cost breakdown, invoice
    // or finance) — it is stored with an empty breakdown and a zero total.
    const isBlock = dto.bookingType === 'block';
    const costing = isBlock
      ? {
          lines: [] as BookingCostingLineDto[],
          totalsByCurrency: {} as Record<string, number>,
          groupSize,
          generatedAt: new Date().toISOString(),
        }
      : dto.costing?.lines?.length
      ? {
          lines: dto.costing.lines,
          totalsByCurrency:
            dto.costing.totalsByCurrency ??
            dto.costing.lines.reduce<Record<string, number>>((acc: Record<string, number>, l: BookingCostingLineDto) => {
              acc[l.currency] = (acc[l.currency] ?? 0) + Number(l.total || 0);
              return acc;
            }, {}),
          groupSize: dto.costing.groupSize ?? groupSize,
          generatedAt: dto.costing.generatedAt ?? new Date().toISOString(),
        }
      : calculateItineraryCosting(combinedDays, groupSize, currency);
    const grandTotal = costing.totalsByCurrency[currency] ?? Object.values(costing.totalsByCurrency)[0] ?? 0;

    const paxSize = dto.paxSize ?? groupSize;

    const buildBooking = (bookingNumber: string) =>
      this.bookingRepository.create({
        bookingNumber,
        sourceType: 'service',
        bookingType: isBlock ? 'block' : 'standard',
        blockSingleRooms: isBlock ? dto.blockSingleRooms ?? 0 : 0,
        blockDoubleTwinRooms: isBlock ? dto.blockDoubleTwinRooms ?? 0 : 0,
        blockTourLeaderRooms: isBlock ? dto.blockTourLeaderRooms ?? 0 : 0,
        itineraryId: null,
        itineraryIds: [],
        packages: [],
        itinerarySnapshot: combinedDays,
        itineraryTitle: bookingTitle,
        destination,
        leadId: null,
        quotationId: null,
        agentId: dto.agentId ?? null,
        agentName: dto.agentName ?? null,
        bookingFileName: dto.bookingFileName ?? null,
        customerId: dto.customerId ?? null,
        customerName: dto.customerName ?? null,
        customerEmail: dto.customerEmail ?? null,
        customerPhone: dto.customerPhone ?? null,
        departureDate: new Date(dto.departureDate),
        returnDate: new Date(dto.returnDate),
        adultsCount: dto.adultsCount ?? 2,
        childrenCount: dto.childrenCount ?? 0,
        infantsCount: dto.infantsCount ?? 0,
        paxSize,
        paxDetails: (dto.paxDetails ?? []).map((p: BookingPaxDetailDto, i: number) => ({
          id: p.id ?? `pax-${i + 1}`,
          label: p.label ?? String(i + 1),
          // Full name, plus first / last name (last name in capitals) when the form sent them; an old-style pax is stored as sent.
          ...paxNameFields(p),
          email: p.email ?? null,
          nationality: p.nationality ?? null,
          gender: p.gender ?? '',
          dob: p.dob ?? null,
          passportNo: p.passportNo ?? null,
          passportExpiry: p.passportExpiry ?? null,
          dietaryRestriction: p.dietaryRestriction ?? null,
          maritalStatus: p.maritalStatus ?? null,
          flightDate: p.flightDate ?? null,
          flightTime: p.flightTime ?? null,
          flightNumber: p.flightNumber ?? null,
          departureFlightDate: p.departureFlightDate ?? null,
          departureFlightTime: p.departureFlightTime ?? null,
          departureFlightNumber: p.departureFlightNumber ?? null,
          // Only present when the office assigned at least one itinerary flight, so every other pax keeps its old shape.
          ...(Array.isArray(p.assignedFlights) && p.assignedFlights.length
            ? { assignedFlights: Array.from(new Set(p.assignedFlights.map((k) => String(k).trim()).filter(Boolean))) }
            : {}),
          roomTypeId: p.roomTypeId ?? null,
          roomTypeName: p.roomTypeName ?? null,
        })),
        // The room sharing picked on the New Booking page. The itinerary's Stay → No. of Rooms reads it.
        roomAssignments: roomAssignmentsOf(dto),
        costing,
        // Fixed reference point for the Original vs Updated comparison on
        // the Edit page — the costing exactly as first created, before any
        // later edit ever adds items on top of it.
        originalCosting: costing,
        // See the matching comment in createFromItineraryPackages above —
        // same convention, captured at creation time for a service-only
        // booking too.
        addedItems: dto.addedItems ?? {},
        totalAmount: grandTotal,
        balanceAmount: grandTotal,
        currency,
        status: BookingStatus.DRAFT,
        pdfIntro: `Dear ${dto.customerName ?? 'Guest'},\n\nThank you for choosing us. Please find your booking details for ${destination ?? 'your trip'} below.`,
        pdfOutro: 'We look forward to hosting you. Please reach out with any questions.',
        pdfDayOverrides: {},
        showCostingInPdf: !isBlock,
        notes: dto.notes ?? null,
        createdBy,
      });

    // A block booking is saved WITHOUT a booking ref number — it gets one the first
    // time it is amended after confirmation (see assignBookingNumberIfMissing).
    const saved = isBlock
      ? await this.bookingRepository.save(buildBooking(''))
      : await this.saveWithUniqueBookingNumber(buildBooking, dto.departureDate);

    // Render an initial PDF preview immediately so the office can review it.
    return this.regeneratePdfHtml(saved.id, currentUser);
  }

  // ── Shared: save with a fresh booking number, retrying on collision ────────
  // The booking number is derived from the current highest number for the
  // year; under rare concurrent creates two requests can compute the same
  // "next" number, which trips the unique constraint on booking_number and
  // otherwise surfaces to the office as a confusing 409. Retry a few times
  // with a freshly (re)computed number instead of failing the whole request.
  private async saveWithUniqueBookingNumber(
    buildBooking: (bookingNumber: string) => Booking,
    departureDate: string,
  ): Promise<Booking> {
    const MAX_ATTEMPTS = 5;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const bookingNumber = await this.generateNextBookingNumber(departureDate);
      try {
        return await this.bookingRepository.save(buildBooking(bookingNumber));
      } catch (err: any) {
        const isDuplicateBookingNumber =
          (err?.code === '23505' || err?.driverError?.code === '23505') &&
          `${err?.detail ?? err?.driverError?.detail ?? ''}`.includes('booking_number');
        if (isDuplicateBookingNumber && attempt < MAX_ATTEMPTS) continue;
        throw err;
      }
    }
    // Unreachable — the loop above always either returns or throws — but
    // keeps TypeScript happy about a guaranteed return value.
    throw new Error('Failed to generate a unique booking number');
  }

  async update(id: string, dto: UpdateBookingDto, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(id, currentUser);
    await this.assertCanEdit(booking, currentUser);
    this.assertNotLocked(booking);

    // Edit Logs: the booking exactly as it was before this save (a detached copy), compared after the save.
    const editLogBefore = editSnapshotOf(booking);

    // Capture the pre-edit costing as `originalCosting` the FIRST time this
    // booking is ever updated with a new costing snapshot — never again
    // after that. This is what makes the Edit page's "Original vs Updated"
    // comparison possible: originalCosting always stays the numbers as
    // first created, no matter how many edits/added-items follow. Older
    // bookings saved before this field existed are backfilled lazily here
    // too, from whatever costing they already had going into this edit.
    if (dto.costing && !booking.originalCosting) {
      booking.originalCosting = booking.costing ?? null;
    }

    // Whenever a fresh costing snapshot is sent but the caller didn't also
    // explicitly say what the new total should be, re-derive totalAmount
    // (and balanceAmount against whatever has already been paid) from it —
    // the same grandTotal-from-costing derivation booking creation already
    // does. Without this, `totalAmount` was frozen at whatever it was set
    // to when the booking was first created and silently went stale on
    // every later edit, even one that changed the currency, pax size, or
    // added/removed costing lines — e.g. the invoice still showing an old
    // $515 total after the booking's costing had already been corrected to
    // $606. A caller that DOES pass totalAmount explicitly (e.g. a manual
    // override) is left alone — Object.assign below still applies it.
    if (dto.costing && dto.totalAmount === undefined) {
      const currency = dto.currency ?? booking.currency;
      const totalsByCurrency =
        dto.costing.totalsByCurrency ??
        (dto.costing.lines ?? []).reduce<Record<string, number>>((acc: Record<string, number>, l: BookingCostingLineDto) => {
          acc[l.currency] = (acc[l.currency] ?? 0) + Number(l.total || 0);
          return acc;
        }, {});
      const grandTotal = totalsByCurrency[currency] ?? Object.values(totalsByCurrency)[0] ?? 0;
      dto.totalAmount = grandTotal;
      if (dto.balanceAmount === undefined) {
        const paidAmount = dto.paidAmount ?? booking.paidAmount ?? 0;
        dto.balanceAmount = Math.max(0, grandTotal - paidAmount);
      }
    }

    // ── Add / merge / reorder itinerary packages (Edit page) ────────────────
    // The Edit page sends itineraryIds (+ overlapWithPrevious) whenever the
    // office has added a package or changed the order of the packages
    // (first / middle / last). Assigning itineraryIds alone would leave
    // itinerarySnapshot pointing at the OLD arrangement, so the snapshot,
    // package metadata and title are rebuilt here from the source itineraries
    // — same combineBookingItineraryDays rulebook creation uses.
    let arrangementRebuilt = false;
    const {
      itineraryIds: newIds,
      overlapWithPrevious: newOverlaps,
      itinerarySnapshot: newSnapshot,
      packages: newPackages,
      ...restDto
    } = dto as any;

    // Lines (hotel / transport / flight / guide / permit) whose details this save edits in place — they go back to Pending.
    let updatedLines: UpdatedLine[] = [];

    if (Array.isArray(newSnapshot)) {
      // Never overwrite stored days with something that isn't a list of day objects.
      if (newSnapshot.some((d: any) => !d || typeof d !== 'object' || Array.isArray(d))) {
        throw new BadRequestException('itinerarySnapshot must be a list of day objects');
      }
      // ── Working day list (current Edit page) ──────────────────────────────
      // The office edits ONE plain list of days (merge / move / delete days,
      // add / remove items, add / reorder / remove whole itineraries — down to
      // none at all) and it is auto-saved as-is. The list is therefore stored
      // exactly as sent: nothing is rebuilt from the source itineraries here,
      // and an empty list / no itineraries is perfectly valid.
      if (Array.isArray(newIds)) {
        if (new Set(newIds).size !== newIds.length) {
          throw new BadRequestException('The same itinerary package cannot be added to a booking twice');
        }
        booking.itineraryIds = newIds;
        booking.itineraryId = newIds[0] ?? null;
      }
      if (Array.isArray(newPackages)) {
        booking.packages = newPackages;
        if (newPackages.length) {
          const titles = newPackages.map((p: any) => p?.title).filter(Boolean);
          const destinations = Array.from(
            new Set(newPackages.map((p: any) => p?.destination).filter((d: any): d is string => !!d)),
          );
          if (titles.length) booking.itineraryTitle = titles.join(' + ');
          if (destinations.length) booking.destination = destinations.join(', ') as any;
        }
      }

      const snapshotChanged = JSON.stringify(booking.itinerarySnapshot ?? []) !== JSON.stringify(newSnapshot);
      if (snapshotChanged) updatedLines = findUpdatedLines(booking.itinerarySnapshot, newSnapshot);
      booking.itinerarySnapshot = newSnapshot;
      // The snapshot already IS the final list, so nothing is hidden on top of it.
      booking.deletedDayNumbers = restDto.deletedDayNumbers ?? [];
      if (snapshotChanged) {
        // Day numbers / content changed, so anything keyed by the old numbering is stale.
        booking.pdfDayOverrides = {};
        booking.pdfBodyHtml = null; // rebuilt from the new snapshot; the office can re-edit in "Edit PDF"
        arrangementRebuilt = true;
      }
    } else if (Array.isArray(newIds) && newIds.length) {
      if (new Set(newIds).size !== newIds.length) {
        throw new BadRequestException('The same itinerary package cannot be added to a booking twice');
      }
      const currentIds: string[] = booking.itineraryIds?.length
        ? booking.itineraryIds
        : booking.itineraryId
          ? [booking.itineraryId]
          : [];
      if (!currentIds.length) {
        throw new BadRequestException('This booking has no itinerary packages (service-only booking) — there is nothing to merge or reorder');
      }
      const currentOverlaps = currentIds.map((_, i) => i > 0 && !!booking.packages?.[i]?.overlapsWithPrevious);
      const nextOverlaps = newIds.map((_: string, i: number) => i > 0 && !!(newOverlaps ?? [])[i]);
      const changed =
        newIds.length !== currentIds.length ||
        newIds.some((id: string, i: number) => id !== currentIds[i]) ||
        nextOverlaps.some((v: boolean, i: number) => v !== currentOverlaps[i]);

      if (changed) {
        const sources = await Promise.all(newIds.map((id: string) => this.itineraryService.findOne(id, currentUser)));

        // Only packages being ADDED must be Verified & Locked — packages
        // already on the booking were checked when it was created, and
        // re-ordering them must not be blocked by a later unlock.
        const unlockedNew = sources.filter((it) => !it.isLocked && !currentIds.includes(it.id));
        if (unlockedNew.length) {
          const names = unlockedNew.map((it) => `"${it.title}"`).join(', ');
          throw new BadRequestException(
            `${names} ${unlockedNew.length === 1 ? 'has' : 'have'} not been verified and locked yet. Ask an admin, sales manager or super admin to verify & lock ${unlockedNew.length === 1 ? 'it' : 'them'} before adding to a booking.`,
          );
        }

        const { days, packages } = combineBookingItineraryDays(sources, nextOverlaps);
        if (!days.length) {
          throw new BadRequestException('The selected packages have no days to book');
        }

        // Deleting days is permission-gated, same as on creation.
        if (restDto.deletedDayNumbers?.length && !(await this.itineraryService.canUserDeleteDay(currentUser))) {
          throw new ForbiddenException(
            'Only a super admin, admin or administrator can delete a day from a combined itinerary booking',
          );
        }

        const destinations = Array.from(new Set(sources.map((s) => s.destination).filter((d): d is string => !!d)));
        booking.itineraryId = newIds[0];
        booking.itineraryIds = newIds;
        booking.packages = packages;
        booking.itinerarySnapshot = days; // raw combined days — deletions live in deletedDayNumbers
        booking.itineraryTitle = sources.map((s) => s.title).join(' + ');
        booking.destination = (destinations.length ? destinations.join(', ') : booking.destination) as any;
        // Day numbers changed, so anything keyed by the old numbering is stale.
        booking.deletedDayNumbers = restDto.deletedDayNumbers ?? [];
        booking.addedItems = restDto.addedItems ?? {};
        booking.pdfDayOverrides = {};
        booking.pdfBodyHtml = null; // rebuilt from the new snapshot; the office can re-edit in "Edit PDF"
        arrangementRebuilt = true;
      }
    }

    // A booking's type is fixed at creation, and room-block counts only mean something on a block booking.
    delete (restDto as any).bookingType;
    if (booking.bookingType !== 'block') {
      delete (restDto as any).blockSingleRooms;
      delete (restDto as any).blockDoubleTwinRooms;
      delete (restDto as any).blockTourLeaderRooms;
    }

    // Who travels / who shares which room, before this save — compared afterwards to see whether every
    // booked service has to be confirmed again (see resetConfirmedStatusesAfterPaxChange).
    const paxRoomBefore = BookingsService.paxRoomSnapshot(booking);

    // Pax names sent as first name + last name are stored with the last name in capitals and the full name rebuilt from
    // them. A pax sent with only `paxName` (every booking saved before the split) is stored exactly as sent.
    if (Array.isArray((restDto as any).paxDetails)) {
      (restDto as any).paxDetails = (restDto as any).paxDetails.map((p: any) => ({ ...p, ...paxNameFields(p) }));
    }

    Object.assign(booking, restDto);
    const saved = await this.bookingRepository.save(booking);

    // Best effort: a failure to write the log never fails or undoes the save.
    await this.recordEditLog(saved.id, editLogBefore, editSnapshotOf(saved), currentUser);

    if (BookingsService.paxRoomChanged(paxRoomBefore, BookingsService.paxRoomSnapshot(saved))) {
      await this.resetConfirmedStatusesAfterPaxChange(saved, currentUser?.id ?? null);
    }
    if (updatedLines.length) {
      await this.markEditedLinesPending(saved, updatedLines, currentUser?.id ?? null);
    }
    return arrangementRebuilt ? this.regeneratePdfHtml(saved.id, currentUser) : saved;
  }

  /**
   * A line edited on the Edit page (a room, dates, a flight number …) has to be confirmed again, so ONLY that line
   * goes back to Pending — its Department Dashboard override and its Itinerary-table status row. Lines deliberately
   * Cancelled / Not available / Wait listed keep that. Best effort and AFTER the booking was saved: it never undoes
   * or fails the save. `booking` gets the refreshed lineStatuses so the response is already up to date.
   */
  private async markEditedLinesPending(booking: Booking, lines: UpdatedLine[], userId: string | null): Promise<void> {
    try {
      await this.bookingRepository.manager.transaction(async (em) => {
        const fresh = await em.findOne(Booking, { where: { id: booking.id }, lock: { mode: 'pessimistic_write' } });
        if (!fresh) return;

        const next = pendingOverridesForLines(fresh.lineStatuses, lines);
        if (next) {
          await em.update(Booking, { id: booking.id }, { lineStatuses: next });
          booking.lineStatuses = next;
        }

        const repo = em.getRepository(BookingSupplierStatus);
        const groups = new Map<string, UpdatedLine[]>();
        for (const l of lines) {
          if (!l.spec.supplierType) continue; // permits have no status rows
          const k = `${l.spec.supplierType}:${l.dayNumber}`;
          groups.set(k, [...(groups.get(k) ?? []), l]);
        }
        for (const group of groups.values()) {
          const { spec, dayNumber, oldItems } = group[0];
          const supplierType = spec.supplierType as unknown as SupplierType;
          const rows = await repo.find({
            where: { bookingId: booking.id, supplierType, dayNumber },
            order: { createdAt: 'ASC', id: 'ASC' },
          });
          if (!rows.length) continue;
          const aligned = alignRowsToItems(spec, oldItems, rows);
          for (const l of group) {
            const row = aligned[oldItems.indexOf(l.oldItem)];
            if (!row || row.status === SupplierBookingStatusValue.CANCELLED) continue;
            const fields = seedFieldsFor(spec, l.item);
            row.status = SupplierBookingStatusValue.PENDING;
            row.confirmedAt = null;
            row.updatedBy = userId ?? row.updatedBy;
            if (supplierType !== SupplierType.GUIDE) {
              row.supplierName = fields.supplierName;
              row.vendorId = fields.vendorId;
            }
            if (supplierType === SupplierType.HOTEL && fields.date) row.date = fields.date;
            await repo.save(row);
          }
        }
      });
    } catch (e: any) {
      this.logger.warn(`Could not set edited lines to Pending on ${booking.id}: ${e?.message ?? e}`);
    }
  }

  // ── Edit Logs ───────────────────────────────────────────────────────────────

  /**
   * Stores what one save of the Edit page changed (before → after). Nothing is stored when the save changed
   * nothing readable. Never throws: the booking is already saved at this point.
   */
  private async recordEditLog(
    bookingId: string,
    before: BookingEditSnapshot,
    after: BookingEditSnapshot,
    currentUser?: RequestUser,
  ): Promise<void> {
    try {
      const sections = buildEditLogSections(before, after);
      if (!sections.length) return;
      const manager = this.bookingRepository.manager;
      await manager.getRepository(BookingEditLog).insert({
        bookingId,
        headline: editLogHeadline(sections),
        sections,
        createdBy: currentUser?.id ?? null,
        createdByName: await this.editLogUserName(manager, currentUser),
      });
    } catch (e: any) {
      this.logger.warn(`Edit log for booking ${bookingId} could not be saved: ${e?.message ?? e}`);
    }
  }

  private async editLogUserName(manager: EntityManager, user?: RequestUser): Promise<string | null> {
    if (!user) return null;
    const direct = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    if (direct) return direct;
    try {
      const u = await manager.findOne(User, { where: { id: user.id } });
      const name = [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();
      if (name) return name;
    } catch { /* fall through to email */ }
    return user.email ?? null;
  }

  /** Edit Logs of a booking, newest first. Read-only; empty until the booking is first edited on the Edit page. */
  async editLogs(bookingId: string): Promise<EditLogEntry[]> {
    const rows = await this.bookingRepository.manager.getRepository(BookingEditLog).find({
      where: { bookingId },
      order: { createdAt: 'DESC' },
    });
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      createdByName: r.createdByName ?? null,
      headline: r.headline,
      sections: Array.isArray(r.sections) ? r.sections : [],
    }));
  }

  // ── Pax / room changes → every confirmed service goes back to Pending ───────

  /** Pax size, the ids of the travellers and which of them share which room type. Used to detect a pax change. */
  private static paxRoomSnapshot(b: Pick<Booking, 'paxSize' | 'paxDetails' | 'roomAssignments'>): {
    size: number;
    ids: string[];
    rooms: string[];
  } {
    return {
      size: Number(b.paxSize) || 0,
      ids: (b.paxDetails ?? []).map((p) => String(p?.id ?? '')).filter(Boolean).sort(),
      rooms: (b.roomAssignments ?? [])
        .filter((r) => (r?.paxIds ?? []).length > 0)
        .map((r) => JSON.stringify({ t: r.roomTypeId ?? r.roomTypeName ?? null, p: [...(r.paxIds ?? [])].map(String).sort() }))
        .sort(),
    };
  }

  /**
   * True when the group really changed: a different pax size, travellers added / removed, or different room sharing.
   * A booking that had no traveller list or no pax size yet is not "changed" just because one is filled in.
   * Correcting a traveller's details (spelling, passport …) is not a change either.
   */
  private static paxRoomChanged(
    a: { size: number; ids: string[]; rooms: string[] },
    b: { size: number; ids: string[]; rooms: string[] },
  ): boolean {
    if (a.size > 0 && a.size !== b.size) return true;
    if (a.ids.length > 0 && JSON.stringify(a.ids) !== JSON.stringify(b.ids)) return true;
    return JSON.stringify(a.rooms) !== JSON.stringify(b.rooms);
  }

  /**
   * After the pax size / travellers / room sharing of a booking changed, every booked service has to be confirmed
   * again — same rule as a trip-details amendment on a locked booking:
   *   • Hotel / Transport / Guide / Flight status rows that were Confirmed go back to Pending (Cancelled stays).
   *   • The per-line overrides of every hotel, transport, flight, guide and permit line become 'pending'
   *     (lines deliberately cancelled / not available / wait listed keep that).
   * Best effort and AFTER the booking was saved: it never undoes or fails the save. The `booking` object passed in
   * gets the refreshed lineStatuses so the response the page receives is already up to date.
   */
  private async resetConfirmedStatusesAfterPaxChange(booking: Booking, userId?: string | null): Promise<void> {
    try {
      await this.bookingRepository.manager.transaction(async (em) => {
        const fresh = await em.findOne(Booking, { where: { id: booking.id }, lock: { mode: 'pessimistic_write' } });
        if (!fresh) return;

        await em
          .createQueryBuilder()
          .update(BookingSupplierStatus)
          .set({ status: SupplierBookingStatusValue.PENDING, confirmedAt: null, updatedBy: userId ?? null })
          .where('booking_id = :bookingId AND status = :confirmed', {
            bookingId: booking.id,
            confirmed: SupplierBookingStatusValue.CONFIRMED,
          })
          .execute();

        const days = Array.isArray(fresh.itinerarySnapshot) ? fresh.itinerarySnapshot : [];
        const next = pendingOverridesForAllLines(fresh.lineStatuses, days);
        if (next) {
          await em.update(Booking, { id: booking.id }, { lineStatuses: next });
          booking.lineStatuses = next;
        }
      });
    } catch (e: any) {
      this.logger.warn(`Status reset failed after a pax change on ${booking.id}: ${e?.message ?? e}`);
    }
  }

  // ── Travellers / Rooms stat cards (booking page) ────────────────────────────

  /**
   * Who may change the Travellers / Rooms counts from the stat cards: everyone who may edit the booking
   * (creator, agent sales team, Super Admin / Admin / Sales Admin, an Operation member holding the booking)
   * PLUS anyone assigned to it — named on an open task of the booking, or in a department an open task is
   * routed to (see BookingOperationAccessService#isAssigned). Calls with no user context are allowed.
   *
   * EXCEPTION — manager roles ("Reservation Manager", "Sales Manager" …): a manager is NOT let in through a task
   * assignment, a department routing or an Operation task. Those paths made every manager of a department
   * that merely had an open task on a booking able to change other people's bookings. A manager can change
   * the counts only of a booking they created (or as a sales member of its agent), and, like before, when they
   * also hold an admin-tier / Sales Admin role.
   */
  private async canUpdateCounts(booking: Booking, user?: RequestUser | null): Promise<boolean> {
    if (!user) return true;
    if (hasBookingEditorRole(user.roles)) return true;
    if (booking.createdBy && booking.createdBy === user.id) return true;
    if (await this.agentTeamAccess.isTeamMember(booking, user)) return true;
    if (BookingsService.hasManagerRole(user)) return false;
    if (await this.operationAccess.canWork(booking.id, user)) return true;
    return this.operationAccess.isAssigned(booking.id, user);
  }

  /** Holds a manager role (matched on the normalised role name, like the task board's department-head rule). */
  private static hasManagerRole(user?: RequestUser | null): boolean {
    return (user?.roles ?? []).some((r) => normalizeRoleName(r).includes('manager'));
  }

  /** Lets the booking page know whether to show the pencil on the Travellers / Rooms cards. */
  async countsAccess(id: string, currentUser?: RequestUser): Promise<{ canUpdate: boolean }> {
    const booking = await this.findOne(id, currentUser);
    return { canUpdate: await this.canUpdateCounts(booking, currentUser) };
  }

  /**
   * Updates the number of travellers (adults / children) and — on a block booking — the rooms held, straight
   * from the booking page. Keeps the rest of the booking in step:
   *   • paxSize = adults + children, and the traveller list (paxDetails) grows with blank entries or shrinks by
   *     dropping trailing entries that have nothing typed in. A traveller who already has details is never
   *     dropped silently — the Edit page (which asks who goes) is the place for that.
   *   • travellers removed from the list also leave their rooms (roomAssignments).
   * A confirmed booking is locked for everyone (assertNotLocked) — it is changed through an amendment instead.
   * Pricing sheets and the invoice are worked out from paxSize, so they follow automatically; the stored
   * total is refreshed the next time the booking is saved from the Edit page.
   */
  async updateCounts(id: string, dto: UpdateBookingCountsDto, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(id, currentUser);
    if (!(await this.canUpdateCounts(booking, currentUser))) {
      throw new ForbiddenException(
        'Only the booking creator, a sales member of its agent, someone assigned to this booking (or their department) who is not a manager, a super admin, admin or sales admin can change these counts',
      );
    }
    this.assertNotLocked(booking);
    const paxRoomBefore = BookingsService.paxRoomSnapshot(booking);

    // ── Travellers ──
    if (dto.adultsCount !== undefined || dto.childrenCount !== undefined) {
      // Current split, worked out the same way the vendor emails do: paxSize is the total head count.
      const curChildren = Math.max(0, Number(booking.childrenCount) || 0);
      const curTotal = Math.max(Number(booking.paxSize) || 0, (Number(booking.adultsCount) || 0) + curChildren);
      const curAdults = Math.max(0, curTotal - curChildren);

      const adults = dto.adultsCount ?? Math.max(1, curAdults);
      const children = dto.childrenCount ?? curChildren;
      const total = adults + children;
      if (adults < 1 || total < 1) throw new BadRequestException('A booking needs at least one adult');

      const list: BookingPaxDetail[] = [...(booking.paxDetails ?? [])];
      // A list is only kept in step when the booking has one (block bookings usually have none until QT Generate).
      if (list.length > 0 && list.length !== total) {
        if (total > list.length) {
          const used = new Set(list.map((p) => p.id));
          while (list.length < total) {
            let n = list.length + 1;
            while (used.has(`pax-${n}`)) n++;
            const paxId = `pax-${n}`;
            used.add(paxId);
            list.push({
              id: paxId,
              label: String(list.length + 1),
              paxName: '',
              email: null,
              nationality: null,
              gender: '',
              dob: null,
              passportNo: null,
              passportExpiry: null,
              dietaryRestriction: null,
              maritalStatus: null,
              roomTypeId: null,
              roomTypeName: null,
            });
          }
        } else {
          const tail = list.slice(total);
          const filled = tail.filter((p) => BookingsService.paxHasDetails(p));
          if (filled.length) {
            throw new BadRequestException(
              `Traveller${filled.length > 1 ? 's' : ''} ${filled.map((p) => p.label).join(', ')} already ${filled.length > 1 ? 'have' : 'has'} details, so ${filled.length > 1 ? 'they' : 'this traveller'} cannot be dropped from here. Use Edit → Pax Size to choose exactly who is removed.`,
            );
          }
          list.length = total;
        }
        booking.paxDetails = list.map((p, i) => ({ ...p, label: String(i + 1) }));
        // Travellers that are gone leave their rooms too; a room with nobody left goes.
        const alive = new Set(booking.paxDetails.map((p) => p.id));
        booking.roomAssignments = (booking.roomAssignments ?? [])
          .map((r) => ({ ...r, paxIds: (r.paxIds ?? []).filter((x) => alive.has(x)) }))
          .filter((r) => r.paxIds.length > 0);
      }

      booking.adultsCount = adults;
      booking.childrenCount = children;
      booking.paxSize = total;
    }

    // ── Rooms (block bookings only) ──
    if (
      dto.blockSingleRooms !== undefined ||
      dto.blockDoubleTwinRooms !== undefined ||
      dto.blockTourLeaderRooms !== undefined
    ) {
      if (booking.bookingType !== 'block') {
        throw new BadRequestException('Room counts can only be changed on a block booking');
      }
      const single = dto.blockSingleRooms ?? booking.blockSingleRooms ?? 0;
      const doubleTwin = dto.blockDoubleTwinRooms ?? booking.blockDoubleTwinRooms ?? 0;
      const leader = dto.blockTourLeaderRooms ?? booking.blockTourLeaderRooms ?? 0;
      if (single + doubleTwin + leader < 1) {
        throw new BadRequestException('A block booking needs at least one single, double/twin or tour leader room');
      }
      booking.blockSingleRooms = single;
      booking.blockDoubleTwinRooms = doubleTwin;
      booking.blockTourLeaderRooms = leader;
    }

    const savedCounts = await this.bookingRepository.save(booking);
    // A different number of travellers → every confirmed hotel / transport / flight / guide / permit goes back to Pending.
    if (BookingsService.paxRoomChanged(paxRoomBefore, BookingsService.paxRoomSnapshot(savedCounts))) {
      await this.resetConfirmedStatusesAfterPaxChange(savedCounts, currentUser?.id ?? null);
    }
    return savedCounts;
  }

  /** True when anything beyond the blank defaults was entered for this traveller. */
  private static paxHasDetails(p: BookingPaxDetail): boolean {
    return !!(
      p.paxName?.trim() ||
      p.nationality?.trim() ||
      p.gender ||
      p.dob ||
      p.passportNo?.trim() ||
      p.passportExpiry ||
      p.dietaryRestriction?.trim() ||
      p.maritalStatus?.trim() ||
      p.email?.trim() ||
      p.flightDate ||
      p.flightTime ||
      p.flightNumber?.trim() ||
      p.departureFlightDate ||
      p.departureFlightTime ||
      p.departureFlightNumber?.trim() ||
      p.preNight?.stay ||
      p.postNight?.stay
    );
  }

  // ── One-click "accepted quotation" → confirmed booking ──────────────────────
  //
  // A booking is effectively a quotation up until the customer accepts it —
  // draft (not sent yet) or tentative (PDF sent, awaiting a reply). This
  // flips the status straight to CONFIRMED using data already on the
  // booking record, so the office never has to re-key anything the way a
  // brand-new booking form would require. From this point on the booking is
  // locked (see assertNotLocked). The Confirm button only enables once every
  // itinerary item is sorted — see getConfirmBlockers on the frontend.

  async unlockBooking(id: string, currentUser?: RequestUser): Promise<Booking> {
    // Super Admin only — Admin and Sales Admin may not unlock.
    if (!hasSuperAdminRole(currentUser?.roles)) {
      throw new ForbiddenException('Only the Super Admin can unlock a booking');
    }
    const booking = await this.findOne(id, currentUser);
    // Only "confirmed": the later statuses (partially / fully paid, in progress, completed) carry their own history.
    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException(`Only a confirmed booking can be unlocked — this one is "${booking.status}".`);
    }
    booking.status = BookingStatus.TENTATIVE;
    return this.bookingRepository.save(booking);
  }

  async confirmBooking(id: string, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(id, currentUser);
    // Confirming locks the booking, so it needs the same right as editing it:
    // the creator, Super Admin / Admin / Administrator, Sales Admin, or the Operation member the booking was handed to.
    await this.assertCanEdit(booking, currentUser);
    if (![BookingStatus.DRAFT, BookingStatus.TENTATIVE].includes(booking.status)) {
      throw new BadRequestException(
        `Booking is already "${booking.status}" — only a draft or tentative (sent) booking can be confirmed this way.`,
      );
    }
    booking.status = BookingStatus.CONFIRMED;
    const saved = await this.bookingRepository.save(booking);
    // Revenue is booked once the trip is over (see REVENUE_RECOGNITION). For a booking that is
    // confirmed after its return date this books it straight away; otherwise it does nothing and
    // the daily finance job picks the booking up later. Never blocks or fails the confirmation.
    try {
      await this.autoPosting.syncBookingRevenue(saved.id, (currentUser ?? null) as FinanceActor | null);
    } catch {
      /* syncBookingRevenue reports its own failures; confirmation must still succeed */
    }
    return saved;
  }

  // ── Step 3: office edits the itinerary PDF (text + images) before sending ─

  async updatePdfContent(id: string, dto: UpdateBookingPdfDto, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(id, currentUser);
    await this.assertOperationScope(booking, currentUser);
    this.assertNotLocked(booking);

    if (dto.pdfIntro !== undefined) booking.pdfIntro = dto.pdfIntro;
    if (dto.pdfOutro !== undefined) booking.pdfOutro = dto.pdfOutro;
    if (dto.showCostingInPdf !== undefined) booking.showCostingInPdf = dto.showCostingInPdf;
    if (dto.pdfDayOverrides !== undefined) {
      booking.pdfDayOverrides = { ...booking.pdfDayOverrides, ...dto.pdfDayOverrides };
    }
    if (dto.coverTitle !== undefined) booking.coverTitle = dto.coverTitle;
    if (dto.coverSubtitle !== undefined) booking.coverSubtitle = dto.coverSubtitle;
    if (dto.proposalFor !== undefined) booking.proposalFor = dto.proposalFor.trim() || null;
    if (dto.proposalValidity !== undefined) booking.proposalValidity = dto.proposalValidity.trim() || null;
    if (dto.pdfBodyHtml !== undefined) {
      booking.pdfBodyHtml = dto.pdfBodyHtml;
      if (dto.pdfVersionLevel) {
        booking.pdfSavedVersions = withSavedPdfVersion(booking.pdfSavedVersions, dto.pdfVersionLevel, dto.pdfBodyHtml);
      }
    }

    const saved = await this.bookingRepository.save(booking);
    return this.refreshLegacyPdfHtml(id, currentUser, saved);
  }

  // ── WYSIWYG "Edit PDF" page (CKEditor) ──────────────────────────────────────

  /**
   * Everything the PDF page needs in one call: the booking, its images, the body (the saved one, or — if the
   * office has not authored a body yet — one generated from the booking's current plan so the editor never
   * opens empty), and the cover fields. Same shape as the itinerary PDF page's document.
   */
  async getWysiwygDocument(bookingId: string, currentUser?: RequestUser) {
    const booking = await this.findOne(bookingId, currentUser);
    const images = await this.getImages(bookingId);
    return this.itineraryPdf.buildDocument(booking, images);
  }

  /** Regenerates the body from the booking's current plan at the chosen detail level. Nothing is saved. */
  async regenerateDefaultBody(
    bookingId: string,
    detailLevel: BookingBodyDetailLevel = 'full',
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    const booking = await this.findOne(bookingId, currentUser);
    const images = await this.getImages(bookingId);
    return this.itineraryPdf.buildBody(booking, images, detailLevel);
  }

  /**
   * "Generate with AI" — rephrases the editor's current body HTML. A pure transform of the posted HTML:
   * nothing is written to the booking, the office still has to Save.
   */
  async aiRephraseBody(
    bookingId: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone?: AiTone,
    mode?: AiRephraseMode,
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing
    await this.assertOperationScope(booking, currentUser);
    return { bodyHtml: await this.itineraryPdf.aiRephrase(bodyHtml, detailLevel, tone, mode) };
  }

  /** "Fill page gaps" — a pure transform of the posted days; nothing is read from or written to the booking. */
  async aiFillDayGaps(
    bookingId: string,
    dto: AiDayFillDto,
    currentUser?: RequestUser,
  ): Promise<{ days: { dayNumber: number; paragraphs: string[] }[] }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing
    await this.assertOperationScope(booking, currentUser);
    return { days: await this.itineraryPdf.aiFillDayGaps(dto) };
  }

  /** The prompt behind the Trip Summary route map, from the booking's current plan. Read-only. */
  async getRouteMapPrompt(bookingId: string, currentUser?: RequestUser): Promise<{ prompt: string }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing
    await this.assertOperationScope(booking, currentUser);
    return { prompt: await this.itineraryPdf.routeMapPrompt(booking) };
  }

  /** Draws a new route map from an edited prompt — a pure transform of the posted prompt; nothing is saved. */
  async generateRouteMap(bookingId: string, prompt: string, currentUser?: RequestUser): Promise<{ src: string }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing
    await this.assertOperationScope(booking, currentUser);
    return this.itineraryPdf.generateRouteMap(prompt);
  }

  /** Streaming twin of aiRephraseBody. */
  async aiRephraseBodyStream(
    bookingId: string,
    bodyHtml: string,
    detailLevel: BodyDetailLevel = 'full',
    tone?: AiTone,
    onChunk?: (delta: string) => void,
    mode?: AiRephraseMode,
    currentUser?: RequestUser,
  ): Promise<{ bodyHtml: string }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing
    await this.assertOperationScope(booking, currentUser);
    return { bodyHtml: await this.itineraryPdf.aiRephraseStream(bodyHtml, detailLevel, tone, onChunk, mode) };
  }

  /**
   * Stores an image for the PDF. Same slot rules as the itinerary PDF page (ItineraryService#addImage):
   *   dayNumber null  → the cover photo (one; a new upload replaces it)
   *   dayNumber > 0   → that day's photo (one per day; a new upload replaces it)
   *   dayNumber 0     → gallery photo, `slotIndex` = its 1-based slot (replaced on re-upload)
   *   dayNumber -1    → built-in section photo, `slotIndex` = its slot
   *   dayNumber -2    → header logo, `slotIndex` 1 = left, 2 = right
   * Returns the created row explicitly (`image`) as well as the full list, so callers never have to guess
   * which row was just uploaded from the list's sort order.
   */
  async addImage(
    bookingId: string,
    imageUrl: string,
    dayNumber: number | null,
    caption?: string,
    currentUser?: RequestUser,
    slotIndex?: number,
  ): Promise<{ image: BookingPdfImage; images: BookingPdfImage[] }> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing, 403s if not owner
    await this.assertOperationScope(booking, currentUser);
    this.assertNotLocked(booking);

    if (dayNumber === null) {
      const previous = await this.imageRepository.find({ where: { bookingId, dayNumber: IsNull() } });
      if (previous.length) await this.imageRepository.remove(previous);
    }

    if (dayNumber != null && dayNumber > 0) {
      const previous = await this.imageRepository.find({ where: { bookingId, dayNumber } });
      if (previous.length) await this.imageRepository.remove(previous);
    }

    let image: BookingPdfImage;
    if ((dayNumber === 0 || dayNumber === -1 || dayNumber === -2) && slotIndex != null) {
      const previous = await this.imageRepository.find({ where: { bookingId, dayNumber, sortOrder: slotIndex } });
      if (previous.length) await this.imageRepository.remove(previous);
      image = await this.imageRepository.save(
        this.imageRepository.create({ bookingId, dayNumber, imageUrl, caption: caption ?? null, sortOrder: slotIndex }),
      );
    } else {
      const count = await this.imageRepository.count({ where: { bookingId } });
      image = await this.imageRepository.save(
        this.imageRepository.create({ bookingId, dayNumber, imageUrl, caption: caption ?? null, sortOrder: count }),
      );
    }

    await this.refreshLegacyPdfHtml(bookingId, currentUser);
    return { image, images: await this.getImages(bookingId) };
  }

  async removeImage(bookingId: string, imageId: string, currentUser?: RequestUser): Promise<BookingPdfImage[]> {
    const booking = await this.findOne(bookingId, currentUser); // 404s if missing, 403s if not owner
    await this.assertOperationScope(booking, currentUser);
    this.assertNotLocked(booking);
    const image = await this.imageRepository.findOne({ where: { id: imageId, bookingId } });
    if (!image) throw new NotFoundException('Image not found on this booking');
    await this.imageRepository.remove(image);
    await this.refreshLegacyPdfHtml(bookingId, currentUser);
    return this.getImages(bookingId);
  }

  async listImages(bookingId: string, currentUser?: RequestUser) {
    await this.findOne(bookingId, currentUser);
    return this.getImages(bookingId);
  }

  // ── PDF rendering ───────────────────────────────────────────────────────────

  async regeneratePdfHtml(bookingId: string, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(bookingId, currentUser);
    const images = await this.getImages(bookingId);
    booking.pdfHtml = this.pdfService.buildHtml(booking, images);
    booking.pdfGeneratedAt = new Date();
    return this.bookingRepository.save(booking);
  }

  /**
   * Refreshes the old cached HTML (booking.pdfHtml) after a save / upload. That cache only feeds the legacy
   * renderer, which the new PDF page no longer depends on — so a failure here must never fail the Save or
   * the upload that triggered it. Returns the refreshed booking, or `fallback` when the refresh failed.
   */
  private async refreshLegacyPdfHtml(bookingId: string, currentUser?: RequestUser, fallback?: Booking): Promise<Booking> {
    try {
      return await this.regeneratePdfHtml(bookingId, currentUser);
    } catch (err) {
      this.logger.warn(`Legacy PDF html refresh failed for booking ${bookingId}: ${(err as Error)?.message ?? err}`);
      return fallback ?? (await this.findOne(bookingId, currentUser));
    }
  }

  async getPdfPreviewHtml(bookingId: string, currentUser?: RequestUser): Promise<string> {
    const booking = await this.findOne(bookingId, currentUser);
    if (!booking.pdfHtml) {
      const regenerated = await this.regeneratePdfHtml(bookingId, currentUser);
      return regenerated.pdfHtml!;
    }
    return booking.pdfHtml;
  }

  /**
   * @param overrides Live (possibly unsaved) editor content from the PDF page's POST :id/pdf/live. Used for this
   * render only — never written back. Omitted by every other caller (GET :id/pdf, the bookings list, the agent
   * email), which keeps their "render what is saved" behaviour.
   *
   * A booking with a saved body (or live content) goes through the new engine — the same one as the itinerary
   * PDF page — so a body authored on the PDF page looks identical in every download and e-mail. A booking that
   * never had a body saved keeps the legacy renderer exactly as before.
   */
  async getPdfBuffer(bookingId: string, currentUser?: RequestUser, overrides?: BookingPdfOverrides): Promise<Buffer> {
    const booking = await this.findOne(bookingId, currentUser);

    if (booking.pdfBodyHtml || overrides?.pdfBodyHtml !== undefined) {
      const images = await this.getImages(bookingId);
      return this.itineraryPdf.renderPdf(booking, images, overrides);
    }

    const html = await this.getPdfPreviewHtml(bookingId, currentUser);
    return this.pdfService.renderPdfBuffer(html);
  }

  // ── Step 4: send the finished itinerary PDF to the customer by email ──────

  async sendEmail(bookingId: string, dto: SendBookingEmailDto, currentUser?: RequestUser): Promise<Booking> {
    const booking = await this.findOne(bookingId, currentUser);
    await this.assertOperationScope(booking, currentUser);
    if (!dto.toEmails?.length) {
      throw new BadRequestException('At least one recipient email is required');
    }

    // Send AS the office user who clicked "Send Email" — see
    // ItineraryService#sendPlanEmail's identical treatment and
    // UserGmailCredential's doc comment for why. Checked up front, before
    // the (comparatively expensive) PDF render below, so a user who hasn't
    // connected Gmail yet gets a fast, clear error instead of waiting on a
    // render that was always going to fail at the send step anyway.
    const senderCredential = currentUser?.id
      ? await this.gmailCredentialService.getCredentialForSend(currentUser.id)
      : null;
    // No personal Gmail connected? The email goes out through the shared company mailbox instead, with this
    // user's name and Reply-To (see sharedSenderIdentity) — it is no longer blocked.

    // Render the booking's own PDF (same pipeline as the "Download PDF"
    // button — see getPdfBuffer above), not the primary itinerary's live
    // PDF: a booking can be created from several combined costing packages
    // (see createFromItinerary), so `booking.itineraryId` only ever points
    // at the *first* one and would silently drop every other package from
    // the emailed document. Rendering off the booking itself always matches
    // exactly what the office reviewed/edited in the "Edit PDF" tab and what
    // "Download PDF" produces, for both single- and multi-package bookings.
    const pdfBuffer = await this.getPdfBuffer(bookingId, currentUser);
    const subject = dto.subject ?? `Your Itinerary: ${booking.itineraryTitle}${booking.bookingNumber ? ` (${booking.bookingNumber})` : ''}`;
    const baseBodyHtml = `
      <p>${(dto.message ?? `Dear ${booking.customerName ?? 'Guest'},<br/>Please find attached your itinerary for ${booking.destination ?? 'your trip'}.`).replace(/\n/g, '<br/>')}</p>
    `;
    // Optional: add the sender's saved signature image (Profile → Email Signature). null = send as before.
    const signature = await this.signatureService.prepareForSend(currentUser?.id, dto.includeSignature);
    const bodyHtml = signature ? signature.appendTo(baseBodyHtml) : baseBodyHtml;

    const pdfFilename = `${booking.bookingNumber || 'block-booking'}-itinerary.pdf`;
    const logBase = {
      sourceType: 'booking_customer',
      bookingId: booking.id,
      department: 'customer',
      sourceTitle: `${booking.bookingNumber || 'Booking'} · ${booking.customerName ?? 'Customer'} · Itinerary PDF`,
      design: 'classic',
      to: dto.toEmails,
      cc: dto.ccEmails ?? [],
      subject,
      bodyHtml: signature ? signature.forLog(bodyHtml) : bodyHtml,
      attachmentFilename: pdfFilename,
      attachments: [{ filename: pdfFilename, content: pdfBuffer, contentType: 'application/pdf' }],
      sentByUserId: currentUser?.id ?? null,
      sentByName: [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') || null,
      recipientType: 'b2c_customer' as const,
      recipientName: booking.customerName ?? null,
      customerId: booking.customerId ?? null,
      leadId: booking.leadId ?? null,
    };

    try {
      await this.mailService.send({
        to: dto.toEmails,
        cc: dto.ccEmails,
        subject,
        html: bodyHtml,
        attachments: [
          {
            filename: pdfFilename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
          ...(signature ? [signature.attachment] : []),
        ],
        senderOverride: senderCredential ?? undefined,
        ...sharedSenderIdentity(currentUser, !!senderCredential),
      });
    } catch (err: any) {
      await this.emailLogService
        .record({ ...logBase, status: EmailLogStatus.FAILED, errorMessage: err?.message ?? 'Failed to send email' })
        .catch(() => null);
      throw err;
    }
    await this.emailLogService.record({ ...logBase, status: EmailLogStatus.SENT }).catch(() => null);

    booking.pdfSentAt = new Date();
    booking.pdfSentTo = dto.toEmails;
    booking.pdfSendCount = (booking.pdfSendCount ?? 0) + 1;
    if (booking.status === BookingStatus.DRAFT) booking.status = BookingStatus.TENTATIVE;

    const saved = await this.bookingRepository.save(booking);

    // Unified activity trail (CRM funnel Phase 2) — same treatment as
    // ItineraryService#sendPlanEmail: log this send onto the linked
    // lead/customer's timeline automatically. Best-effort/non-fatal since
    // the email has already been sent and the booking already saved above.
    if (booking.leadId || booking.customerId) {
      try {
        await this.communicationsService.logEmail({
          customerId: booking.customerId ?? undefined,
          leadId: booking.leadId ?? undefined,
          subject,
          message: `Itinerary PDF sent to ${dto.toEmails.join(', ')} (${booking.bookingNumber}).`,
          sentBy: currentUser?.id ?? null,
        });
      } catch { /* CRM activity logging is best-effort */ }
    }

    return saved;
  }
}
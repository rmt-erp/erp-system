import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Not, Repository } from 'typeorm';
import { User, hasSuperAdminRole } from '@app/auth';
import { Brand, Company } from '@app/settings';
import { NotificationService } from '@app/notification';
import { ExtraSale, ExtraSalePax } from '../entities/extra-sales.entity';
import { CreateExtraSaleDto } from '../dto/create-extra-sale.dto';
import { Booking, BookingPaxDetail, BookingStatus } from '../entities/booking.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus, isOpenTaskStatus } from '../entities/booking-task.entity';
import { Itinerary } from '../../itinerary/entities/itinerary.entity';
import { Agent, GuideStaffMember } from '../../inventory/entities/inventory.entity';
import { BookingSupplierStatusService } from './booking-supplier-status.service';
import { SupplierType, SupplierBookingStatusValue } from '../entities/booking-supplier-status.entity';
import { paxNameFields } from '../utils/pax-name.util';
import { sendTaskAssignmentEmails } from '../../shared/task-assignment-email';

export interface ExtraSaleListQuery {
  search?: string;
  year?: number;
  /** 'approved' | 'pending' | 'declined' | 'all'. Anything else (or nothing) = 'all', which hides declined extra sales. */
  status?: string;
  page?: number;
  limit?: number;
}

/** One booking in the QT-number search dropdown. */
export interface ExtraSaleBookingHit {
  id: string;
  bookingNumber: string;
  fileName: string | null;
  agentName: string | null;
  customerName: string | null;
  departureDate: string | null;
  returnDate: string | null;
}

/** Everything the form pulls from a booking once its QT number is selected. */
export interface ExtraSaleBookingDetail extends ExtraSaleBookingHit {
  paxSize: number;
  pax: { id: string; label: string; name: string }[];
  /** True when the booking's itinerary includes a tour leader. */
  hasTourLeader: boolean;
  /** The person assigned as tour leader ('' when the booking has a leader but nobody is assigned yet). */
  tourLeaderName: string;
  /** Every person assigned as a tour leader on the booking (the form lets the user pick one). Empty when nobody is assigned. */
  tourLeaderNames: string[];
  /** Every guide / tour leader assigned on the booking, any role (the Group / tour leader dropdown lists these for a QT). */
  guideNames: string[];
  /** The company the booking's agent belongs to (the agent's "Invoicing Company"), or null. */
  agentCompanyId: string | null;
  agentCompanyName: string | null;
  /** The Company dropdown choices of that company: the company itself, then its active brands. */
  agentBrandIds: string[];
  /** The choice the form selects: the company itself (or the brand with the same name). */
  agentBrandId: string | null;
  /** The agent's "Invoicing Company" exactly as stored on the agent (company legal name or brand name), or null. */
  agentInvoicingCompany: string | null;
  /** The agent's payment terms, or null. */
  agentPaymentTerms: string | null;
  /** Every guide on the booking (leaders first) with the contact / PAN / bank details kept in Inventory → Guide Staff. */
  guidePeople: BookingGuidePerson[];
}

/** One guide / tour leader / assistant guide on a booking, with the details the Budget sheet needs. */
export interface BookingGuidePerson {
  name: string;
  /** Assistant guides are listed apart from the CEO / leader / guide drop-down. */
  isAssistant: boolean;
  phone: string;
  panNo: string;
  /** "Bank name, A/C no: …, Branch: …" — empty when the guide has no bank details saved. */
  bankDetails: string;
}

/** "2026-01-03" from a `date` column, whether the driver hands back a string or a Date. */
function ymd(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v));
  return m ? m[1] : null;
}

/** `iso` (yyyy-MM-dd) plus `n` whole days, with no time-zone drift. */
function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Where an extra sale opens (see ExtraSalesService#open). */
export interface ExtraSaleOpenTarget {
  /** The booking whose page to open: the linked QT booking, or the extra sale's own companion booking. */
  bookingId: string;
  /** True when the extra sale has no QT booking — its own companion booking IS the page. */
  standalone: boolean;
  /** The companion booking that holds the extra sale's itinerary. */
  extraBookingId: string;
}

/**
 * The task sent to the Super Admin(s) for every new extra sale starts with this text. The front end recognises the task by it
 * (frontend/src/lib/extra-sale-verification.ts) and shows its "Proceed to verify" button — keep the two in step.
 */
export const EXTRA_SALE_VERIFY_TASK_PREFIX = 'Verification approval required';
const VERIFY_NOTIFICATION_TYPE = 'booking_task_extra_sale_verify';
const VERIFIED_NOTIFICATION_TYPE = 'booking_task_extra_sale_verified';
const DECLINED_NOTIFICATION_TYPE = 'booking_task_extra_sale_declined';
/** Sent to the Sales department when the Super Admin approves a new extra sale (see `notifySalesDepartment`). */
const SALES_APPROVED_NOTIFICATION_TYPE = 'extra_sale_approved';

/** "USD 1,250.00" */
const fmtMoney = (n: number | string | null | undefined, currency: string): string =>
  `${currency} ${Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Same loose match as `isSalesDepartment` in the front end (hooks/use-is-sales.ts) — keep the two in step. */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/**
 * Extra Sales (nav → Extra Sales).
 * Phase 1: list. Phase 2: lookups for the Create form. Phase 4: saving an extra sale with its EX number
 * (027EX0001, 027EX0002, …).
 */
@Injectable()
export class ExtraSalesService {
  private readonly logger = new Logger(ExtraSalesService.name);

  constructor(
    @InjectRepository(ExtraSale)
    private readonly repo: Repository<ExtraSale>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(GuideStaffMember)
    private readonly guideRepo: Repository<GuideStaffMember>,
    @InjectRepository(Itinerary)
    private readonly itineraryRepo: Repository<Itinerary>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly supplierStatus: BookingSupplierStatusService,
    private readonly notificationService: NotificationService,
  ) {}

  async list(query: ExtraSaleListQuery) {
    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(200, Math.max(1, Math.floor(Number(query.limit)) || 25));

    const qb = this.repo.createQueryBuilder('x');

    const search = (query.search ?? '').trim();
    if (search) {
      qb.andWhere(
        `(x.exNumber ILIKE :q OR x.qtNumber ILIKE :q OR x.fileNumber ILIKE :q OR x.paxGroupName ILIKE :q
          OR x.agentName ILIKE :q OR x.companyName ILIKE :q OR x.tourLeader ILIKE :q)`,
        { q: `%${search}%` },
      );
    }
    const year = Math.floor(Number(query.year));
    if (Number.isFinite(year) && year > 0) qb.andWhere('x.year = :year', { year });

    // Status filter. Declined extra sales never show in the main list: they only appear under the "Declined" filter.
    const status = (query.status ?? '').trim().toLowerCase();
    if (status === 'approved' || status === 'pending' || status === 'declined') {
      qb.andWhere('x.approvalStatus = :status', { status });
    } else {
      qb.andWhere(`x.approvalStatus <> 'declined'`);
    }

    qb.orderBy('x.createdAt', 'DESC').addOrderBy('x.exNumber', 'DESC').skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  /** Years that have at least one extra sale (newest first) — fills the Year filter. */
  async years(): Promise<number[]> {
    const rows = await this.repo
      .createQueryBuilder('x')
      .select('DISTINCT x.year', 'year')
      .orderBy('x.year', 'DESC')
      .getRawMany<{ year: number }>();
    return rows.map((r) => Number(r.year));
  }

  // ── Create (Phase 4) ───────────────────────────────────────────────────────

  /** Only the Sales department and the Super Admin may create an extra sale (the UI hides the button too). */
  private async assertMayCreate(user: { id?: string; roles?: string[] } | null | undefined): Promise<void> {
    if (hasSuperAdminRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (!isSalesDepartment(dbUser?.department ?? null)) {
      throw new ForbiddenException('Only the Sales department and the Super Admin can create extra sales');
    }
  }

  /**
   * Saves an extra sale and gives it the next EX number of its year: `027EX0001` = last 3 digits of the year + EX +
   * a 4-digit sequence that restarts every year — the same scheme as the QT numbers.
   *
   * Everything that can be worked out on the server IS: when a booking is chosen its QT number, file, agent, tour
   * leader and pax come from the booking, and the pax count and total are calculated here, so a tampered request
   * cannot save a wrong total.
   */
  async create(dto: CreateExtraSaleDto, user: { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined): Promise<ExtraSale> {
    await this.assertMayCreate(user);

    const brand = await this.companyChoice(dto.brandId);
    if (!brand || !brand.isActive) throw new BadRequestException('Choose an active company');

    let qtNumber: string | null = null;
    let fileNumber = (dto.fileNumber ?? '').trim() || null;
    let agentName = (dto.agentName ?? '').trim() || null;
    let tourLeader = (dto.tourLeader ?? '').trim() || 'None';
    let paxCount: number | null = dto.paxCount ?? null;
    let paxList: ExtraSalePax[];
    let served: number;

    if (dto.bookingId) {
      const booking = await this.bookingDetail(dto.bookingId);
      if (!booking) throw new NotFoundException('Booking not found');
      qtNumber = booking.bookingNumber;
      fileNumber = booking.fileName ?? fileNumber;
      agentName = booking.agentName ?? agentName;
      // The tour leader is pre-filled from the booking but stays editable: whatever the user chose is kept. Only when
      // nothing was sent does it fall back to the booking's first tour leader (or None).
      if (!(dto.tourLeader ?? '').trim()) {
        if (!booking.hasTourLeader) {
          tourLeader = 'None';
        } else {
          const allowed = booking.tourLeaderNames.length ? booking.tourLeaderNames : ['Tour Leader'];
          tourLeader = allowed[0];
        }
      }
      paxCount = booking.paxSize > 0 ? booking.paxSize : null;
      if (booking.pax.length > 0) {
        const wanted = new Set(dto.selectedPaxIds ?? []);
        const chosen = booking.pax.filter((p) => wanted.has(p.id));
        if (chosen.length === 0) throw new BadRequestException('Select at least one pax for this service');
        paxList = chosen.map((p) => ({ id: p.id, label: p.label, name: p.name }));
        served = chosen.length;
      } else {
        paxList = [];
        served = Math.max(1, booking.paxSize || 1);
      }
    } else {
      if (!agentName) throw new BadRequestException('Choose RMT or FIT as the agent');
      const forms = Array.isArray(dto.paxList) ? dto.paxList : [];
      if (forms.length === 0) throw new BadRequestException('Add the pax details');
      paxList = forms.map((p, i) => {
        const name = String((p as any)?.paxName ?? '').trim();
        if (!name) throw new BadRequestException(`Pax ${i + 1}: first name is required`);
        return { ...(p as object), name } as ExtraSalePax;
      });
      served = paxList.length;
      paxCount = paxCount ?? served;
    }

    const price = Math.round(Number(dto.price) * 100) / 100;
    const perPerson = dto.priceBasis === 'per_person';
    const total = Math.round((perPerson ? price * served : price) * 100) / 100;
    if (perPerson) paxList = paxList.map((p) => ({ ...p, price }));

    const createdByName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null;
    const yearPrefix = String(dto.year % 1000).padStart(3, '0');

    // The EX number is "highest used + 1" for the year. The year's advisory lock makes two people saving at the same
    // moment queue up instead of both reading the same highest number; the UNIQUE constraint is the safety net.
    const created = await this.repo.manager.transaction(async (em) => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`extra_sales_ex_${dto.year}`]);
      const prefix = `${yearPrefix}EX`;
      const row = await em
        .getRepository(ExtraSale)
        .createQueryBuilder('x')
        .withDeleted()
        .select(`MAX(CAST(SUBSTRING(x.exNumber FROM ${prefix.length + 1}) AS BIGINT))`, 'maxSeq')
        .where('x.exNumber ~ :pattern', { pattern: `^${prefix}[0-9]{1,15}$` })
        .getRawOne();
      const parsed = row?.maxSeq != null ? Number(row.maxSeq) : NaN;
      const nextSeq = Number.isNaN(parsed) ? 1 : parsed + 1;
      const exNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

      const entity = em.getRepository(ExtraSale).create({
        exNumber,
        year: dto.year,
        bookingId: dto.bookingId ?? null,
        qtNumber,
        brandId: brand.id,
        companyName: brand.name,
        serviceDate: dto.serviceDate,
        paxGroupName: dto.paxGroupName.trim(),
        fileNumber,
        agentName,
        tourLeader,
        paxCount,
        serviceItems: dto.serviceItems as any,
        serviceDays: Array.isArray(dto.serviceDays) ? (dto.serviceDays as any[]) : [],
        priceBasis: dto.priceBasis,
        currency: dto.currency,
        unitPrice: price,
        totalAmount: total,
        paxList,
        review: (dto.review ?? '').trim() || null,
        paymentCollectionBy: (dto.paymentCollectionBy ?? '').trim() || null,
        allowancePayable: (dto.allowancePayable ?? '').trim() || null,
        allowancePaidDate: dto.allowancePaidDate ?? null,
        commissionPayable: dto.commissionPayable ?? null,
        commissionPayableDate: dto.commissionPayableDate ?? null,
        commissionTourLeader: (dto.commissionTourLeader ?? '').trim() || null,
        status: 'booked',
        // Every new extra sale waits for the Super Admin's approval (see requestVerification / verify / decline).
        approvalStatus: 'pending',
        isVerified: false,
        createdBy: user?.id ?? null,
        createdByName,
      });
      const saved = await em.getRepository(ExtraSale).save(entity);
      // The companion booking that gives this extra sale its itinerary page. Created in the same transaction, so an
      // extra sale never exists without it (and a failure here rolls the whole save back — no half-saved sale).
      const companion = await this.createCompanionBooking(em, saved, saved.bookingId ? null : (user?.id ?? null));
      saved.extraBookingId = companion.id;
      return em.getRepository(ExtraSale).save(saved);
    });

    // The extra sale is saved. Asking the Super Admin to verify it is best-effort: a problem here is logged and never
    // fails (or rolls back) the save the user just made.
    await this.requestVerification(created, user);
    return created;
  }

  /**
   * What was picked in the form's Company dropdown: a brand, or a legal company itself (Settings → Company / Brands).
   * The two share the dropdown, so the id sent as `brandId` may be either one. A company has no on/off switch, so it
   * always counts as active.
   */
  async companyChoice(id: string): Promise<{ id: string; name: string; isActive: boolean } | null> {
    const brand = await this.brandRepo.findOne({ where: { id } });
    if (brand) return { id: brand.id, name: brand.name, isActive: brand.isActive };
    const company = await this.companyRepo.findOne({ where: { id } });
    return company ? { id: company.id, name: company.legalName, isActive: true } : null;
  }

  /**
   * The Company dropdown's choices: every legal company itself plus every active brand, each company listed first in
   * its own group. A company that has a brand of the same name is listed once (as that brand).
   */
  private companyChoices(companies: Company[], brands: Brand[]) {
    const key = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
    const legalName = new Map(companies.map((c) => [c.id, c.legalName]));
    const choices = brands.map((b) => ({ id: b.id, name: b.name, companyId: b.companyId, companyName: legalName.get(b.companyId) ?? null }));
    for (const c of companies) {
      if (!key(c.legalName)) continue;
      if (brands.some((b) => b.companyId === c.id && key(b.name) === key(c.legalName))) continue;
      choices.push({ id: c.id, name: c.legalName, companyId: c.id, companyName: c.legalName });
    }
    const isCompanyItself = (x: { name: string; companyName: string | null }) => (key(x.name) === key(x.companyName) ? 0 : 1);
    return choices.sort(
      (a, b) =>
        (a.companyName ?? '').localeCompare(b.companyName ?? '') ||
        isCompanyItself(a) - isCompanyItself(b) ||
        a.name.localeCompare(b.name),
    );
  }

  // ── Verification (Super Admin) ─────────────────────────────────────────────

  /** Every active user holding the Super Admin role (role name matched the same loose way as `isSuperAdminRole`). */
  private async findSuperAdmins(): Promise<User[]> {
    return this.userRepo
      .createQueryBuilder('u')
      .innerJoin('u.userRoles', 'ur')
      .innerJoin('ur.role', 'r')
      .where('u.isActive = :active', { active: true })
      .andWhere(`LOWER(REGEXP_REPLACE(r.name, '[^a-zA-Z0-9]', '', 'g')) = :key`, { key: 'superadmin' })
      .getMany();
  }

  /** Every active user whose department is Sales (same loose "contains sales" match as `isSalesDepartment`). */
  private async findSalesDepartmentUsers(): Promise<User[]> {
    const key = (column: string) => `LOWER(REGEXP_REPLACE(${column}, '[^a-zA-Z0-9]', '', 'g'))`;
    return this.userRepo
      .createQueryBuilder('u')
      .innerJoin('u.department', 'd')
      .where('u.isActive = :active', { active: true })
      .andWhere(`(${key('d.name')} LIKE :sales OR ${key('d.code')} LIKE :sales)`, { sales: '%sales%' })
      .getMany();
  }

  /**
   * Tells the Sales department about a newly approved extra sale (in-app notification to each Sales user). Whoever created
   * the extra sale already gets their own "was verified" notification and the approver knows, so neither gets this one.
   * Best-effort: never throws, the approval itself is already saved.
   */
  private async notifySalesDepartment(sale: ExtraSale, approverId: string | null | undefined): Promise<void> {
    try {
      const skip = new Set([sale.createdBy, approverId].filter((v): v is string => !!v));
      const recipients = (await this.findSalesDepartmentUsers()).filter((u) => !skip.has(u.id));
      if (recipients.length === 0) return;
      const message = [
        sale.paxGroupName,
        fmtMoney(sale.totalAmount, sale.currency),
        sale.createdByName ? `Created by ${sale.createdByName}` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      await Promise.allSettled(
        recipients.map((u) =>
          this.notificationService.notifyUser({
            userId: u.id,
            type: SALES_APPROVED_NOTIFICATION_TYPE,
            title: `New extra sale ${sale.exNumber} approved`,
            message,
            link: '/extra-sales',
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`sales-department notification of ${sale.exNumber} failed: ${(err as Error)?.message}`);
    }
  }

  /** The text of the verification task: what the Super Admin is asked to check, with the details of the sale. */
  private verificationDescription(sale: ExtraSale): string {
    const services = (sale.serviceItems ?? []).map((i) => i?.name).filter(Boolean).join(', ');
    const lines: [string, string | null | undefined][] = [
      ['QT No', sale.qtNumber],
      ['Company', sale.companyName],
      ['Service date', sale.serviceDate ? String(sale.serviceDate).slice(0, 10) : null],
      ['Pax / group', sale.paxGroupName],
      ['File', sale.fileNumber],
      ['Agent', sale.agentName],
      ['Group / tour leader', sale.tourLeader],
      ['Pax', sale.paxList?.length ? String(sale.paxList.length) : sale.paxCount != null ? String(sale.paxCount) : null],
      ['Services', services],
      [
        'Price',
        `${fmtMoney(sale.unitPrice, sale.currency)} ${sale.priceBasis === 'per_person' ? 'per person' : 'total'} — total ${fmtMoney(sale.totalAmount, sale.currency)}`,
      ],
      ['Payment collection by', sale.paymentCollectionBy],
      ['Commission payable', sale.commissionPayable != null ? fmtMoney(sale.commissionPayable, sale.currency) : null],
      ['Commission payable TL', sale.commissionTourLeader],
      ['Review note', sale.review],
      ['Created by', sale.createdByName],
    ];
    const body = lines.filter(([, v]) => v && String(v).trim()).map(([k, v]) => `${k}: ${String(v).trim()}`);
    return [
      `Verification approval required for extra sale ${sale.exNumber} and its details.`,
      '',
      ...body,
      '',
      'Use “Proceed to verify” to open the extra sale with all its details, check them, and press “Approve” or “Decline” on the last step.',
    ].join('\n');
  }

  /**
   * Sends the Super Admin(s) a TASK (“Verification approval required …”) and an in-app notification for a new extra
   * sale. The task is kept on the extra sale's own companion booking; the notification opens the verification form
   * straight away. Never throws.
   */
  private async requestVerification(
    sale: ExtraSale,
    user: { id?: string; firstName?: string; lastName?: string; email?: string } | null | undefined,
  ): Promise<void> {
    try {
      const admins = await this.findSuperAdmins();
      if (admins.length === 0) {
        this.logger.warn(`No active Super Admin found — extra sale ${sale.exNumber} was not sent for verification.`);
        return;
      }
      if (!sale.extraBookingId) {
        this.logger.warn(`Extra sale ${sale.exNumber} has no companion booking — verification task not created.`);
        return;
      }

      const name = (u: { firstName?: string | null; lastName?: string | null; email?: string | null }) =>
        [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || 'Super Admin';
      const assignees = admins.map((a) => ({ id: a.id, name: name(a), email: a.email ?? null }));
      const description = this.verificationDescription(sale);

      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const task = await taskRepo.save(
        taskRepo.create({
          bookingId: sale.extraBookingId,
          title: `${EXTRA_SALE_VERIFY_TASK_PREFIX}: extra sale ${sale.exNumber}`,
          description,
          status: BookingTaskStatus.TODO,
          priority: BookingTaskPriority.HIGH,
          dueDate: null,
          departmentIds: [],
          departmentNames: [],
          assignees,
          assigneeId: assignees[0].id,
          assigneeName: assignees[0].name,
          assigneeEmail: assignees[0].email,
          authorId: user?.id ?? null,
          authorName: sale.createdByName,
          authorEmail: user?.email ?? null,
        }),
      );
      await this.repo.update(sale.id, { verificationTaskId: task.id });
      sale.verificationTaskId = task.id;

      const link = `/extra-sales/new?verifyBooking=${sale.extraBookingId}`;
      const message = [sale.createdByName, sale.paxGroupName, fmtMoney(sale.totalAmount, sale.currency)].filter(Boolean).join(' · ');
      sendTaskAssignmentEmails(this.notificationService, this.logger, {
        assignees,
        actorId: user?.id,
        actorName: sale.createdByName,
        subject: `Verification approval required for extra sale ${sale.exNumber}`,
        taskTitle: task.title,
        details: description,
        link,
      });
      await Promise.allSettled(
        admins.map((a) =>
          this.notificationService.notifyUser({
            userId: a.id,
            type: VERIFY_NOTIFICATION_TYPE,
            title: `Verification approval required for extra sale ${sale.exNumber}`,
            message,
            link,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`requestVerification failed for ${sale.exNumber}: ${(err as Error)?.message}`);
    }
  }

  /**
   * “Approve”: marks the extra sale approved (the red row and lock disappear from the list and its EX number becomes
   * clickable), closes the verification task and tells whoever created the extra sale. Super Admin only. Approving
   * twice does nothing; a declined extra sale cannot be approved.
   */
  async verify(
    id: string,
    user: { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined,
  ): Promise<ExtraSale> {
    if (!hasSuperAdminRole(user?.roles)) {
      throw new ForbiddenException('Only the Super Admin can verify extra sales');
    }
    const sale = await this.repo.findOne({ where: { id } });
    if (!sale) throw new NotFoundException('Extra sale not found');
    if (sale.approvalStatus === 'approved' || (sale.approvalStatus !== 'declined' && sale.isVerified)) return sale;
    if (sale.approvalStatus === 'declined') throw new BadRequestException('This extra sale was declined and can no longer be approved');

    const byName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null;
    sale.approvalStatus = 'approved';
    sale.isVerified = true;
    sale.verifiedAt = new Date();
    sale.verifiedBy = user?.id ?? null;
    sale.verifiedByName = byName;
    const saved = await this.repo.save(sale);

    // Close the verification task(s) of this extra sale. Best-effort — the verification itself is already saved.
    try {
      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const candidates = sale.extraBookingId
        ? await taskRepo.find({ where: { bookingId: sale.extraBookingId } })
        : [];
      const open = candidates.filter(
        (t) =>
          isOpenTaskStatus(t.status) &&
          (t.id === sale.verificationTaskId || (t.title ?? '').startsWith(`${EXTRA_SALE_VERIFY_TASK_PREFIX}: extra sale ${sale.exNumber}`)),
      );
      for (const t of open) {
        t.status = BookingTaskStatus.DONE;
        t.completedAt = new Date();
        t.resolvedById = user?.id ?? null;
        t.resolvedByName = byName;
        await taskRepo.save(t);
      }
    } catch (err) {
      this.logger.warn(`closing the verification task of ${sale.exNumber} failed: ${(err as Error)?.message}`);
    }

    // Tell whoever created the extra sale (unless they verified it themselves).
    try {
      if (sale.createdBy && sale.createdBy !== user?.id) {
        await this.notificationService.notifyUser({
          userId: sale.createdBy,
          type: VERIFIED_NOTIFICATION_TYPE,
          title: `Extra sale ${sale.exNumber} was verified`,
          message: byName ? `Verified by ${byName}` : undefined,
          link: '/extra-sales',
        });
      }
    } catch (err) {
      this.logger.warn(`verified-notification of ${sale.exNumber} failed: ${(err as Error)?.message}`);
    }

    // Tell the Sales department about the new (now approved) extra sale.
    await this.notifySalesDepartment(sale, user?.id);
    return saved;
  }

  /**
   * Sets the "Payment Status" (confirmed / cancelled) shown in the Extra Sales table. Same people as create: the Sales
   * department and the Super Admin. A declined extra sale cannot be changed.
   */
  async updatePaymentStatus(
    id: string,
    status: string | null | undefined,
    user: { id?: string; roles?: string[] } | null | undefined,
  ): Promise<ExtraSale> {
    if (hasSuperAdminRole(user?.roles) === false) {
      const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
      if (!isSalesDepartment(dbUser?.department ?? null)) {
        throw new ForbiddenException('Only the Sales department and the Super Admin can change the payment status');
      }
    }
    if (status !== 'confirmed' && status !== 'cancelled') {
      throw new BadRequestException('Payment status must be "confirmed" or "cancelled"');
    }
    const sale = await this.repo.findOne({ where: { id } });
    if (!sale) throw new NotFoundException('Extra sale not found');
    if (sale.approvalStatus === 'declined') throw new BadRequestException('This extra sale was declined and cannot be changed');
    sale.paymentStatus = status;
    return this.repo.save(sale);
  }

  /**
   * “Decline”: marks the extra sale declined (it leaves the main list and shows only under the "Declined" filter, and it can
   * no longer be opened), closes the verification task and tells whoever created it. Super Admin only. Declining twice
   * does nothing; an approved extra sale cannot be declined.
   */
  async decline(
    id: string,
    reason: string | null | undefined,
    user: { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined,
  ): Promise<ExtraSale> {
    if (!hasSuperAdminRole(user?.roles)) {
      throw new ForbiddenException('Only the Super Admin can decline extra sales');
    }
    const sale = await this.repo.findOne({ where: { id } });
    if (!sale) throw new NotFoundException('Extra sale not found');
    if (sale.approvalStatus === 'declined') return sale;
    if (sale.approvalStatus === 'approved' || sale.isVerified) {
      throw new BadRequestException('This extra sale is already approved and can no longer be declined');
    }

    const byName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || null;
    const note = (reason ?? '').trim().slice(0, 2000) || null;
    sale.approvalStatus = 'declined';
    sale.isVerified = false;
    sale.declinedAt = new Date();
    sale.declinedBy = user?.id ?? null;
    sale.declinedByName = byName;
    sale.declineReason = note;
    const saved = await this.repo.save(sale);

    // Close the verification task(s) of this extra sale. Best-effort — the decision itself is already saved.
    try {
      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const candidates = sale.extraBookingId
        ? await taskRepo.find({ where: { bookingId: sale.extraBookingId } })
        : [];
      const open = candidates.filter(
        (t) =>
          isOpenTaskStatus(t.status) &&
          (t.id === sale.verificationTaskId || (t.title ?? '').startsWith(`${EXTRA_SALE_VERIFY_TASK_PREFIX}: extra sale ${sale.exNumber}`)),
      );
      for (const t of open) {
        t.status = BookingTaskStatus.DONE;
        t.completedAt = new Date();
        t.resolvedById = user?.id ?? null;
        t.resolvedByName = byName;
        await taskRepo.save(t);
      }
    } catch (err) {
      this.logger.warn(`closing the verification task of ${sale.exNumber} failed: ${(err as Error)?.message}`);
    }

    // Tell whoever created the extra sale (unless they declined it themselves).
    try {
      if (sale.createdBy && sale.createdBy !== user?.id) {
        await this.notificationService.notifyUser({
          userId: sale.createdBy,
          type: DECLINED_NOTIFICATION_TYPE,
          title: `Extra sale ${sale.exNumber} was declined`,
          message: [byName ? `Declined by ${byName}` : null, note].filter(Boolean).join(' — ') || undefined,
          link: '/extra-sales',
        });
      }
    } catch (err) {
      this.logger.warn(`declined-notification of ${sale.exNumber} failed: ${(err as Error)?.message}`);
    }
    return saved;
  }

  // ── Itinerary page of an extra sale (companion booking) ───────────────────

  /**
   * Builds the booking record behind an extra sale: a service-only booking whose number is the EX number, holding the
   * itinerary day(s) of the sale. That is what lets the normal booking pages (Pax Detail, Itinerary table, Edit, Amend,
   * Additional booking, PDF …) work for an extra sale without any second copy of them.
   *
   *   • With a QT booking: the booking's agent / creator are copied, so everyone who can work the QT booking can work
   *     its extra itinerary, and the chosen pax are copied from the booking.
   *   • Without one: the pax forms typed in step 2 become the pax details, and the creator owns it.
   */
  private async createCompanionBooking(em: EntityManager, sale: ExtraSale, createdByOverride: string | null): Promise<Booking> {
    const parent = sale.bookingId ? await em.getRepository(Booking).findOne({ where: { id: sale.bookingId } }) : null;

    // The days: the real itinerary days when the form sent them; otherwise (an extra sale saved before itinerary days
    // were kept) one plain day that names the services, so the page still opens.
    const rawDays: any[] = Array.isArray(sale.serviceDays) ? sale.serviceDays : [];
    const emptyDay = (n: number, title: string | null) => ({
      dayNumber: n,
      title,
      activities: [],
      notes: null,
      hotelSelections: [],
      transportSelections: [],
      airlineSelections: [],
      guideSelections: [],
      permitSelections: [],
      activitySelections: [],
      activitySupplierSelections: [],
      images: [],
    });
    const names = (sale.serviceItems ?? []).map((i) => i?.name).filter(Boolean).join(' + ');
    const days = rawDays.length > 0
      ? rawDays.map((d, i) => ({ ...d, dayNumber: i + 1 }))
      : [emptyDay(1, names || 'Extra service')];

    // Pax of the booking page.
    const listed = Array.isArray(sale.paxList) ? sale.paxList : [];
    let paxDetails: BookingPaxDetail[];
    if (parent) {
      const wanted = new Set(listed.map((p) => String((p as any)?.id ?? '')).filter(Boolean));
      paxDetails = (Array.isArray(parent.paxDetails) ? parent.paxDetails : []).filter((p) => wanted.has(p.id));
    } else {
      paxDetails = listed.map((p: any, i: number) => ({
        id: p?.id || `pax-${i + 1}`,
        label: p?.label || String(i + 1),
        ...paxNameFields({ ...p, paxName: p?.paxName ?? p?.name }),
        email: p?.email ?? null,
        nationality: p?.nationality ?? null,
        gender: p?.gender ?? '',
        dob: p?.dob ?? null,
        passportNo: p?.passportNo ?? null,
        passportExpiry: p?.passportExpiry ?? null,
        dietaryRestriction: p?.dietaryRestriction ?? null,
        maritalStatus: p?.maritalStatus ?? null,
        flightDate: p?.flightDate ?? null,
        flightTime: p?.flightTime ?? null,
        flightNumber: p?.flightNumber ?? null,
        departureFlightDate: p?.departureFlightDate ?? null,
        departureFlightTime: p?.departureFlightTime ?? null,
        departureFlightNumber: p?.departureFlightNumber ?? null,
        roomTypeId: p?.roomTypeId ?? null,
        roomTypeName: p?.roomTypeName ?? null,
      }));
    }
    const served = Math.max(1, paxDetails.length || sale.paxCount || parent?.paxSize || 1);

    const serviceDate = ymd(sale.serviceDate) ?? new Date().toISOString().slice(0, 10);
    const returnDate = addDaysIso(serviceDate, Math.max(0, days.length - 1));

    // What the sale comes to, as one costing line, so the Invoice / Cost tabs of the booking page show it.
    const total = Number(sale.totalAmount) || 0;
    const costing = {
      lines: [
        {
          category: 'custom' as const,
          dayNumber: 1,
          label: `Extra sale ${sale.exNumber}`,
          currency: sale.currency,
          unitPrice: Number(sale.unitPrice) || 0,
          quantity: sale.priceBasis === 'per_person' ? served : 1,
          total,
        },
      ],
      totalsByCurrency: { [sale.currency]: total } as Record<string, number>,
      groupSize: served,
      generatedAt: new Date().toISOString(),
    };

    const repo = em.getRepository(Booking);
    const booking = repo.create({
      bookingNumber: sale.exNumber,
      sourceType: 'service',
      bookingType: 'standard',
      itineraryId: null,
      itineraryIds: [],
      packages: [],
      itinerarySnapshot: days,
      itineraryTitle: 'Extra Sale',
      destination: null,
      agentId: parent?.agentId ?? null,
      agentName: sale.agentName,
      bookingFileName: sale.fileNumber,
      customerName: sale.paxGroupName,
      departureDate: serviceDate as unknown as Date,
      returnDate: returnDate as unknown as Date,
      adultsCount: served,
      childrenCount: 0,
      infantsCount: 0,
      paxSize: served,
      paxDetails,
      roomAssignments: [],
      costing,
      originalCosting: costing,
      addedItems: {},
      totalAmount: total,
      balanceAmount: total,
      currency: sale.currency,
      status: BookingStatus.DRAFT,
      pdfIntro: `Dear ${sale.paxGroupName ?? 'Guest'},\n\nPlease find the details of your extra service below.`,
      pdfOutro: 'We look forward to hosting you. Please reach out with any questions.',
      pdfDayOverrides: {},
      showCostingInPdf: true,
      notes: sale.review ?? null,
      // With a QT booking the extra itinerary belongs to that booking's owner (so whoever can open the QT booking can
      // open it too); a stand-alone extra sale belongs to whoever created it.
      createdBy: (parent?.createdBy ?? createdByOverride ?? sale.createdBy ?? null) as string,
    });
    return repo.save(booking);
  }

  /**
   * Makes sure an extra sale has its companion booking — extra sales saved before the companion existed get theirs the
   * first time they are opened. Locked per row, so two people opening the same old extra sale at once get ONE booking.
   */
  private async ensureCompanion(id: string): Promise<ExtraSale> {
    return this.repo.manager.transaction(async (em) => {
      const sale = await em.getRepository(ExtraSale).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!sale) throw new NotFoundException('Extra sale not found');
      if (sale.extraBookingId) {
        const exists = await em.getRepository(Booking).findOne({ where: { id: sale.extraBookingId }, withDeleted: true, select: ['id'] });
        if (exists) return sale;
      }
      const companion = await this.createCompanionBooking(em, sale, sale.createdBy);
      sale.extraBookingId = companion.id;
      return em.getRepository(ExtraSale).save(sale);
    });
  }

  /** Every extra sale linked to this QT booking, oldest first (the booking's "Extra itinerary" tab). */
  async byBooking(bookingId: string): Promise<ExtraSale[]> {
    // Declined extra sales are not part of the booking any more.
    const rows = await this.repo.find({
      where: { bookingId, approvalStatus: Not('declined') },
      order: { createdAt: 'ASC', exNumber: 'ASC' },
    });
    const out: ExtraSale[] = [];
    for (const r of rows) out.push(r.extraBookingId ? r : await this.ensureCompanion(r.id));
    return out;
  }

  /** The extra sale a companion booking belongs to, or null for any other booking. */
  async byExtraBooking(bookingId: string): Promise<ExtraSale | null> {
    return (await this.repo.findOne({ where: { extraBookingId: bookingId } })) ?? null;
  }

  /** Where an extra sale opens: the linked QT booking (Extra itinerary tab), or its own booking-style page. */
  async open(
    id: string,
    user?: { roles?: string[] } | null,
  ): Promise<ExtraSaleOpenTarget> {
    // Only an approved extra sale can be opened (the list does not make the others clickable; this is the server-side rule).
    const current = await this.repo.findOne({ where: { id }, select: ['id', 'approvalStatus', 'isVerified'] });
    if (!current) throw new NotFoundException('Extra sale not found');
    const approved = current.approvalStatus === 'approved' || (current.approvalStatus !== 'declined' && current.isVerified);
    if (!approved && !(current.approvalStatus !== 'declined' && hasSuperAdminRole(user?.roles))) {
      throw new ForbiddenException(
        current.approvalStatus === 'declined' ? 'This extra sale was declined' : 'This extra sale is waiting for the Super Admin\'s approval',
      );
    }
    const sale = await this.ensureCompanion(id);
    return {
      bookingId: sale.bookingId ?? (sale.extraBookingId as string),
      standalone: !sale.bookingId,
      extraBookingId: sale.extraBookingId as string,
    };
  }

  // ── Create-form lookups (Phase 2) ──────────────────────────────────────────

  /**
   * Company dropdown (the legal companies and their active brands from Settings → Company / Brands)
   * and the Group / Tour Leader dropdown (guides from Inventory). Served from here so a Sales user needs no
   * Settings or Inventory permission just to fill in the form.
   */
  async formLookups() {
    const [brands, companies, guides] = await Promise.all([
      this.brandRepo.find({ where: { isActive: true }, order: { name: 'ASC' } }),
      this.companyRepo.find(),
      this.guideRepo.find({ where: { isActive: true }, order: { guideName: 'ASC' } }).catch(() => [] as GuideStaffMember[]),
    ]);
    const guideNames = [...new Set(guides.map((g) => (g.guideName ?? '').trim()).filter(Boolean))];
    return {
      brands: this.companyChoices(companies, brands),
      guides: guideNames,
      // For "Commission payable TL": only the guides whose role is a leader role (same rule as tourLeaderFor).
      tourLeaders: [
        ...new Set(
          guides
            .filter((g) => /leader|ceo|escort/i.test(g.roleName ?? ''))
            .map((g) => (g.guideName ?? '').trim())
            .filter(Boolean),
        ),
      ],
    };
  }

  /** QT-number search: type any part of the number, file name or customer and pick the booking. */
  async searchBookings(q: string): Promise<ExtraSaleBookingHit[]> {
    const needle = (q ?? '').trim().slice(0, 60);
    if (needle.length < 2) return [];
    const rows = await this.bookingRepo
      .createQueryBuilder('b')
      .where(`b.bookingNumber IS NOT NULL AND b.bookingNumber <> ''`)
      .andWhere(`(b.bookingNumber ILIKE :q OR b.bookingFileName ILIKE :q OR b.customerName ILIKE :q)`, { q: `%${needle}%` })
      .orderBy('b.bookingNumber', 'DESC')
      .take(10)
      .getMany();
    return rows.map((b) => this.toHit(b));
  }

  /** One booking with the details the form copies from it (pax names, agent, file number, tour leader, trip dates). */
  async bookingDetail(id: string): Promise<ExtraSaleBookingDetail | null> {
    const b = await this.bookingRepo.findOne({ where: { id } });
    if (!b) return null;
    const pax = (Array.isArray(b.paxDetails) ? b.paxDetails : [])
      .map((p, i) => ({
        id: p?.id || `pax-${i + 1}`,
        label: p?.label || String(i + 1),
        name: (p?.paxName ?? '').toString().trim(),
      }))
      .filter((p) => p.name);
    const [leader, agentCompany, assignedGuides, agentExtras, guidePeople] = await Promise.all([
      this.tourLeaderFor(b),
      this.agentCompanyFor(b),
      this.assignedGuidesFor(b),
      this.agentExtrasFor(b),
      this.guidePeopleFor(b),
    ]);
    // Tour leaders first, then every other assigned guide (no duplicates).
    const guideNames = [...new Map([...leader.names, ...assignedGuides].map((n) => [n.trim().toLowerCase(), n.trim()])).values()].filter(Boolean);
    return {
      ...this.toHit(b),
      paxSize: Number(b.paxSize) || pax.length || 0,
      pax,
      hasTourLeader: leader.has,
      tourLeaderName: leader.name,
      tourLeaderNames: leader.names,
      guideNames,
      ...agentCompany,
      ...agentExtras,
      guidePeople,
    };
  }

  /** The booking's agent (by id, else by name for older bookings), or null. Never throws. */
  private async agentOf(booking: Booking): Promise<Agent | null> {
    try {
      const agentRepo = this.bookingRepo.manager.getRepository(Agent);
      let agent: Agent | null = booking.agentId ? await agentRepo.findOne({ where: { id: booking.agentId } }) : null;
      if (!agent && booking.agentName?.trim()) {
        agent = await agentRepo
          .createQueryBuilder('a')
          .where('LOWER(TRIM(a.name)) = LOWER(TRIM(:n))', { n: booking.agentName })
          .getOne();
      }
      return agent;
    } catch {
      return null;
    }
  }

  /** The agent's company ("Invoicing Company") and payment terms, as typed on the agent. Never throws. */
  private async agentExtrasFor(booking: Booking): Promise<{ agentInvoicingCompany: string | null; agentPaymentTerms: string | null }> {
    const agent = await this.agentOf(booking);
    return {
      agentInvoicingCompany: agent?.invoicingCompany?.trim() || null,
      agentPaymentTerms: agent?.paymentTerms?.trim() || null,
    };
  }

  /**
   * Every guide on the booking — the tour leaders typed on the Itinerary table, then each person assigned to a guide line
   * (Itinerary table → Guide) — with the phone, PAN and bank details saved for that name in Inventory → Guide Staff.
   * Porters and guide-transport lines are not people for the budget and are left out. A line (or a person's inventory
   * role) that says "assistant" makes the person an assistant guide. Never throws — a problem reads as "no guides".
   */
  private async guidePeopleFor(booking: Booking): Promise<BookingGuidePerson[]> {
    try {
      const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
      const [leader, staff, rows] = await Promise.all([
        this.tourLeaderFor(booking),
        this.guideRepo.find().catch(() => [] as GuideStaffMember[]),
        this.supplierStatus.list(booking.id),
      ]);
      const staffByName = new Map<string, GuideStaffMember>();
      for (const m of staff) if (norm(m.guideName) && !staffByName.has(norm(m.guideName))) staffByName.set(norm(m.guideName), m);

      const guideRows = rows.filter((r) => r.supplierType === SupplierType.GUIDE);
      const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      const slotText = (g: any) => {
        const role = String(g?.roleName ?? g?._guideRole?.name ?? '').trim();
        const rateRoles = role ? [] : (Array.isArray(g?.guideStaffRates) ? g.guideStaffRates : []).map((r: any) => String(r?.roleName ?? '').trim());
        return norm([role, g?.serviceName, ...rateRoles].join(' '));
      };
      const hasAssistant = (t: string) => /\bassistants?\b|\basst\b|\basst\./.test(t);

      const out = new Map<string, { name: string; isAssistant: boolean }>();
      const add = (name: string, isAssistant: boolean) => {
        const key = norm(name);
        if (!key) return;
        const have = out.get(key);
        // The same person on several lines: a non-assistant line wins (a person is listed once).
        if (!have) out.set(key, { name: name.trim(), isAssistant });
        else if (have.isAssistant && !isAssistant) have.isAssistant = false;
      };
      // Tour leaders first (typed on the Itinerary table + leader / CEO / escort lines).
      for (const n of leader.names) add(n, false);

      days.forEach((day, idx) => {
        const dayNumber: number = day?.dayNumber ?? idx + 1;
        const rowsForDay = guideRows.filter((r) => r.dayNumber === dayNumber);
        (day?.guideSelections ?? []).forEach((g: any, i: number) => {
          const row = rowsForDay[i]; // pairing is positional: count every selection before skipping any
          if (Array.isArray(g?.guideStaffRates) && g.guideStaffRates.some((r: any) => !!r?.isGuideTransport)) return;
          if (row && row.status === SupplierBookingStatusValue.CANCELLED) return;
          const saved = (row?.supplierName ?? '').trim();
          if (!saved || norm(saved) === norm(g?.serviceName)) return; // nobody picked for this line yet
          const text = slotText(g);
          const personRole = norm(staffByName.get(norm(saved))?.roleName);
          if (text.includes('porter') || personRole.includes('porter')) return;
          add(saved, hasAssistant(text) || hasAssistant(personRole));
        });
      });

      return [...out.values()].map(({ name, isAssistant }) => {
        const m = staffByName.get(norm(name));
        const bank = [
          (m?.bankName ?? '').trim(),
          (m?.bankNumber ?? '').trim() ? `A/C No: ${(m?.bankNumber ?? '').trim()}` : '',
          (m?.bankBranch ?? '').trim() ? `Branch: ${(m?.bankBranch ?? '').trim()}` : '',
        ].filter(Boolean).join(', ');
        return {
          name,
          isAssistant,
          phone: (m?.contactNumber ?? '').trim(),
          panNo: (m?.panNo ?? '').trim(),
          bankDetails: bank,
        };
      });
    } catch {
      return [];
    }
  }

  /**
   * The company of the booking's agent: agent → its "Invoicing Company" (stored as the company's legal name, same as
   * the invoice letterhead) → that company itself and its active brands. A value that is a brand's name instead selects
   * that brand. Everything is null / empty when the booking has no agent, the agent has no company, or neither a company
   * nor a brand of that name is found. Never throws.
   */
  private async agentCompanyFor(booking: Booking): Promise<{
    agentCompanyId: string | null;
    agentCompanyName: string | null;
    agentBrandIds: string[];
    agentBrandId: string | null;
  }> {
    const none = { agentCompanyId: null, agentCompanyName: null, agentBrandIds: [] as string[], agentBrandId: null };
    try {
      const agentRepo = this.bookingRepo.manager.getRepository(Agent);
      let agent: Agent | null = booking.agentId ? await agentRepo.findOne({ where: { id: booking.agentId } }) : null;
      // Older bookings may only have the agent's name.
      if (!agent && booking.agentName?.trim()) {
        agent = await agentRepo
          .createQueryBuilder('a')
          .where('LOWER(TRIM(a.name)) = LOWER(TRIM(:n))', { n: booking.agentName })
          .getOne();
      }
      const wanted = agent?.invoicingCompany?.trim().toLowerCase();
      if (!wanted) return none;

      const companies = await this.companyRepo.find();
      const brands = await this.brandRepo.find({ where: { isActive: true }, order: { name: 'ASC' } });
      const company = companies.find((c) => (c.legalName ?? '').trim().toLowerCase() === wanted) ?? null;
      if (!company) {
        const brand = brands.find((b) => (b.name ?? '').trim().toLowerCase() === wanted);
        if (!brand) return none;
        return {
          agentCompanyId: brand.companyId,
          agentCompanyName: companies.find((c) => c.id === brand.companyId)?.legalName ?? null,
          agentBrandIds: [brand.id],
          agentBrandId: brand.id,
        };
      }

      // The company itself comes first, so it is the one the form selects.
      const ids = this.companyChoices([company], brands.filter((b) => b.companyId === company.id)).map((c) => c.id);
      return {
        agentCompanyId: company.id,
        agentCompanyName: company.legalName ?? null,
        agentBrandIds: ids,
        agentBrandId: ids[0] ?? null,
      };
    } catch {
      return none;
    }
  }

  private toHit(b: Booking): ExtraSaleBookingHit {
    return {
      id: b.id,
      bookingNumber: b.bookingNumber,
      fileName: (b.bookingFileName ?? '').trim() || null,
      agentName: (b.agentName ?? '').trim() || null,
      customerName: (b.customerName ?? '').trim() || null,
      departureDate: ymd(b.departureDate),
      returnDate: ymd(b.returnDate),
    };
  }

  /**
   * Does the booking have a tour leader, and who is it? The booking's itinerary says whether a leader is included; the
   * people are the names typed into the tour leader fields (Itinerary table → Guide column), then the guides assigned
   * to a leader / CEO / escort guide line. Never throws — a lookup problem simply reads as "no leader".
   */
  private async tourLeaderFor(booking: Booking): Promise<{ has: boolean; name: string; names: string[] }> {
    try {
      const ids = [...new Set([...(booking.itineraryIds ?? []), ...(booking.itineraryId ? [booking.itineraryId] : [])])];
      if (ids.length === 0) return { has: false, name: '', names: [] };
      const itineraries = await this.itineraryRepo.find({ where: { id: In(ids) }, select: ['id', 'hasTourLeader', 'tourLeaderCount'] });
      if (!itineraries.some((i) => i.hasTourLeader)) return { has: false, name: '', names: [] };

      const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
      const rows = (await this.supplierStatus.list(booking.id)).filter((r) => r.supplierType === SupplierType.GUIDE);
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
      // Every distinct person assigned to a leader / CEO / escort line (a booking can have several tour leaders).
      const seen = new Set<string>();
      const leaders: string[] = [];
      const addLeader = (name: string) => {
        if (!name || seen.has(norm(name))) return;
        seen.add(norm(name));
        leaders.push(name);
      };
      // Names typed into the Itinerary table's tour leader fields come first: Tour Leader 1 (all days), then 2, …
      const slotCount = Math.max(
        1,
        itineraries.filter((i) => i.hasTourLeader).reduce((sum, i) => sum + (Number(i.tourLeaderCount) || 0), 0),
      );
      for (let slot = 0; slot < slotCount; slot++) {
        days.forEach((day, idx) => {
          const names = booking.tourLeaderAssignments?.[String(Number(day?.dayNumber) || idx + 1)];
          addLeader(String(names?.[slot] ?? '').trim());
        });
      }
      for (const p of picks) if (isLeaderRole(p)) addLeader(p.assigned);
      // No leader line assigned yet: same fallback as before — the first assigned guide of any role.
      const fallback = picks.find((p) => p.assigned)?.assigned ?? '';
      const names = leaders.length ? leaders : fallback ? [fallback] : [];
      return { has: true, name: names[0] ?? '', names };
    } catch {
      return { has: false, name: '', names: [] };
    }
  }

  /**
   * Every guide / tour leader assigned on the booking, whatever the role (Itinerary table → Guide). Same assignment
   * rule as tourLeaderFor, but it does not depend on the itinerary having a tour leader. Never throws — a lookup
   * problem simply reads as "nobody assigned".
   */
  private async assignedGuidesFor(booking: Booking): Promise<string[]> {
    try {
      const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
      const rows = (await this.supplierStatus.list(booking.id)).filter((r) => r.supplierType === SupplierType.GUIDE);
      const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
      const seen = new Set<string>();
      const names: string[] = [];
      days.forEach((day, idx) => {
        const dayNumber: number = day?.dayNumber ?? idx + 1;
        const rowsForDay = rows.filter((r) => r.dayNumber === dayNumber);
        (day?.guideSelections ?? []).forEach((g: any, i: number) => {
          const row = rowsForDay[i];
          const saved = row && row.status !== SupplierBookingStatusValue.CANCELLED ? (row.supplierName ?? '').trim() : '';
          const assigned = saved && norm(saved) !== norm(g?.serviceName) ? saved : '';
          if (!assigned || seen.has(norm(assigned))) return;
          seen.add(norm(assigned));
          names.push(assigned);
        });
      });
      return names;
    } catch {
      return [];
    }
  }
}
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User, hasSuperAdminRole } from '@app/auth';
import { Brand } from '@app/settings';
import { NotificationService } from '@app/notification';
import { ExtraSale, ExtraSalePax } from '../entities/extra-sales.entity';
import { Booking, BookingPaxDetail } from '../entities/booking.entity';
import { CreateExtraSaleDto } from '../dto/create-extra-sale.dto';
import { ExtraSalesService } from './extra-sales.service';
import { paxNameFields } from '../utils/pax-name.util';
import {
  ExtraSaleAmendment,
  ExtraSaleAmendmentChange,
  ExtraSaleAmendmentSection,
} from '../entities/extra-sale-amendment.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus, isOpenTaskStatus } from '../entities/booking-task.entity';
import { sendTaskAssignmentEmails } from '../../shared/task-assignment-email';

type ActingUser = { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined;

/**
 * The task sent to the Super Admin(s) for every extra-sale amendment request starts with this text. The front end
 * recognises the task by it (frontend/src/lib/extra-sales-verification.ts) and shows its "Review request" button —
 * keep the two in step. (Different from the "Verification approval required" task of a NEW extra sale.)
 */
export const EXTRA_SALE_AMEND_TASK_PREFIX = 'Amendment approval required';
/**
 * Once the requester has edited the extra sale and sent it in, the Super Admin(s) get a SECOND task that starts with this
 * text ("Amendment verification required: extra sale 027EX0001"). Different from EXTRA_SALE_AMEND_TASK_PREFIX on purpose:
 * the first asks "may this be amended?", this one asks "is the amended extra sale correct?". The front end tells them apart by it.
 */
export const EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX = 'Amendment verification required';
const AMEND_VERIFY_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_verify';
const AMEND_VERIFIED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_verified';
const AMEND_REJECTED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_rejected';
const AMEND_REQUEST_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_request';
const AMEND_APPROVED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_approved';
const AMEND_DECLINED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_declined';

/** An amendment that is still "in play": asked for, approved but not yet edited, or edited and waiting for verification. Only one may exist per extra sale. */
const OPEN_STATUSES = ['pending', 'approved', 'submitted'] as const;

/** Same loose match as `isSalesDepartment` in the extra sales service / front end (hooks/use-is-sales.ts). */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

const nameOf = (u: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined): string | null =>
  [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.email || null;

/** Helpers for the before → after log. */
const txt = (v: unknown): string => (v == null ? '' : String(v).trim());
const dateTxt = (v: unknown): string => (v ? String(v).slice(0, 10) : '');
const moneyTxt = (n: unknown, currency: string): string =>
  n == null || n === '' ? '' : `${currency} ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** A pax list without the per-person price the server stamps on it, so a price change alone never counts as a pax change. */
const paxWithoutPrice = (l: ExtraSalePax[] | null | undefined) => (l ?? []).map(({ price: _price, ...rest }) => rest);
const addDaysIso = (iso: string, n: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** What the server works out from an edited extra sale (the same rules as creating one). */
interface ResolvedAmendment {
  fields: Partial<ExtraSale>;
  served: number;
}

/**
 * Extra Sales — amendments (request → Super Admin confirms → user edits → Super Admin verifies the edit → log).
 *
 * Part 1 of the flow (unchanged):
 *   • request  — a Sales user (or the Super Admin) asks to amend an APPROVED extra sale, with a reason. The Super Admin(s)
 *                get a task on the extra sale's companion booking and an in-app notification.
 *   • approve / decline — Super Admin only. Closes the task and tells the requester.
 *   • cancel   — the requester withdraws a request that has not been decided yet.
 *   • reads    — by extra sale, by booking (QT booking or companion booking), and one by id.
 *
 * Part 2 (this file's newer half):
 *   • submit          — the requester (after approval) sends the edited extra sale. NOTHING on the extra sale changes yet: the edit is
 *                       kept on the amendment, a before → after log is worked out, and the Super Admin(s) get a verification task + notification.
 *   • approveChanges  — Super Admin only. Applies the edit to the extra sale and its companion booking, stores the final before → after log.
 *   • declineChanges  — Super Admin only. The extra sale stays exactly as it was.
 */
@Injectable()
export class ExtraSaleAmendmentsService {
  private readonly logger = new Logger(ExtraSaleAmendmentsService.name);

  constructor(
    @InjectRepository(ExtraSaleAmendment)
    private readonly repo: Repository<ExtraSaleAmendment>,
    @InjectRepository(ExtraSale)
    private readonly saleRepo: Repository<ExtraSale>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    private readonly notificationService: NotificationService,
    private readonly extraSales: ExtraSalesService,
  ) {}

  // ── Reads ──────────────────────────────────────────────────────────────────

  /** Every amendment of one extra sale, newest first. */
  async listForSale(extraSaleId: string): Promise<ExtraSaleAmendment[]> {
    return this.repo.find({ where: { extraSaleId }, order: { createdAt: 'DESC' } });
  }

  /**
   * Every amendment of the extra sales linked to a booking, newest first. `bookingId` is the QT booking (its Extra
   * itinerary tab) or the extra sale's own companion booking (an extra sale without a QT booking).
   */
  async listForBooking(bookingId: string): Promise<ExtraSaleAmendment[]> {
    return this.repo
      .createQueryBuilder('a')
      .where('a.bookingId = :id OR a.extraBookingId = :id', { id: bookingId })
      .orderBy('a.createdAt', 'DESC')
      .getMany();
  }

  async getOne(id: string): Promise<ExtraSaleAmendment> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Amendment not found');
    return row;
  }

  // ── Request ────────────────────────────────────────────────────────────────

  /** Only the Sales department and the Super Admin may ask to amend an extra sale (same people who can create one). */
  private async assertMayRequest(user: ActingUser): Promise<void> {
    if (hasSuperAdminRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (!isSalesDepartment(dbUser?.department ?? null)) {
      throw new ForbiddenException('Only the Sales department and the Super Admin can amend extra sales');
    }
  }

  /** Every active user holding the Super Admin role (same query the extra sale verification uses). */
  private async findSuperAdmins(): Promise<User[]> {
    return this.userRepo
      .createQueryBuilder('u')
      .innerJoin('u.userRoles', 'ur')
      .innerJoin('ur.role', 'r')
      .where('u.isActive = :active', { active: true })
      .andWhere(`LOWER(REGEXP_REPLACE(r.name, '[^a-zA-Z0-9]', '', 'g')) = :key`, { key: 'superadmin' })
      .getMany();
  }

  private requestDescription(sale: ExtraSale, a: ExtraSaleAmendment): string {
    const lines: [string, string | null | undefined][] = [
      ['Extra sale', sale.exNumber],
      ['QT No', sale.qtNumber],
      ['Company', sale.companyName],
      ['Pax / group', sale.paxGroupName],
      ['Service date', sale.serviceDate ? String(sale.serviceDate).slice(0, 10) : null],
      ['Requested by', a.requestedByName],
      ['Reason', a.reason],
    ];
    const body = lines.filter(([, v]) => v && String(v).trim()).map(([k, v]) => `${k}: ${String(v).trim()}`);
    return [
      `Amendment approval required for extra sale ${sale.exNumber}.`,
      '',
      ...body,
      '',
      'Use “Review request” to approve or decline. Once approved, the requester can edit the extra sale.',
    ].join('\n');
  }

  /**
   * “Amend” on an extra sale: saves the request and tells the Super Admin(s) — a TASK on the extra sale's companion
   * booking plus an in-app notification. Only an approved extra sale can be amended, and only one amendment may be
   * open (pending or approved) per extra sale at a time.
   */
  async request(extraSaleId: string, reason: string, user: ActingUser): Promise<ExtraSaleAmendment> {
    await this.assertMayRequest(user);

    const sale = await this.saleRepo.findOne({ where: { id: extraSaleId } });
    if (!sale) throw new NotFoundException('Extra sale not found');
    const approved = sale.approvalStatus === 'approved' || (sale.approvalStatus !== 'declined' && sale.isVerified);
    if (!approved) throw new BadRequestException('Only an approved extra sale can be amended');
    if (!sale.extraBookingId) throw new BadRequestException('Open this extra sale once before amending it');

    const text = (reason ?? '').trim();
    if (text.length < 3) throw new BadRequestException('Tell the Super Admin why this extra sale has to be amended');

    const open = await this.repo.findOne({
      where: OPEN_STATUSES.map((status) => ({ extraSaleId, status })),
    });
    if (open) {
      throw new BadRequestException(
        open.status === 'pending'
          ? 'An amendment request for this extra sale is already waiting for the Super Admin'
          : open.status === 'submitted'
            ? 'The amended extra sale is already waiting for the Super Admin to verify it'
            : 'An amendment for this extra sale is already approved — edit the extra sale to finish it',
      );
    }

    const admins = await this.findSuperAdmins();
    if (admins.length === 0) throw new BadRequestException('No active Super Admin was found to approve the amendment');

    const saved = await this.repo.save(
      this.repo.create({
        extraSaleId: sale.id,
        exNumber: sale.exNumber,
        bookingId: sale.bookingId ?? null,
        extraBookingId: sale.extraBookingId,
        status: 'pending',
        reason: text.slice(0, 2000),
        requestedBy: user?.id ?? null,
        requestedByName: nameOf(user),
        sections: [],
        tasksSent: [],
      }),
    );

    // The request is saved. Telling the Super Admin(s) is best-effort: a problem here is logged and never fails it.
    await this.notifySuperAdmins(sale, saved, admins, user);
    return saved;
  }

  private async notifySuperAdmins(sale: ExtraSale, a: ExtraSaleAmendment, admins: User[], user: ActingUser): Promise<void> {
    try {
      const assignees = admins.map((x) => ({ id: x.id, name: nameOf(x) ?? 'Super Admin', email: x.email ?? null }));
      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const task = await taskRepo.save(
        taskRepo.create({
          bookingId: sale.extraBookingId as string,
          title: `${EXTRA_SALE_AMEND_TASK_PREFIX}: extra sale ${sale.exNumber}`,
          description: this.requestDescription(sale, a),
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
          authorName: a.requestedByName,
          authorEmail: user?.email ?? null,
        }),
      );
      await this.repo.update(a.id, { approvalTaskId: task.id });
      a.approvalTaskId = task.id;

      const link = `/extra-sales/amendment?id=${a.id}`;
      const message = [a.requestedByName, sale.paxGroupName, a.reason ? a.reason.slice(0, 120) : null].filter(Boolean).join(' · ');
      sendTaskAssignmentEmails(this.notificationService, this.logger, {
        assignees,
        actorId: user?.id,
        actorName: a.requestedByName,
        subject: `Amendment approval required for extra sale ${sale.exNumber}`,
        taskTitle: task.title,
        details: task.description,
        link,
      });
      await Promise.allSettled(
        admins.map((x) =>
          this.notificationService.notifyUser({
            userId: x.id,
            type: AMEND_REQUEST_NOTIFICATION_TYPE,
            title: `Amendment approval required for extra sale ${sale.exNumber}`,
            message,
            link,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`notifySuperAdmins failed for amendment ${a.id} (${sale.exNumber}): ${(err as Error)?.message}`);
    }
  }

  // ── Decision (Super Admin) ─────────────────────────────────────────────────

  /**
   * Closes the open task of an amendment: the "Amendment approval required" task (default) or, with the verification
   * prefix / task id, the "Amendment verification required" task. Best-effort — the decision itself is already saved.
   */
  private async closeApprovalTask(
    a: ExtraSaleAmendment,
    user: ActingUser,
    byName: string | null,
    prefix: string = EXTRA_SALE_AMEND_TASK_PREFIX,
    taskId: string | null = a.approvalTaskId,
  ): Promise<void> {
    try {
      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const candidates = a.extraBookingId ? await taskRepo.find({ where: { bookingId: a.extraBookingId } }) : [];
      const open = candidates.filter(
        (t) =>
          isOpenTaskStatus(t.status) &&
          (t.id === taskId || (t.title ?? '').startsWith(`${prefix}: extra sale ${a.exNumber}`)),
      );
      for (const t of open) {
        t.status = BookingTaskStatus.DONE;
        t.completedAt = new Date();
        t.resolvedById = user?.id ?? null;
        t.resolvedByName = byName;
        await taskRepo.save(t);
      }
    } catch (err) {
      this.logger.warn(`closing the task of amendment ${a.id} failed: ${(err as Error)?.message}`);
    }
  }

  private async decide(
    id: string,
    outcome: 'approved' | 'declined',
    note: string | null | undefined,
    user: ActingUser,
  ): Promise<ExtraSaleAmendment> {
    if (!hasSuperAdminRole(user?.roles)) {
      throw new ForbiddenException(`Only the Super Admin can ${outcome === 'approved' ? 'approve' : 'decline'} amendments`);
    }
    const a = await this.getOne(id);
    if (a.status === outcome) return a;
    if (a.status !== 'pending') {
      throw new BadRequestException(`This amendment is already ${a.status} and can no longer be ${outcome === 'approved' ? 'approved' : 'declined'}`);
    }

    const byName = nameOf(user);
    a.status = outcome;
    a.decidedAt = new Date();
    a.decidedBy = user?.id ?? null;
    a.decidedByName = byName;
    a.decisionNote = (note ?? '').trim().slice(0, 2000) || null;
    const saved = await this.repo.save(a);

    await this.closeApprovalTask(saved, user, byName);

    // Tell whoever asked (unless they decided it themselves).
    try {
      if (saved.requestedBy && saved.requestedBy !== user?.id) {
        await this.notificationService.notifyUser({
          userId: saved.requestedBy,
          type: outcome === 'approved' ? AMEND_APPROVED_NOTIFICATION_TYPE : AMEND_DECLINED_NOTIFICATION_TYPE,
          title:
            outcome === 'approved'
              ? `Amendment of extra sale ${saved.exNumber} was approved — you can edit it now`
              : `Amendment of extra sale ${saved.exNumber} was declined`,
          message: [byName ? `${outcome === 'approved' ? 'Approved' : 'Declined'} by ${byName}` : null, saved.decisionNote]
            .filter(Boolean)
            .join(' — ') || undefined,
          link: '/extra-sales',
        });
      }
    } catch (err) {
      this.logger.warn(`${outcome}-notification of amendment ${saved.id} failed: ${(err as Error)?.message}`);
    }
    return saved;
  }

  /** “Approve” — the requester may now edit the extra sale. Super Admin only. */
  approve(id: string, note: string | null | undefined, user: ActingUser): Promise<ExtraSaleAmendment> {
    return this.decide(id, 'approved', note, user);
  }

  /** “Decline” — the extra sale stays as it is. Super Admin only. */
  decline(id: string, note: string | null | undefined, user: ActingUser): Promise<ExtraSaleAmendment> {
    return this.decide(id, 'declined', note, user);
  }

  /** The requester (or the Super Admin) withdraws a request that has not been decided yet. */
  async cancel(id: string, user: ActingUser): Promise<ExtraSaleAmendment> {
    const a = await this.getOne(id);
    if (a.status === 'cancelled') return a;
    if (!hasSuperAdminRole(user?.roles) && a.requestedBy !== (user?.id ?? null)) {
      throw new ForbiddenException('Only the person who asked can withdraw this request');
    }
    // Withdrawable until the edit is sent in: while waiting for the confirmation, or when confirmed but never edited.
    if (a.status !== 'pending' && a.status !== 'approved') {
      throw new BadRequestException(`This amendment is already ${a.status} and can no longer be withdrawn`);
    }

    a.status = 'cancelled';
    const saved = await this.repo.save(a);
    await this.closeApprovalTask(saved, user, nameOf(user));
    return saved;
  }

  // ── Edit → verification (part 2) ───────────────────────────────────────────

  /**
   * Works out what an edited extra sale would become, with the same rules as creating one (server-side pax, total, booking
   * details). The year and the QT booking cannot change: the EX number and the booking link depend on them.
   */
  private async resolve(sale: ExtraSale, dto: CreateExtraSaleDto): Promise<ResolvedAmendment> {
    if (Number(dto.year) !== Number(sale.year)) {
      throw new BadRequestException('The year of an extra sale cannot be changed (its EX number depends on it)');
    }
    if ((dto.bookingId ?? null) !== (sale.bookingId ?? null)) {
      throw new BadRequestException('The QT booking of an extra sale cannot be changed in an amendment');
    }
    const brand = await this.extraSales.companyChoice(dto.brandId);
    if (!brand || (!brand.isActive && brand.id !== sale.brandId)) throw new BadRequestException('Choose an active company');

    let fileNumber = (dto.fileNumber ?? '').trim() || null;
    let agentName = (dto.agentName ?? '').trim() || null;
    const tourLeader = (dto.tourLeader ?? '').trim() || sale.tourLeader || 'None';
    let paxCount: number | null = dto.paxCount ?? null;
    let paxList: ExtraSalePax[];
    let served: number;

    if (sale.bookingId) {
      const booking = await this.extraSales.bookingDetail(sale.bookingId);
      if (!booking) throw new NotFoundException('The QT booking of this extra sale was not found');
      fileNumber = booking.fileName ?? fileNumber;
      agentName = booking.agentName ?? agentName;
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
    const total = Math.round((dto.priceBasis === 'per_person' ? price * served : price) * 100) / 100;
    if (dto.priceBasis === 'per_person') paxList = paxList.map((p) => ({ ...p, price }));

    return {
      served,
      fields: {
        brandId: brand.id,
        companyName: brand.name,
        serviceDate: dto.serviceDate,
        paxGroupName: dto.paxGroupName.trim(),
        fileNumber,
        agentName,
        tourLeader,
        paxCount,
        serviceItems: dto.serviceItems as any,
        // An edit that sends no days keeps the itinerary it has — it never wipes it.
        serviceDays: Array.isArray(dto.serviceDays) ? (dto.serviceDays as any[]) : sale.serviceDays,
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
      },
    };
  }

  /** The before → after log of an edit: only the lines that really changed, grouped the way the Amendment Logs tab draws them. */
  private buildSections(before: ExtraSale, a: ResolvedAmendment): ExtraSaleAmendmentSection[] {
    const f = a.fields;
    const currency = String(f.currency ?? before.currency);
    const names = (l: ExtraSalePax[] | null | undefined) => (l ?? []).map((p) => txt((p as any)?.name)).filter(Boolean).join(', ');
    const services = (l: unknown) =>
      (Array.isArray(l) ? l : []).map((i: any) => txt(i?.name)).filter(Boolean).join(', ');

    const line = (label: string, b: string, n: string): ExtraSaleAmendmentChange | null =>
      b === n ? null : { label, before: b || null, after: n || null };
    const keep = (xs: (ExtraSaleAmendmentChange | null)[]) => xs.filter((x): x is ExtraSaleAmendmentChange => !!x);

    const itinerary = keep([
      line('Services', services(before.serviceItems), services(f.serviceItems)),
      // The services can read the same while the day(s) behind them (hotel, vehicle, times …) were edited.
      !sameJson(before.serviceDays, f.serviceDays) && services(before.serviceItems) === services(f.serviceItems)
        ? { label: 'Itinerary day(s)', before: 'As saved', after: 'Edited' }
        : null,
    ]);
    const dates = keep([line('Service date', dateTxt(before.serviceDate), dateTxt(f.serviceDate))]);
    const details = keep([
      line('Company', txt(before.companyName), txt(f.companyName)),
      line('Pax / group member', txt(before.paxGroupName), txt(f.paxGroupName)),
      line('File no', txt(before.fileNumber), txt(f.fileNumber)),
      line('Agent', txt(before.agentName), txt(f.agentName)),
      line('Group / tour leader', txt(before.tourLeader), txt(f.tourLeader)),
      line('Pax count', txt(before.paxCount), txt(f.paxCount)),
      line('Review note', txt(before.review), txt(f.review)),
    ]);
    const pax = keep([
      line('Pax', names(before.paxList), names(f.paxList)),
      // Same names, but passport / flight / room details typed in the pax forms were edited.
      !sameJson(paxWithoutPrice(before.paxList), paxWithoutPrice(f.paxList as ExtraSalePax[])) && names(before.paxList) === names(f.paxList as ExtraSalePax[])
        ? { label: 'Pax details', before: 'As saved', after: 'Edited' }
        : null,
    ]);
    const pricing = keep([
      line('Price basis', before.priceBasis === 'per_person' ? 'Per person' : 'Per total', f.priceBasis === 'per_person' ? 'Per person' : 'Per total'),
      line('Currency', txt(before.currency), txt(f.currency)),
      line('Price', moneyTxt(before.unitPrice, String(before.currency)), moneyTxt(f.unitPrice, currency)),
      line('Total', moneyTxt(before.totalAmount, String(before.currency)), moneyTxt(f.totalAmount, currency)),
    ]);
    const payment = keep([
      line('Payment collection by', txt(before.paymentCollectionBy), txt(f.paymentCollectionBy)),
      line('Allowance payable', txt(before.allowancePayable), txt(f.allowancePayable)),
      line('Allowance date paid', dateTxt(before.allowancePaidDate), dateTxt(f.allowancePaidDate)),
      line('Commission payable', moneyTxt(before.commissionPayable, String(before.currency)), moneyTxt(f.commissionPayable, currency)),
      line('Commission payable date', dateTxt(before.commissionPayableDate), dateTxt(f.commissionPayableDate)),
      line('Commission payable TL', txt(before.commissionTourLeader), txt(f.commissionTourLeader)),
    ]);

    const out: ExtraSaleAmendmentSection[] = [];
    const add = (area: ExtraSaleAmendmentSection['area'], title: string, changes: ExtraSaleAmendmentChange[]) => {
      if (changes.length) out.push({ area, title, groups: [{ title, changes }] });
    };
    add('other', 'Details', details);
    add('dates', 'Service date', dates);
    add('itinerary', 'Services & itinerary', itinerary);
    add('pax', 'Pax', pax);
    add('pricing', 'Price', pricing);
    add('pricing', 'Payment & commission', payment);
    return out;
  }

  private headlineOf(sections: ExtraSaleAmendmentSection[], exNumber: string): string {
    const n = sections.reduce((sum, s) => sum + s.groups.reduce((g, x) => g + x.changes.length, 0), 0);
    const where = sections.map((s) => s.title.toLowerCase()).join(', ');
    return `Amended ${exNumber}: ${n} change${n === 1 ? '' : 's'}${where ? ` (${where})` : ''}`.slice(0, 255);
  }

  /** Does `user` own this amendment (or is the Super Admin)? Only they may edit and send it in. */
  private assertOwner(a: ExtraSaleAmendment, user: ActingUser): void {
    if (hasSuperAdminRole(user?.roles)) return;
    if (a.requestedBy && a.requestedBy === (user?.id ?? null)) return;
    throw new ForbiddenException('Only the person who asked for this amendment can edit the extra sale');
  }

  /**
   * “Send for verification”: the requester edited the extra sale after the Super Admin confirmed the request. The edit is
   * validated and kept on the amendment — the extra sale itself is NOT changed until the Super Admin approves.
   */
  async submit(id: string, dto: CreateExtraSaleDto, user: ActingUser): Promise<ExtraSaleAmendment> {
    await this.assertMayRequest(user);
    const a = await this.getOne(id);
    this.assertOwner(a, user);
    if (a.status !== 'approved') {
      throw new BadRequestException(
        a.status === 'submitted'
          ? 'This amendment was already sent for verification'
          : a.status === 'pending'
            ? 'The Super Admin has not confirmed this amendment request yet'
            : `This amendment is ${a.status} — ask for a new amendment to edit the extra sale again`,
      );
    }

    const sale = await this.saleRepo.findOne({ where: { id: a.extraSaleId } });
    if (!sale) throw new NotFoundException('Extra sale not found');
    if (sale.approvalStatus === 'declined') throw new BadRequestException('This extra sale was declined and cannot be amended');

    const resolved = await this.resolve(sale, dto);
    const sections = this.buildSections(sale, resolved);
    if (sections.length === 0) throw new BadRequestException('Nothing was changed — edit at least one detail before sending it for verification');

    const admins = await this.findSuperAdmins();
    if (admins.length === 0) throw new BadRequestException('No active Super Admin was found to verify the amendment');

    a.proposed = JSON.parse(JSON.stringify(dto)) as Record<string, unknown>;
    a.sections = sections;
    a.headline = this.headlineOf(sections, sale.exNumber);
    a.status = 'submitted';
    a.submittedAt = new Date();
    a.submittedBy = user?.id ?? null;
    a.submittedByName = nameOf(user);
    const saved = await this.repo.save(a);

    // The edit is saved. Telling the Super Admin(s) is best-effort: a problem here is logged and never fails it.
    await this.notifyVerification(sale, saved, admins, user);
    return saved;
  }

  private async notifyVerification(sale: ExtraSale, a: ExtraSaleAmendment, admins: User[], user: ActingUser): Promise<void> {
    try {
      const assignees = admins.map((x) => ({ id: x.id, name: nameOf(x) ?? 'Super Admin', email: x.email ?? null }));
      const changes = (a.sections ?? []).flatMap((s) => s.groups.flatMap((g) => g.changes.map((c) => `${c.label}: ${c.before ?? '—'} → ${c.after ?? '—'}`)));
      const description = [
        `Amendment verification required for extra sale ${sale.exNumber}.`,
        '',
        ...[
          ['Extra sale', sale.exNumber],
          ['QT No', sale.qtNumber],
          ['Pax / group', sale.paxGroupName],
          ['Amended by', a.submittedByName],
          ['Reason', a.reason],
        ]
          .filter(([, v]) => v && String(v).trim())
          .map(([k, v]) => `${k}: ${String(v).trim()}`),
        '',
        'Changes:',
        ...changes.map((c) => `• ${c}`),
        '',
        'Use “Review changes” to approve or decline. Nothing changes on the extra sale until you approve.',
      ].join('\n');

      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const task = await taskRepo.save(
        taskRepo.create({
          bookingId: sale.extraBookingId as string,
          title: `${EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX}: extra sale ${sale.exNumber}`,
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
          authorName: a.submittedByName,
          authorEmail: user?.email ?? null,
        }),
      );
      await this.repo.update(a.id, { verificationTaskId: task.id });
      a.verificationTaskId = task.id;

      const link = `/extra-sales/amendment?id=${a.id}`;
      const message = [a.submittedByName, sale.paxGroupName, a.headline].filter(Boolean).join(' · ');
      sendTaskAssignmentEmails(this.notificationService, this.logger, {
        assignees,
        actorId: user?.id,
        actorName: a.submittedByName,
        subject: `Amendment verification required for extra sale ${sale.exNumber}`,
        taskTitle: task.title,
        details: task.description,
        link,
      });
      await Promise.allSettled(
        admins.map((x) =>
          this.notificationService.notifyUser({
            userId: x.id,
            type: AMEND_VERIFY_NOTIFICATION_TYPE,
            title: `Amendment verification required for extra sale ${sale.exNumber}`,
            message,
            link,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`notifyVerification failed for amendment ${a.id} (${sale.exNumber}): ${(err as Error)?.message}`);
    }
  }

  /**
   * Writes an approved edit onto the extra sale's companion booking (the booking page that holds its itinerary), touching
   * only what the edit changed: the itinerary days only when they were edited, the pax only when they were edited, the
   * costing line only when the price / pax / currency changed. The booking's balance moves by the change in total, so
   * anything already paid stays accounted for.
   */
  private async syncCompanionBooking(em: EntityManager, before: ExtraSale, after: ExtraSale, served: number): Promise<void> {
    if (!after.extraBookingId) return;
    const bookingRepo = em.getRepository(Booking);
    const b = await bookingRepo.findOne({ where: { id: after.extraBookingId } });
    if (!b) {
      this.logger.warn(`Companion booking of ${after.exNumber} not found — extra sale updated, booking page left as it was.`);
      return;
    }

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

    const newDays: any[] = Array.isArray(after.serviceDays) ? after.serviceDays : [];
    const daysChanged = !sameJson(before.serviceDays, after.serviceDays) || (newDays.length === 0 && !sameJson(before.serviceItems, after.serviceItems));
    if (daysChanged) {
      const names = (after.serviceItems ?? []).map((i) => i?.name).filter(Boolean).join(' + ');
      b.itinerarySnapshot = (newDays.length > 0 ? newDays.map((d, i) => ({ ...d, dayNumber: i + 1 })) : [emptyDay(1, names || 'Extra service')]) as any;
    }

    const paxChanged = !sameJson(paxWithoutPrice(before.paxList), paxWithoutPrice(after.paxList));
    if (paxChanged) {
      const listed = Array.isArray(after.paxList) ? after.paxList : [];
      const parent = after.bookingId ? await bookingRepo.findOne({ where: { id: after.bookingId } }) : null;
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
      b.paxDetails = paxDetails;
      b.adultsCount = served;
      b.paxSize = served;
    }

    const dayCount = Array.isArray(b.itinerarySnapshot) ? Math.max(1, b.itinerarySnapshot.length) : 1;
    const serviceDate = dateTxt(after.serviceDate);
    if (serviceDate) {
      b.departureDate = serviceDate as unknown as Date;
      b.returnDate = addDaysIso(serviceDate, dayCount - 1) as unknown as Date;
    }

    b.agentName = after.agentName;
    b.bookingFileName = after.fileNumber;
    b.customerName = after.paxGroupName;
    b.notes = after.review ?? null;

    const priceChanged =
      Number(before.totalAmount) !== Number(after.totalAmount) ||
      Number(before.unitPrice) !== Number(after.unitPrice) ||
      before.priceBasis !== after.priceBasis ||
      before.currency !== after.currency ||
      paxChanged;
    if (priceChanged) {
      const total = Number(after.totalAmount) || 0;
      const costing = {
        lines: [
          {
            category: 'custom' as const,
            dayNumber: 1,
            label: `Extra sale ${after.exNumber}`,
            currency: after.currency,
            unitPrice: Number(after.unitPrice) || 0,
            quantity: after.priceBasis === 'per_person' ? served : 1,
            total,
          },
        ],
        totalsByCurrency: { [after.currency]: total } as Record<string, number>,
        groupSize: served,
        generatedAt: new Date().toISOString(),
      };
      b.costing = costing;
      const delta = total - (Number(before.totalAmount) || 0);
      b.totalAmount = total;
      b.balanceAmount = Math.round(((Number(b.balanceAmount) || 0) + delta) * 100) / 100;
      b.currency = after.currency;
    }

    await bookingRepo.save(b);
  }

  /**
   * “Approve” the edit (Super Admin only): the edit is applied to the extra sale and its companion booking in ONE transaction
   * (all or nothing), the final before → after log is stored, the verification task is closed and the requester is told.
   */
  async approveChanges(id: string, note: string | null | undefined, user: ActingUser): Promise<ExtraSaleAmendment> {
    if (!hasSuperAdminRole(user?.roles)) throw new ForbiddenException('Only the Super Admin can approve an amended extra sale');
    const a = await this.getOne(id);
    if (a.status === 'completed') return a;
    if (a.status !== 'submitted') throw new BadRequestException(`This amendment is ${a.status} — there is no edit waiting for verification`);
    if (!a.proposed) throw new BadRequestException('This amendment has no edited extra sale to apply');

    const byName = nameOf(user);
    const saved = await this.repo.manager.transaction(async (em) => {
      const sale = await em.getRepository(ExtraSale).findOne({ where: { id: a.extraSaleId }, lock: { mode: 'pessimistic_write' } });
      if (!sale) throw new NotFoundException('Extra sale not found');
      if (sale.approvalStatus === 'declined') throw new BadRequestException('This extra sale was declined and cannot be amended');

      // Re-checked against the extra sale as it is NOW, so the log shows what really changed.
      const resolved = await this.resolve(sale, a.proposed as unknown as CreateExtraSaleDto);
      const sections = this.buildSections(sale, resolved);
      const before: ExtraSale = { ...sale };
      Object.assign(sale, resolved.fields);
      const savedSale = await em.getRepository(ExtraSale).save(sale);
      await this.syncCompanionBooking(em, before, savedSale, resolved.served);

      a.sections = sections;
      a.headline = this.headlineOf(sections, sale.exNumber);
      a.status = 'completed';
      a.reviewedAt = new Date();
      a.reviewedBy = user?.id ?? null;
      a.reviewedByName = byName;
      a.reviewNote = (note ?? '').trim().slice(0, 2000) || null;
      a.completedAt = a.reviewedAt;
      a.completedBy = a.submittedBy;
      a.completedByName = a.submittedByName;
      return em.getRepository(ExtraSaleAmendment).save(a);
    });

    await this.closeApprovalTask(saved, user, byName, EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX, saved.verificationTaskId);
    await this.tellRequester(saved, user, byName, 'completed');
    return saved;
  }

  /** “Decline” the edit (Super Admin only): the extra sale stays exactly as it was. */
  async declineChanges(id: string, note: string | null | undefined, user: ActingUser): Promise<ExtraSaleAmendment> {
    if (!hasSuperAdminRole(user?.roles)) throw new ForbiddenException('Only the Super Admin can decline an amended extra sale');
    const a = await this.getOne(id);
    if (a.status === 'rejected') return a;
    if (a.status !== 'submitted') throw new BadRequestException(`This amendment is ${a.status} — there is no edit waiting for verification`);

    const byName = nameOf(user);
    a.status = 'rejected';
    a.reviewedAt = new Date();
    a.reviewedBy = user?.id ?? null;
    a.reviewedByName = byName;
    a.reviewNote = (note ?? '').trim().slice(0, 2000) || null;
    const saved = await this.repo.save(a);

    await this.closeApprovalTask(saved, user, byName, EXTRA_SALE_AMEND_VERIFY_TASK_PREFIX, saved.verificationTaskId);
    await this.tellRequester(saved, user, byName, 'rejected');
    return saved;
  }

  private async tellRequester(a: ExtraSaleAmendment, user: ActingUser, byName: string | null, outcome: 'completed' | 'rejected'): Promise<void> {
    try {
      const target = a.submittedBy ?? a.requestedBy;
      if (!target || target === user?.id) return;
      await this.notificationService.notifyUser({
        userId: target,
        type: outcome === 'completed' ? AMEND_VERIFIED_NOTIFICATION_TYPE : AMEND_REJECTED_NOTIFICATION_TYPE,
        title:
          outcome === 'completed'
            ? `Your amendment of extra sale ${a.exNumber} was approved and applied`
            : `Your amendment of extra sale ${a.exNumber} was declined`,
        message:
          [byName ? `${outcome === 'completed' ? 'Approved' : 'Declined'} by ${byName}` : null, a.reviewNote].filter(Boolean).join(' — ') || undefined,
        link: '/extra-sales',
      });
    } catch (err) {
      this.logger.warn(`${outcome}-notification of amendment ${a.id} failed: ${(err as Error)?.message}`);
    }
  }
}
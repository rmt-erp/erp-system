import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, hasSuperAdminRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { ExtraSale } from '../entities/extra-sales.entity';
import { ExtraSaleAmendment } from '../entities/extra-sale-amendment.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus, isOpenTaskStatus } from '../entities/booking-task.entity';

type ActingUser = { id?: string; roles?: string[]; firstName?: string; lastName?: string; email?: string } | null | undefined;

/**
 * The task sent to the Super Admin(s) for every extra-sale amendment request starts with this text. The front end
 * recognises the task by it (frontend/src/lib/extra-sales-verification.ts) and shows its "Review request" button —
 * keep the two in step. (Different from the "Verification approval required" task of a NEW extra sale.)
 */
export const EXTRA_SALE_AMEND_TASK_PREFIX = 'Amendment approval required';
const AMEND_REQUEST_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_request';
const AMEND_APPROVED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_approved';
const AMEND_DECLINED_NOTIFICATION_TYPE = 'booking_task_extra_sale_amend_declined';

/** An amendment that is still "in play": asked for, or approved but not yet edited. Only one may exist per extra sale. */
const OPEN_STATUSES = ['pending', 'approved'] as const;

/** Same loose match as `isSalesDepartment` in the extra sales service / front end (hooks/use-is-sales.ts). */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

const nameOf = (u: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined): string | null =>
  [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.email || null;

/**
 * Extra Sales — amendments (request → Super Admin approval → edit → log).
 *
 * This service owns the first half of the flow:
 *   • request  — a Sales user (or the Super Admin) asks to amend an APPROVED extra sale, with a reason. The Super Admin(s)
 *                get a task on the extra sale's companion booking and an in-app notification.
 *   • approve / decline — Super Admin only. Closes the task and tells the requester.
 *   • cancel   — the requester withdraws a request that has not been decided yet.
 *   • reads    — by extra sale, by booking (QT booking or companion booking), and one by id.
 *
 * It never changes the extra sale itself.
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
    private readonly notificationService: NotificationService,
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

  /** Closes the approval task of an amendment. Best-effort — the decision itself is already saved. */
  private async closeApprovalTask(a: ExtraSaleAmendment, user: ActingUser, byName: string | null): Promise<void> {
    try {
      const taskRepo = this.repo.manager.getRepository(BookingTask);
      const candidates = a.extraBookingId ? await taskRepo.find({ where: { bookingId: a.extraBookingId } }) : [];
      const open = candidates.filter(
        (t) =>
          isOpenTaskStatus(t.status) &&
          (t.id === a.approvalTaskId || (t.title ?? '').startsWith(`${EXTRA_SALE_AMEND_TASK_PREFIX}: extra sale ${a.exNumber}`)),
      );
      for (const t of open) {
        t.status = BookingTaskStatus.DONE;
        t.completedAt = new Date();
        t.resolvedById = user?.id ?? null;
        t.resolvedByName = byName;
        await taskRepo.save(t);
      }
    } catch (err) {
      this.logger.warn(`closing the approval task of amendment ${a.id} failed: ${(err as Error)?.message}`);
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
    if (a.status !== 'pending') throw new BadRequestException(`This amendment is already ${a.status} and can no longer be withdrawn`);

    a.status = 'cancelled';
    const saved = await this.repo.save(a);
    await this.closeApprovalTask(saved, user, nameOf(user));
    return saved;
  }
}
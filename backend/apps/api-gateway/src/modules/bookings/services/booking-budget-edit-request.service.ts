import { randomUUID } from 'crypto';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, Role, UserRole, hasAdminTierRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Booking } from '../entities/booking.entity';
import { BookingTask, BookingTaskPriority, BookingTaskStatus } from '../entities/booking-task.entity';
import { BookingsService } from './bookings.service';
import { BookingBudgetService } from './booking-budget.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { ApplyBudgetEditDto, CreateBudgetEditRequestDto } from '../dto/budget-edit-request.dto';
import { HEADER_ROW_KEY, LOCKED_HEADER_FIELDS, LockedBudgetField, LockedHeaderField, PERSON_DETAILS } from '../utils/budget-edit-lock.util';
import { updateBudgetData } from '../utils/budget-data.util';
import { sendTaskAssignmentEmails } from '../../shared/task-assignment-email';

type EditField = LockedBudgetField | LockedHeaderField;

export interface BudgetEditRequest {
  id: string;
  kind: 'preliminary' | 'final';
  rowKey: string;
  rowLabel: string;
  fields: EditField[];
  /** Approved columns not yet updated — the only ones still unlocked. */
  remaining: EditField[];
  /** What was saved through this approval. */
  applied: Partial<Record<EditField, number | string>>;
  note: string;
  status: 'pending' | 'approved' | 'rejected' | 'used';
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  decidedByName?: string;
  decidedAt?: string;
  taskId?: string;
}

// TDS / TDS % are no longer locked; their names stay for requests made before that.
const FIELD_LABEL: Record<string, string> = {
  quantity: 'Qty', days: 'Days', rate: 'Base rate', tdsMode: 'TDS', tdsRate: 'TDS %',
  company: 'Company', supplierAgency: 'Supplier agency', qtNumber: 'QT reference number', paymentTerms: 'Payment terms',
  roomRequired: 'Room required', porterRequired: 'Porter required', preparedBy: 'Budget prepared by',
  tourLeader: 'Name of the tour leader', ceoLeader: 'CEO / leader / guide', ceoPhone: 'Phone no (CEO / leader / guide)',
  ceoPan: 'PAN no (CEO / leader / guide)', bankDetails: 'Bank details', assistantGuide: 'Assistant guide',
  assistantPhone: 'Phone no (assistant guide)', assistantPan: 'PAN no (assistant guide)',
};
const isHeaderField = (f: string): f is LockedHeaderField => (LOCKED_HEADER_FIELDS as readonly string[]).includes(f);
const labels = (fields: EditField[]) => fields.map((f) => FIELD_LABEL[f]).join(', ');

/** Closed requests kept on a booking. */
const MAX_CLOSED = 100;

const userIdOf = (user?: RequestUser) => String((user as any)?.id ?? '');

function checkValue(field: EditField, value: unknown): number | string {
  if (isHeaderField(field)) {
    if (typeof value !== 'string' || value.length > 500) throw new BadRequestException(`Enter a valid value for ${FIELD_LABEL[field]}`);
    return value.trim();
  }
  const max = 1_000_000_000;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new BadRequestException(`Enter a valid value for ${FIELD_LABEL[field]}`);
  }
  return value;
}

/** Request → approve → update once → locked again, for the locked columns of a budget row. */
@Injectable()
export class BookingBudgetEditRequestService {
  private readonly logger = new Logger(BookingBudgetEditRequestService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingTask) private readonly taskRepo: Repository<BookingTask>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(UserRole) private readonly userRoleRepo: Repository<UserRole>,
    private readonly bookingsService: BookingsService,
    private readonly budgetService: BookingBudgetService,
    private readonly notificationService: NotificationService,
  ) {}

  private requestsOf(data: Record<string, any>): BudgetEditRequest[] {
    return Array.isArray(data.editRequests) ? (data.editRequests as BudgetEditRequest[]) : [];
  }

  private async admins() {
    const roleIds = (await this.roleRepo.find()).filter((r) => hasAdminTierRole([r.name])).map((r) => r.id);
    const links = roleIds.length ? await this.userRoleRepo.find({ where: { roleId: In(roleIds) }, select: ['userId'] }) : [];
    const ids = [...new Set(links.map((l) => l.userId))];
    return ids.length ? this.userRepo.find({ where: { id: In(ids), isActive: true } }) : [];
  }

  private nameOf(u?: User | null): string {
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.email || 'A user';
  }

  /** A notification that fails must not undo what was already saved. */
  private async notify(userId: string, type: string, title: string, message: string, link: string) {
    try {
      await this.notificationService.notifyUser({ userId, type, title, message, link });
    } catch (err) {
      this.logger.warn(`Budget edit notification failed: ${(err as Error).message}`);
    }
  }

  async create(bookingId: string, dto: CreateBudgetEditRequestDto, user?: RequestUser) {
    await this.budgetService.assertMayEdit(user as any);
    // Top section boxes are asked for under the "header" key, row columns under their row's key — never mixed.
    if (dto.fields.some((f) => isHeaderField(f) !== (dto.rowKey === HEADER_ROW_KEY))) {
      throw new BadRequestException('This field cannot be requested for this row');
    }
    const booking = await this.bookingsService.findOne(bookingId, user);
    const admins = await this.admins();
    if (!admins.length) throw new BadRequestException('No active Super Admin / Admin user was found');
    const me = await this.userRepo.findOne({ where: { id: userIdOf(user) } });
    const by = this.nameOf(me);

    const request: BudgetEditRequest = {
      id: randomUUID(), kind: dto.kind, rowKey: dto.rowKey, rowLabel: dto.rowLabel,
      fields: dto.fields, remaining: [], applied: {}, note: dto.note?.trim() ?? '',
      status: 'pending', requestedById: userIdOf(user), requestedByName: by, requestedAt: new Date().toISOString(),
    };
    await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      if (dto.kind === 'preliminary' && data.prelimReview?.status === 'approved') {
        throw new ForbiddenException('The preliminary budget is approved and locked');
      }
      const all = this.requestsOf(data);
      // Each column is requested on its own: only the same column of the same row cannot be asked for twice.
      if (all.some((r) => r.status === 'pending' && r.kind === dto.kind && r.rowKey === dto.rowKey && r.requestedById === request.requestedById && r.fields.some((f) => dto.fields.includes(f)))) {
        throw new BadRequestException('A request for this column is already waiting for approval');
      }
      const open = all.filter((r) => r.status === 'pending' || r.status === 'approved');
      const closed = all.filter((r) => r.status === 'rejected' || r.status === 'used').slice(-MAX_CLOSED);
      data.editRequests = [...closed, ...open, request];
    });

    const ref = booking.bookingNumber || 'a booking';
    const message = `${by} asks to update ${labels(dto.fields)} on “${dto.rowLabel}” (${dto.kind} budget of ${ref}).${request.note ? ` Reason: ${request.note}` : ''}`;
    const task = await this.taskRepo.save(
      this.taskRepo.create({
        bookingId,
        title: `Budget edit request – ${ref}`,
        description: message,
        status: BookingTaskStatus.TODO,
        priority: BookingTaskPriority.HIGH,
        departmentIds: [],
        departmentNames: [],
        assignees: admins.map((a) => ({ id: a.id, name: this.nameOf(a), email: a.email ?? null })),
        assigneeId: admins[0].id,
        assigneeName: this.nameOf(admins[0]),
        assigneeEmail: admins[0].email ?? null,
        authorId: request.requestedById,
        authorName: by,
        authorEmail: me?.email ?? null,
      }),
    );
    await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      data.editRequests = this.requestsOf(data).map((r) => (r.id === request.id ? { ...r, taskId: task.id } : r));
    });
    for (const admin of admins) {
      await this.notify(admin.id, 'budget_edit_request', `Budget edit request – ${ref}`, message, `/bookings/${bookingId}/budget?kind=${dto.kind}`);
    }
    sendTaskAssignmentEmails(this.notificationService, this.logger, {
      assignees: admins.map((a) => ({ id: a.id, name: this.nameOf(a), email: a.email })),
      actorId: request.requestedById,
      actorName: by,
      subject: `Budget edit request – ${ref}`,
      taskTitle: task.title,
      details: message,
      link: `/bookings/${bookingId}/budget?kind=${dto.kind}`,
    });
    return { ...request, taskId: task.id };
  }

  async decide(bookingId: string, requestId: string, approve: boolean, user?: RequestUser) {
    if (!hasAdminTierRole((user as any)?.roles)) throw new ForbiddenException('Only Super Admin / Admin can approve a request');
    const booking = await this.bookingsService.findOne(bookingId, user);
    const by = this.nameOf(await this.userRepo.findOne({ where: { id: userIdOf(user) } }));

    const done = await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      const found = this.requestsOf(data).find((r) => r.id === requestId);
      if (!found) throw new NotFoundException('Request not found');
      if (found.status !== 'pending') throw new BadRequestException('This request has already been decided');
      const next: BudgetEditRequest = {
        ...found, status: approve ? 'approved' : 'rejected', remaining: approve ? found.fields : [],
        decidedByName: by, decidedAt: new Date().toISOString(),
      };
      data.editRequests = this.requestsOf(data).map((r) => (r.id === requestId ? next : r));
      return next;
    });

    if (done.taskId) {
      await this.taskRepo.update(done.taskId, {
        status: approve ? BookingTaskStatus.DONE : BookingTaskStatus.CANCELLED,
        completedAt: new Date(),
        resolvedById: userIdOf(user),
        resolvedByName: by,
      });
    }
    await this.notify(
      done.requestedById,
      'budget_edit_decision',
      `Budget edit ${approve ? 'approved' : 'rejected'} – ${booking.bookingNumber || 'booking'}`,
      `${by} ${approve ? 'approved' : 'rejected'} your request to update ${labels(done.fields)} on “${done.rowLabel}”.`,
      `/bookings/${bookingId}/budget?kind=${done.kind}`,
    );
    return done;
  }

  // ── Review and approval of the preliminary budget ──

  /** Sends the saved preliminary budget to Super Admin / Admin: a task and a notification. */
  async requestReview(bookingId: string, user?: RequestUser) {
    await this.budgetService.assertMayEdit(user as any);
    const booking = await this.bookingsService.findOne(bookingId, user);
    if ((await this.budgetService.get(bookingId, user)).receiptLock.locked) {
      throw new ForbiddenException('The budget is locked until the receipt number is entered');
    }
    const admins = await this.admins();
    if (!admins.length) throw new BadRequestException('No active Super Admin / Admin user was found');
    const me = await this.userRepo.findOne({ where: { id: userIdOf(user) } });
    const by = this.nameOf(me);
    const review: Record<string, any> = {
      status: 'pending', requestedById: userIdOf(user), requestedByName: by, requestedAt: new Date().toISOString(),
    };
    await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      if (!data.preliminary) throw new BadRequestException('Save the preliminary budget first');
      // A rejected budget can be sent again.
      if (data.prelimReview && data.prelimReview.status !== 'rejected') {
        throw new BadRequestException('The preliminary budget is already waiting for review or approved');
      }
      data.prelimReview = review;
    });

    const ref = booking.bookingNumber || 'a booking';
    const message = `${by} asks you to review and approve the preliminary budget of ${ref}.`;
    const task = await this.taskRepo.save(
      this.taskRepo.create({
        bookingId,
        title: `Review preliminary budget – ${ref}`,
        description: message,
        status: BookingTaskStatus.TODO,
        priority: BookingTaskPriority.HIGH,
        departmentIds: [],
        departmentNames: [],
        assignees: admins.map((a) => ({ id: a.id, name: this.nameOf(a), email: a.email ?? null })),
        assigneeId: admins[0].id,
        assigneeName: this.nameOf(admins[0]),
        assigneeEmail: admins[0].email ?? null,
        authorId: review.requestedById,
        authorName: by,
        authorEmail: me?.email ?? null,
      }),
    );
    await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      if (data.prelimReview) data.prelimReview = { ...data.prelimReview, taskId: task.id };
    });
    for (const admin of admins) {
      await this.notify(admin.id, 'budget_review_request', `Review preliminary budget – ${ref}`, message, `/bookings/${bookingId}/budget?kind=preliminary`);
    }
    sendTaskAssignmentEmails(this.notificationService, this.logger, {
      assignees: admins.map((a) => ({ id: a.id, name: this.nameOf(a), email: a.email })),
      actorId: review.requestedById,
      actorName: by,
      subject: `Review preliminary budget – ${ref}`,
      taskTitle: task.title,
      details: message,
      link: `/bookings/${bookingId}/budget?kind=preliminary`,
    });
    return { ...review, taskId: task.id };
  }

  /**
   * Approves and locks the preliminary budget. `payload` is what the approver had on screen: `model` (the preview)
   * and `items` (the budget lines). Both are kept so later price or itinerary changes do not alter the approved figures.
   */
  async approveReview(bookingId: string, payload: Record<string, any>, user?: RequestUser) {
    if (!hasAdminTierRole((user as any)?.roles)) throw new ForbiddenException('Only Super Admin / Admin can approve the budget');
    const booking = await this.bookingsService.findOne(bookingId, user);
    if ((await this.budgetService.get(bookingId, user)).receiptLock.locked) {
      throw new ForbiddenException('The budget is locked until the receipt number is entered');
    }
    const { model, items } = payload ?? {};
    if (!model || model.kind !== 'preliminary' || !Array.isArray(items) || !items.length) {
      throw new BadRequestException('There is nothing to approve');
    }
    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 1_000_000) throw new BadRequestException('Budget is too large to save');
    const by = this.nameOf(await this.userRepo.findOne({ where: { id: userIdOf(user) } }));

    const openTasks: string[] = [];
    const review = await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      if (!data.preliminary) throw new BadRequestException('Save the preliminary budget first');
      if (data.prelimReview?.status === 'approved') throw new BadRequestException('This budget is already approved');
      // The approved figures are written onto the saved lines, so the final budget starts from them.
      const edits: Record<string, any> = { ...data.preliminary.edits };
      for (const it of items) {
        const key = String(it?.key ?? '');
        if (!key || key.startsWith('custom:')) continue;
        edits[key] = { ...edits[key], quantity: it.quantity, days: it.days, rate: it.rate, tdsMode: it.tdsMode, tdsRate: it.tdsRate };
      }
      data.preliminary = { ...data.preliminary, edits, model };
      // The task of a rejected request is already closed.
      if (data.prelimReview?.status === 'pending' && data.prelimReview.taskId) openTasks.push(data.prelimReview.taskId);
      // Unlock requests of the preliminary budget have nothing left to unlock.
      data.editRequests = this.requestsOf(data).map((r) => {
        if (r.kind !== 'preliminary' || (r.status !== 'pending' && r.status !== 'approved')) return r;
        if (r.status === 'pending' && r.taskId) openTasks.push(r.taskId);
        return { ...r, status: r.status === 'pending' ? ('rejected' as const) : ('used' as const), remaining: [] };
      });
      data.prelimReview = {
        ...data.prelimReview, status: 'approved', approvedById: userIdOf(user), approvedByName: by,
        approvedAt: new Date().toISOString(), model, items,
      };
      return data.prelimReview;
    });

    for (const taskId of openTasks) {
      await this.taskRepo.update(taskId, {
        status: BookingTaskStatus.DONE, completedAt: new Date(), resolvedById: userIdOf(user), resolvedByName: by,
      });
    }
    if (review.requestedById) {
      const ref = booking.bookingNumber || 'booking';
      await this.notify(
        review.requestedById, 'budget_review_approved', `Preliminary budget approved – ${ref}`,
        `${by} approved the preliminary budget. The final budget is now open.`,
        `/bookings/${bookingId}/budget?kind=final`,
      );
    }
    return review;
  }

  /** Rejects a preliminary budget that is waiting for review. It stays editable and can be sent again. */
  async rejectReview(bookingId: string, user?: RequestUser) {
    if (!hasAdminTierRole((user as any)?.roles)) throw new ForbiddenException('Only Super Admin / Admin can reject the budget');
    const booking = await this.bookingsService.findOne(bookingId, user);
    const by = this.nameOf(await this.userRepo.findOne({ where: { id: userIdOf(user) } }));

    const review = await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      if (data.prelimReview?.status !== 'pending') throw new BadRequestException('This budget is not waiting for review');
      data.prelimReview = {
        ...data.prelimReview, status: 'rejected', rejectedById: userIdOf(user), rejectedByName: by,
        rejectedAt: new Date().toISOString(),
      };
      return data.prelimReview;
    });

    if (review.taskId) {
      await this.taskRepo.update(review.taskId, {
        status: BookingTaskStatus.CANCELLED, completedAt: new Date(), resolvedById: userIdOf(user), resolvedByName: by,
      });
    }
    if (review.requestedById) {
      const ref = booking.bookingNumber || 'booking';
      await this.notify(
        review.requestedById, 'budget_review_rejected', `Preliminary budget rejected – ${ref}`,
        `${by} rejected the preliminary budget. Update it and send it for review again.`,
        `/bookings/${bookingId}/budget?kind=preliminary`,
      );
    }
    return review;
  }

  /** Saves one approved value and locks that column again. */
  async apply(bookingId: string, requestId: string, dto: ApplyBudgetEditDto, user?: RequestUser) {
    await this.budgetService.assertMayEdit(user as any);
    await this.bookingsService.findOne(bookingId, user);
    // Refused while the budget is locked for a missing receipt number.
    if ((await this.budgetService.get(bookingId, user)).receiptLock.locked) {
      throw new ForbiddenException('The budget is locked until the receipt number is entered');
    }
    const value = checkValue(dto.field, dto.value);

    return updateBudgetData(this.bookingRepo, bookingId, (data) => {
      const found = this.requestsOf(data).find((r) => r.id === requestId);
      if (!found) throw new NotFoundException('Request not found');
      if (found.requestedById !== userIdOf(user) || found.status !== 'approved' || !found.remaining.includes(dto.field)) {
        throw new ForbiddenException('This column is locked. Send a new request to update it.');
      }
      if (found.kind === 'preliminary' && data.prelimReview?.status === 'approved') {
        throw new ForbiddenException('The preliminary budget is approved and locked');
      }
      const budget = { ...(data[found.kind] ?? {}) };
      const dependants = isHeaderField(dto.field) ? PERSON_DETAILS[dto.field] ?? [] : [];
      if (isHeaderField(dto.field)) {
        const header: Record<string, any> = { ...budget.header };
        // Another person: the previous one's phone / PAN / bank details must not stay.
        if (header[dto.field] !== value) for (const d of dependants) header[d] = '';
        header[dto.field] = value;
        budget.header = header;
      } else if (found.rowKey.startsWith('custom:')) {
        const custom: any[] = Array.isArray(budget.custom) ? budget.custom : [];
        if (!custom.some((c) => c?.key === found.rowKey)) throw new BadRequestException('This row is no longer in the budget');
        budget.custom = custom.map((c) => (c?.key === found.rowKey ? { ...c, [dto.field]: value } : c));
      } else {
        budget.edits = { ...budget.edits, [found.rowKey]: { ...budget.edits?.[found.rowKey], [dto.field]: value } };
      }
      // The stored document is now out of date; the next save from the budget page writes a new one.
      delete budget.model;
      data[found.kind] = budget;
      const remaining = found.remaining.filter((f) => f !== dto.field);
      const next: BudgetEditRequest = {
        ...found, remaining, applied: { ...found.applied, [dto.field]: value }, status: remaining.length ? 'approved' : 'used',
      };
      data.editRequests = this.requestsOf(data).map((r) => {
        if (r.id === requestId) return next;
        if (r.kind !== found.kind || !dependants.length) return r;
        const applied = { ...r.applied };
        for (const d of dependants) delete applied[d];
        return { ...r, applied };
      });
      return next;
    });
  }
}
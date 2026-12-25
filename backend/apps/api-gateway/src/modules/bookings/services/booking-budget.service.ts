import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, Role, UserRole, hasAdminTierRole, hasSalesAdminRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Agent } from '../../inventory/entities/inventory.entity';
import { isUsableReceiptNo, receiptNoOf, requiresReceiptNumber } from '../utils/budget-receipt-lock.util';
import { Booking } from '../entities/booking.entity';
import { keepLockedHeader, keepLockedValues } from '../utils/budget-edit-lock.util';
import { updateBudgetData } from '../utils/budget-data.util';
import { BookingsService } from './bookings.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { BUDGET_KINDS, BudgetKindValue } from '../dto/update-booking-budget.dto';

/** Same loose match as `isSalesDepartment` in the front end (hooks/use-is-sales.ts) — keep the two in step. */
const isSalesDepartment = (dept: { code?: string | null; name?: string | null } | null | undefined): boolean =>
  [dept?.code, dept?.name]
    .map((v) => (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .some((k) => k.includes('sales'));

/** Biggest budget JSON accepted per kind (a trip with hundreds of rows is still far below this). */
const MAX_BUDGET_BYTES = 1_000_000;

/** A second "please enter the receipt number" request for a booking is not sent within this time. */
const REQUEST_COOLDOWN_MS = 60 * 60 * 1000;

/**
 * The Preliminary / Final budget of a booking ("Generate budget" on the booking page).
 *
 * Deliberately separate from BookingsService#update, like invoice tracking: budgets are prepared by the
 * accounts / operations people around and after the trip — when the booking is confirmed and locked, and
 * not by the booking's creator — so the edit-lock and creator rules must not apply here. Visibility is
 * still enforced through BookingsService#findOne.
 */
@Injectable()
export class BookingBudgetService {
  constructor(
    @InjectRepository(Booking) private readonly bookingRepository: Repository<Booking>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly bookingsService: BookingsService,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(UserRole) private readonly userRoleRepo: Repository<UserRole>,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Who may add / edit / remove a budget: the admin tier (Super Admin / Admin), Sales Admin and the Sales department.
   * Everyone else who can open the booking can only read it (view-only on the budget page).
   */
  async assertMayEdit(user?: { id?: string; roles?: string[] } | null): Promise<void> {
    if (hasAdminTierRole(user?.roles) || hasSalesAdminRole(user?.roles)) return;
    const dbUser = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
    if (isSalesDepartment(dbUser?.department ?? null)) return;
    throw new ForbiddenException('Only the Sales department or an admin can edit a budget');
  }

  private assertKind(kind: string): asserts kind is BudgetKindValue {
    if (!(BUDGET_KINDS as readonly string[]).includes(kind)) {
      throw new BadRequestException(`kind must be one of: ${BUDGET_KINDS.join(', ')}`);
    }
  }

  /**
   * The agent's payment terms (agent by id, else by name for older bookings — as ExtraSalesService#agentOf does).
   * Errors are not swallowed: if the agent cannot be read, the budget must not open unlocked.
   */
  private async agentPaymentTerms(booking: Booking): Promise<string> {
    const agents = this.bookingRepository.manager.getRepository(Agent);
    let agent: Agent | null = booking.agentId ? await agents.findOne({ where: { id: booking.agentId } }) : null;
    if (!agent && booking.agentName?.trim()) {
      agent = await agents
        .createQueryBuilder('a')
        .where('LOWER(TRIM(a.name)) = LOWER(TRIM(:n))', { n: booking.agentName })
        .getOne();
    }
    return agent?.paymentTerms?.trim() ?? '';
  }

  private async receiptLockOf(booking: Booking) {
    const data = (booking.budgetData ?? {}) as Record<string, any>;
    const paymentTerms = await this.agentPaymentTerms(booking);
    const applies = requiresReceiptNumber(paymentTerms);
    const receiptNo = receiptNoOf(data);
    return {
      paymentTerms,
      applies,
      // Payment terms never block the budget; the receipt number can be entered at any time.
      locked: false,
      receiptNo,
      request: (data.receiptRequest ?? null) as { at: string; by: string } | null,
    };
  }

  private async userName(user?: RequestUser): Promise<string> {
    const id = (user as any)?.id;
    const u = id ? await this.userRepo.findOne({ where: { id } }) : null;
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.email || 'A user';
  }

  async get(id: string, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(id, currentUser);
    const data = (booking.budgetData ?? {}) as Record<string, any>;
    const receiptLock = await this.receiptLockOf(booking);
    // While locked the budgets themselves are not sent at all.
    if (receiptLock.locked) return { preliminary: null, final: null, receiptLock, editRequests: [] };
    return { preliminary: data.preliminary ?? null, final: data.final ?? null, receiptLock, editRequests: data.editRequests ?? [], prelimReview: data.prelimReview ?? null };
  }

  async save(id: string, kind: string, budget: Record<string, any> | null | undefined, currentUser?: RequestUser) {
    this.assertKind(kind);
    // `model` is the finished budget document shown by "View budget". It is optional: drop it when it is not usable,
    // or when it would push the budget over the size limit, so saving the budget itself never fails because of it.
    if (budget && 'model' in budget) {
      const { model, ...rest } = budget;
      const usable = model?.kind === kind && !!model.header && !!model.sections && Array.isArray(model.days);
      if (!usable || Buffer.byteLength(JSON.stringify(budget), 'utf8') > MAX_BUDGET_BYTES) budget = rest;
    }
    if (budget && Buffer.byteLength(JSON.stringify(budget), 'utf8') > MAX_BUDGET_BYTES) {
      throw new BadRequestException('Budget is too large to save');
    }
    const booking = await this.bookingsService.findOne(id, currentUser);
    const lock = await this.receiptLockOf(booking);
    if (lock.locked) {
      throw new ForbiddenException('Payment terms conflict: the budget is locked until Super Admin / Admin enters the receipt number');
    }
    const isAdmin = hasAdminTierRole((currentUser as any)?.roles);
    if (!budget && !isAdmin) throw new ForbiddenException('Only Super Admin / Admin can clear a budget');
    const userName = budget ? await this.userName(currentUser) : '';
    return updateBudgetData(this.bookingRepository, id, (next) => {
      // An approved preliminary budget is locked for everyone; the final budget opens with that approval.
      // (A final budget saved before this rule stays open.)
      const approved = next.prelimReview?.status === 'approved';
      if (kind === 'preliminary' && approved) throw new ForbiddenException('The preliminary budget is approved and locked');
      if (kind === 'final' && budget && !approved && !next.final) {
        throw new ForbiddenException('The final budget opens after the preliminary budget is approved');
      }
      if (lock.applies) {
        // Kept apart from the two budgets, so clearing or re-saving a budget cannot lose or change it.
        next.receipt = { ...next.receipt, number: lock.receiptNo };
        if (budget) budget = { ...budget, header: { ...budget.header, receiptNo: lock.receiptNo } };
      }
      if (budget) {
        // Locked columns (Qty, Days, Base rate) change only for admins or through an approved request.
        if (!isAdmin) budget = keepLockedValues(budget, next[kind] ?? null, kind === 'final' ? next.preliminary ?? null : null);
        // Top section: locked for non-admins. "Budget prepared by" is whoever first saved this budget.
        const was = next[kind]?.header;
        const header = isAdmin
          ? { ...budget.header, preparedBy: String(budget.header?.preparedBy ?? '').trim() || was?.preparedBy || userName }
          : keepLockedHeader(budget.header, was, userName);
        const model = budget.model;
        // Set once, when the budget is first saved. Budgets saved before this have neither.
        const created = next[kind]
          ? { createdAt: next[kind].createdAt, createdByName: next[kind].createdByName }
          : { createdAt: new Date().toISOString(), createdByName: userName };
        next[kind] = {
          ...budget,
          ...created,
          header,
          // The stored document shows the same preparer and receipt number as the saved budget.
          ...(model
            ? { model: { ...model, header: { ...model.header, preparedBy: header.preparedBy || model.header.preparedBy, receiptNo: header.receiptNo || model.header.receiptNo } } }
            : {}),
          savedAt: new Date().toISOString(),
          savedBy: currentUser ? ((currentUser as any).name ?? (currentUser as any).email ?? (currentUser as any).id ?? null) : null,
        };
      } else {
        delete next[kind];
      }
      return { [kind]: next[kind] ?? null };
    });
  }

  async setReceiptNumber(id: string, receiptNo: string, currentUser?: RequestUser) {
    if (!hasAdminTierRole((currentUser as any)?.roles)) {
      throw new ForbiddenException('Only Super Admin / Admin can update the receipt number');
    }
    const number = receiptNo.trim();
    if (!isUsableReceiptNo(number)) throw new BadRequestException('Enter a valid receipt number');

    const booking = await this.bookingsService.findOne(id, currentUser);
    if (!requiresReceiptNumber(await this.agentPaymentTerms(booking))) {
      throw new BadRequestException('This booking does not have "before arrival" payment terms');
    }
    const next: Record<string, any> = { ...((booking.budgetData ?? {}) as Record<string, any>) };
    next.receipt = { number, updatedAt: new Date().toISOString(), updatedBy: await this.userName(currentUser) };
    delete next.receiptRequest;
    // Budgets already saved show the same number.
    for (const kind of BUDGET_KINDS) {
      if (next[kind]) next[kind] = { ...next[kind], header: { ...next[kind].header, receiptNo: number } };
      const model = next[kind]?.model;
      if (model) next[kind].model = { ...model, header: { ...model.header, receiptNo: number } };
    }
    booking.budgetData = next;
    await this.bookingRepository.save(booking);
    return this.receiptLockOf(booking);
  }

  async requestReceiptNumber(id: string, currentUser?: RequestUser) {
    const booking = await this.bookingsService.findOne(id, currentUser);
    const lock = await this.receiptLockOf(booking);
    if (!lock.locked) throw new BadRequestException('This budget is not locked');
    if (lock.request && Date.now() - new Date(lock.request.at).getTime() < REQUEST_COOLDOWN_MS) return lock;

    const roleIds = (await this.roleRepo.find()).filter((r) => hasAdminTierRole([r.name])).map((r) => r.id);
    const links = roleIds.length ? await this.userRoleRepo.find({ where: { roleId: In(roleIds) }, select: ['userId'] }) : [];
    const userIds = [...new Set(links.map((l) => l.userId))];
    const admins = userIds.length
      ? await this.userRepo.find({ where: { id: In(userIds), isActive: true }, select: ['id'] })
      : [];
    if (!admins.length) throw new BadRequestException('No active Super Admin / Admin user was found');

    const by = await this.userName(currentUser);
    const label = booking.bookingNumber || 'a booking';
    for (const admin of admins) {
      await this.notificationService.notifyUser({
        userId: admin.id,
        type: 'budget_receipt_request',
        title: `Receipt number needed for ${label}`,
        message: `${by} asks you to update the receipt number. Payment terms are "${lock.paymentTerms}", so the budget is locked.`,
        link: `/bookings/${booking.id}/budget?kind=preliminary`,
      });
    }
    const next: Record<string, any> = { ...((booking.budgetData ?? {}) as Record<string, any>) };
    next.receiptRequest = { at: new Date().toISOString(), by };
    booking.budgetData = next;
    await this.bookingRepository.save(booking);
    return this.receiptLockOf(booking);
  }
}
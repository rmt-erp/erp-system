import { randomUUID } from 'crypto';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, Role, UserRole, hasAdminTierRole } from '@app/auth';
import { NotificationService } from '@app/notification';
import { Booking } from '../entities/booking.entity';
import { BookingBudgetService } from './booking-budget.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { AddBudgetCommentDto } from '../dto/budget-comment.dto';
import { BUDGET_KINDS, BudgetKindValue } from '../dto/update-booking-budget.dto';
import { updateBudgetData } from '../utils/budget-data.util';

export interface BudgetCommentMessage {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  type: 'comment' | 'resolved' | 'reopened';
  createdAt: string;
}

export interface BudgetCommentThread {
  id: string;
  rowKey: string;
  label: string;
  status: 'open' | 'resolved';
  messages: BudgetCommentMessage[];
}

const MAX_THREADS = 1000;
const MAX_MESSAGES = 200;

const userIdOf = (user?: RequestUser) => String((user as any)?.id ?? '');

/**
 * Comment threads on the rows and sections of a budget. Kept on the booking under `budgetData.comments[kind]`, apart
 * from the budgets themselves, so saving or clearing a budget cannot change them. The Preliminary and the Final budget
 * each have their own. Anyone who can open the booking's budget may comment and resolve.
 */
@Injectable()
export class BookingBudgetCommentService {
  private readonly logger = new Logger(BookingBudgetCommentService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(UserRole) private readonly userRoleRepo: Repository<UserRole>,
    private readonly budgetService: BookingBudgetService,
    private readonly notificationService: NotificationService,
  ) {}

  private assertKind(kind: string): asserts kind is BudgetKindValue {
    if (!(BUDGET_KINDS as readonly string[]).includes(kind)) {
      throw new BadRequestException(`kind must be one of: ${BUDGET_KINDS.join(', ')}`);
    }
  }

  /** Visibility of the booking, and whether the budget is locked for a missing receipt number. */
  private async isLocked(bookingId: string, user?: RequestUser) {
    return (await this.budgetService.get(bookingId, user)).receiptLock.locked;
  }

  private async assertOpen(bookingId: string, user?: RequestUser) {
    if (!userIdOf(user)) throw new ForbiddenException('Sign in to comment');
    if (await this.isLocked(bookingId, user)) throw new ForbiddenException('The budget is locked until the receipt number is entered');
  }

  private threadsOf(data: Record<string, any>, kind: BudgetKindValue): BudgetCommentThread[] {
    const list = data.comments?.[kind];
    return Array.isArray(list) ? list : [];
  }

  private async nameOf(user?: RequestUser): Promise<string> {
    const u = await this.userRepo.findOne({ where: { id: userIdOf(user) } });
    return [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.email || 'A user';
  }

  private message(user: RequestUser | undefined, authorName: string, text: string, type: BudgetCommentMessage['type']): BudgetCommentMessage {
    return { id: randomUUID(), authorId: userIdOf(user), authorName, text, type, createdAt: new Date().toISOString() };
  }

  async list(bookingId: string, kind: string, user?: RequestUser) {
    this.assertKind(kind);
    if (await this.isLocked(bookingId, user)) return [];
    const row = await this.bookingRepo.findOne({ where: { id: bookingId }, select: ['id', 'budgetData'] });
    return this.threadsOf((row?.budgetData ?? {}) as Record<string, any>, kind);
  }

  /** Adds a comment, creating the thread on first use. A comment on a resolved thread reopens it. */
  async add(bookingId: string, kind: string, dto: AddBudgetCommentDto, user?: RequestUser) {
    this.assertKind(kind);
    await this.assertOpen(bookingId, user);
    const text = dto.text.trim();
    if (!text) throw new BadRequestException('Write a comment first');
    const by = await this.nameOf(user);

    const thread = await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      const all = this.threadsOf(data, kind);
      const found = all.find((t) => t.rowKey === dto.rowKey);
      if (!found && all.length >= MAX_THREADS) throw new BadRequestException('This budget has too many comment threads');
      if (found && found.messages.length >= MAX_MESSAGES) throw new BadRequestException('This thread is full');
      const next: BudgetCommentThread = {
        id: found?.id ?? randomUUID(),
        rowKey: dto.rowKey,
        label: dto.label,
        status: 'open',
        messages: [...(found?.messages ?? []), this.message(user, by, text, 'comment')],
      };
      data.comments = { ...data.comments, [kind]: found ? all.map((t) => (t.id === next.id ? next : t)) : [...all, next] };
      return next;
    });
    void this.notify(bookingId, kind, thread, user, `${by} commented on “${thread.label}”`, text);
    return thread;
  }

  async setResolved(bookingId: string, kind: string, threadId: string, resolved: boolean, user?: RequestUser) {
    this.assertKind(kind);
    await this.assertOpen(bookingId, user);
    const by = await this.nameOf(user);
    const status = resolved ? 'resolved' : 'open';

    let changed = false;
    const thread = await updateBudgetData(this.bookingRepo, bookingId, (data) => {
      const all = this.threadsOf(data, kind);
      const found = all.find((t) => t.id === threadId);
      if (!found) throw new NotFoundException('Comment thread not found');
      if (found.status === status) return found;
      changed = true;
      const next: BudgetCommentThread = {
        ...found,
        status,
        messages: [...found.messages, this.message(user, by, resolved ? 'marked as resolved' : 'reopened', resolved ? 'resolved' : 'reopened')],
      };
      data.comments = { ...data.comments, [kind]: all.map((t) => (t.id === threadId ? next : t)) };
      return next;
    });
    if (changed) void this.notify(bookingId, kind, thread, user, `${by} ${resolved ? 'resolved' : 'reopened'} the comments on “${thread.label}”`);
    return thread;
  }

  /** The author or Super Admin / Admin. A thread with no comments left is removed. */
  async remove(bookingId: string, kind: string, threadId: string, messageId: string, user?: RequestUser) {
    this.assertKind(kind);
    await this.assertOpen(bookingId, user);
    const isAdmin = hasAdminTierRole((user as any)?.roles);

    return updateBudgetData(this.bookingRepo, bookingId, (data) => {
      const all = this.threadsOf(data, kind);
      const found = all.find((t) => t.id === threadId);
      const message = found?.messages.find((m) => m.id === messageId && m.type === 'comment');
      if (!found || !message) throw new NotFoundException('Comment not found');
      if (!isAdmin && message.authorId !== userIdOf(user)) throw new ForbiddenException('You can only delete your own comment');
      const messages = found.messages.filter((m) => m.id !== messageId);
      const keep = messages.some((m) => m.type === 'comment');
      data.comments = {
        ...data.comments,
        [kind]: keep ? all.map((t) => (t.id === threadId ? { ...t, messages } : t)) : all.filter((t) => t.id !== threadId),
      };
      return { success: true };
    });
  }

  /** In-app notice to the people in the thread and Super Admin / Admin. Best-effort: the comment is already saved. */
  private async notify(bookingId: string, kind: BudgetKindValue, thread: BudgetCommentThread, user: RequestUser | undefined, title: string, message?: string) {
    try {
      const roleIds = (await this.roleRepo.find()).filter((r) => hasAdminTierRole([r.name])).map((r) => r.id);
      const links = roleIds.length ? await this.userRoleRepo.find({ where: { roleId: In(roleIds) }, select: ['userId'] }) : [];
      const ids = new Set([...links.map((l) => l.userId), ...thread.messages.map((m) => m.authorId)].filter(Boolean));
      ids.delete(userIdOf(user));
      if (!ids.size) return;
      const users = await this.userRepo.find({ where: { id: In([...ids]), isActive: true }, select: ['id'] });
      for (const u of users) {
        await this.notificationService.notifyUser({
          userId: u.id, type: 'budget_comment', title, message, link: `/bookings/${bookingId}/budget?kind=${kind}`,
        });
      }
    } catch (err) {
      this.logger.warn(`Budget comment notification failed: ${(err as Error).message}`);
    }
  }
}
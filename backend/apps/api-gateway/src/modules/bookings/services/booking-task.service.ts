import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingTask, BookingTaskStatus, BookingTaskPriority } from '../entities/booking-task.entity';
import { Booking } from '../entities/booking.entity';
import { CreateTaskDto, UpdateTaskDto } from '../dto/task.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { User } from '@app/auth';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl } from '@app/common';
import { bookingTaskHtml, bookingTaskText, BookingTaskEmailParams } from '../booking-task.templates';

interface ResolvedAssignee {
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeEmail: string | null;
}

/**
 * The booking detail page's "Communication" tab task board — what used to be
 * a plain discussion/comment thread (BookingCommentService) is now a proper
 * task list: each entry has a title, an optional description, a status
 * (todo/in_progress/done/cancelled), a priority, an optional due date, and
 * can be assigned to a specific teammate. Assigning and completing a task
 * both notify the relevant person (in-app + email), the same best-effort,
 * fire-and-forget pattern BookingCommentService used for comment/mention
 * notifications.
 */
@Injectable()
export class BookingTaskService {
  private readonly logger = new Logger(BookingTaskService.name);

  constructor(
    @InjectRepository(BookingTask)
    private readonly repo: Repository<BookingTask>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly notificationService: NotificationService,
  ) {}

  /** Full task list for a booking, oldest first — the frontend groups/sorts (open vs done, by due date) for display. */
  async history(bookingId: string): Promise<BookingTask[]> {
    return this.repo.find({ where: { bookingId }, order: { createdAt: 'ASC' } });
  }

  private async resolveAssignee(assigneeId?: string | null): Promise<ResolvedAssignee> {
    if (!assigneeId) return { assigneeId: null, assigneeName: null, assigneeEmail: null };
    const u = await this.userRepo.findOne({ where: { id: assigneeId } });
    if (!u) return { assigneeId: null, assigneeName: null, assigneeEmail: null };
    return {
      assigneeId: u.id,
      assigneeName: [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email,
      assigneeEmail: u.email,
    };
  }

  async create(bookingId: string, dto: CreateTaskDto, user?: RequestUser | null): Promise<BookingTask> {
    const authorName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null : null;
    const assignee = await this.resolveAssignee(dto.assigneeId);

    const task = this.repo.create({
      bookingId,
      title: dto.title.trim(),
      description: dto.description?.trim() || null,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      priority: dto.priority ?? BookingTaskPriority.MEDIUM,
      status: BookingTaskStatus.TODO,
      authorId: user?.id ?? null,
      authorName,
      authorEmail: user?.email ?? null,
      ...assignee,
    });
    const saved = await this.repo.save(task);

    // Fire-and-forget — the task is already saved by the time this runs,
    // notification delivery is best-effort and must never block or fail the
    // request that just succeeded (same pattern as
    // BookingCommentService#notifyComment).
    if (saved.assigneeId) void this.notifyTask(bookingId, saved, 'assigned', user ?? undefined);
    return saved;
  }

  async update(bookingId: string, id: string, dto: UpdateTaskDto, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.repo.findOne({ where: { id, bookingId } });
    if (!task) throw new NotFoundException(`Task ${id} not found on this booking`);

    const reassigned = dto.assigneeId !== undefined && dto.assigneeId !== task.assigneeId;
    const completing = dto.status === BookingTaskStatus.DONE && task.status !== BookingTaskStatus.DONE;
    const reopening = !!dto.status && dto.status !== BookingTaskStatus.DONE && task.status === BookingTaskStatus.DONE;

    if (dto.title !== undefined) task.title = dto.title.trim();
    if (dto.description !== undefined) task.description = dto.description?.trim() || null;
    if (dto.dueDate !== undefined) task.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (dto.priority !== undefined) task.priority = dto.priority;
    if (dto.status !== undefined) task.status = dto.status;
    if (reassigned) Object.assign(task, await this.resolveAssignee(dto.assigneeId));
    if (completing) task.completedAt = new Date();
    if (reopening) task.completedAt = null;

    const saved = await this.repo.save(task);
    if (reassigned && saved.assigneeId) void this.notifyTask(bookingId, saved, 'assigned', user ?? undefined);
    if (completing) void this.notifyTask(bookingId, saved, 'completed', user ?? undefined);
    return saved;
  }

  /** Convenience one-click "mark done" — same effect as update({ status: 'done' }). */
  async complete(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    return this.update(bookingId, id, { status: BookingTaskStatus.DONE }, user);
  }

  /**
   * Anyone with bookings.edit can remove a task (the controller already
   * gates this route on that permission) — unlike the old comment thread,
   * a task is a shared team to-do rather than one person's personal remark,
   * so it isn't restricted to only the original creator.
   */
  async remove(bookingId: string, id: string): Promise<{ success: true }> {
    const task = await this.repo.findOne({ where: { id, bookingId } });
    if (!task) throw new NotFoundException(`Task ${id} not found on this booking`);
    await this.repo.remove(task);
    return { success: true };
  }

  /** Roll-up used by the booking detail header/tab badge — e.g. "3/7 tasks done". */
  async summary(bookingId: string): Promise<{
    total: number; todo: number; inProgress: number; done: number; cancelled: number; overdue: number;
  }> {
    const rows = await this.history(bookingId);
    const now = new Date();
    return {
      total: rows.length,
      todo: rows.filter((r) => r.status === BookingTaskStatus.TODO).length,
      inProgress: rows.filter((r) => r.status === BookingTaskStatus.IN_PROGRESS).length,
      done: rows.filter((r) => r.status === BookingTaskStatus.DONE).length,
      cancelled: rows.filter((r) => r.status === BookingTaskStatus.CANCELLED).length,
      overdue: rows.filter((r) =>
        r.dueDate &&
        r.status !== BookingTaskStatus.DONE &&
        r.status !== BookingTaskStatus.CANCELLED &&
        new Date(r.dueDate) < now,
      ).length,
    };
  }

  private async notifyTask(bookingId: string, task: BookingTask, kind: 'assigned' | 'completed', currentUser?: RequestUser): Promise<void> {
    try {
      await this.doNotifyTask(bookingId, task, kind, currentUser);
    } catch (err) {
      this.logger.warn(`notifyTask failed for booking ${bookingId}: ${(err as Error)?.message}`);
    }
  }

  private async doNotifyTask(bookingId: string, task: BookingTask, kind: 'assigned' | 'completed', currentUser?: RequestUser): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) return;

    const actorId = currentUser?.id ?? null;
    const actorName = (currentUser ? [currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ').trim() : null) || 'Someone';

    // "assigned" tells the assignee they now own this task; "completed"
    // tells whoever created/assigned it that it's done — the one
    // relationship that matters for each event, rather than notifying
    // every stakeholder on the booking the way a comment would.
    const recipientId = kind === 'assigned' ? task.assigneeId : task.authorId;
    const recipientEmail = kind === 'assigned' ? task.assigneeEmail : task.authorEmail;
    const recipientName = kind === 'assigned' ? task.assigneeName : task.authorName;

    if (!recipientId || recipientId === actorId) return; // never notify yourself

    const bookingLabel = booking.customerName ? `${booking.bookingNumber} — ${booking.customerName}` : booking.bookingNumber;
    const bookingUrl = buildFrontendUrl(`/bookings/${bookingId}`);
    const title = kind === 'assigned'
      ? `${actorName} assigned you a task on ${bookingLabel}`
      : `${actorName} completed a task on ${bookingLabel}`;

    try {
      await this.notificationService.notifyUser({
        userId: recipientId,
        type: kind === 'assigned' ? 'booking_task_assigned' : 'booking_task_completed',
        title,
        message: task.title,
        link: `/bookings/${bookingId}`,
      });
    } catch { /* in-app feed is best-effort */ }

    if (!recipientEmail) return;
    try {
      const params: BookingTaskEmailParams = {
        recipientName: recipientName || 'there',
        actorName,
        bookingLabel,
        taskTitle: task.title,
        taskDescription: task.description ?? undefined,
        dueDate: task.dueDate ? new Date(task.dueDate).toDateString() : undefined,
        bookingUrl,
        kind,
      };
      await this.notificationService.sendEmail(
        recipientEmail,
        title,
        bookingTaskHtml(params),
        bookingTaskText(params),
      );
    } catch { /* best-effort */ }
  }
}
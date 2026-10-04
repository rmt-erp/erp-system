import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BookingTask, BookingTaskAssignee, BookingTaskStatus, BookingTaskPriority } from '../entities/booking-task.entity';
import { BookingTaskReply } from '../entities/booking-task-reply.entity';
import { BookingTaskView } from '../entities/booking-task-view.entity';
import { Booking } from '../entities/booking.entity';
import { Department } from '../../departments/entities/department.entity';
import { CreateTaskDto, UpdateTaskDto } from '../dto/task.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { User } from '@app/auth';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl } from '@app/common';
import { bookingTaskHtml, bookingTaskText, BookingTaskEmailParams } from '../booking-task.templates';

type TaskNotifyKind = 'assigned' | 'reply' | 'resolved' | 'reopened';

/** A task as returned by the list endpoint — the row plus a little chat roll-up. */
export type BookingTaskWithActivity = BookingTask & { replyCount: number; lastReplyAt: Date | null };

/** One row of the cross-booking "My Tasks" page. */
export interface MyTaskItem {
  id: string;
  bookingId: string;
  bookingNumber: string | null;
  customerName: string | null;
  title: string;
  description: string | null;
  status: BookingTaskStatus;
  priority: BookingTaskPriority;
  departmentNames: string[];
  assignees: BookingTaskAssignee[];
  authorId: string | null;
  authorName: string | null;
  /** How the current user relates to the task. */
  relation: 'assigned_to_me' | 'assigned_by_me' | 'both';
  replyCount: number;
  lastReplyAt: Date | null;
  /** Someone else did something on this task since the user last opened it. */
  unseen: boolean;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface MyTasksSummary {
  /** Every task the user can see. */
  total: number;
  /** To do + in progress. */
  open: number;
  /** Tasks with activity the user hasn't looked at yet — the navbar item blinks while this is > 0. */
  unseen: number;
}

const excerpt = (text: string, max = 140) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

/**
 * The booking detail page's "Communication" tab. Each task is routed to one or
 * more DEPARTMENTS, assigned to one or more USERS, and works like a small
 * chat: assignees and the assigner reply on the task, and any of them can
 * mark it resolved — or reopen it. Everyone involved gets an in-app
 * notification (bell + dashboard) for assignment, replies, resolve and reopen;
 * assignment and resolve also send the same emails the task board always did.
 * Only the creator and the assigned users are ever notified — see participantIds().
 * Notification delivery is best-effort and never blocks or fails the request.
 *
 * PRIVACY: a task is visible ONLY to the person who created it and the users
 * it is assigned to — see canSeeTask(). Nobody else, including admins and
 * other people who can open the booking, can list it, read its chat, or act
 * on it. Every read and write in this service goes through that one rule.
 */
@Injectable()
export class BookingTaskService {
  private readonly logger = new Logger(BookingTaskService.name);

  constructor(
    @InjectRepository(BookingTask)
    private readonly repo: Repository<BookingTask>,
    @InjectRepository(BookingTaskReply)
    private readonly replyRepo: Repository<BookingTaskReply>,
    @InjectRepository(BookingTaskView)
    private readonly viewRepo: Repository<BookingTaskView>,
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    private readonly notificationService: NotificationService,
  ) {}

  // ── Reads ───────────────────────────────────────────────────────────────

  /**
   * Task list for a booking, oldest first, each with its reply count / last
   * reply time — ONLY the tasks the current user created or is assigned to.
   */
  async history(bookingId: string, user?: RequestUser | null): Promise<BookingTaskWithActivity[]> {
    const all = await this.repo.find({ where: { bookingId }, order: { createdAt: 'ASC' } });
    const tasks = all.filter((t) => this.canSeeTask(t, user));
    if (tasks.length === 0) return [];

    const rows = await this.replyRepo
      .createQueryBuilder('r')
      .select('r.taskId', 'taskId')
      .addSelect('COUNT(*)', 'count')
      .addSelect('MAX(r.createdAt)', 'lastReplyAt')
      .where('r.bookingId = :bookingId', { bookingId })
      .andWhere("r.kind = 'message'")
      .groupBy('r.taskId')
      .getRawMany<{ taskId: string; count: string; lastReplyAt: Date | null }>();
    const byTask = new Map(rows.map((r) => [r.taskId, r]));

    return tasks.map((t) => ({
      ...t,
      replyCount: Number(byTask.get(t.id)?.count ?? 0),
      lastReplyAt: byTask.get(t.id)?.lastReplyAt ?? null,
    })) as BookingTaskWithActivity[];
  }

  /** Active departments + active users, for the "New task" pickers. */
  async options(): Promise<{
    departments: { id: string; name: string; code: string; color: string | null }[];
    users: { id: string; name: string; email: string; departmentId: string | null }[];
  }> {
    const [departments, users] = await Promise.all([
      this.departmentRepo.find({ where: { isActive: true }, order: { name: 'ASC' } }),
      this.userRepo.find({ where: { isActive: true }, order: { firstName: 'ASC', lastName: 'ASC' } }),
    ]);
    return {
      departments: departments.map((d) => ({ id: d.id, name: d.name, code: d.code, color: d.color })),
      users: users.map((u) => ({
        id: u.id,
        name: fullName(u) ?? u.email,
        email: u.email,
        departmentId: u.departmentId ?? null,
      })),
    };
  }

  async listReplies(bookingId: string, taskId: string, user?: RequestUser | null): Promise<BookingTaskReply[]> {
    await this.getTask(bookingId, taskId, user);
    // Opening a task's chat = the user has now seen everything on it (clears the "My Tasks" blink).
    await this.markSeen(taskId, user);
    return this.replyRepo.find({ where: { taskId }, order: { createdAt: 'ASC' } });
  }

  /** Records that `user` has just opened this task. Best-effort — never fails the read. */
  private async markSeen(taskId: string, user?: RequestUser | null): Promise<void> {
    if (!user?.id) return;
    try {
      await this.viewRepo.upsert({ taskId, userId: user.id, lastSeenAt: new Date() }, ['taskId', 'userId']);
    } catch (err) {
      this.logger.warn(`markSeen failed for task ${taskId}: ${(err as Error)?.message}`);
    }
  }

  /**
   * Every task the current user created or is assigned to, across ALL
   * bookings — the data behind the "My Tasks" page. Same visibility rule as
   * canSeeTask(), applied in SQL (creator, legacy single assignee, or a
   * member of the `assignees` array).
   */
  async listMine(user?: RequestUser | null): Promise<MyTaskItem[]> {
    if (!user?.id) return [];
    const uid = user.id;

    const tasks = await this.repo
      .createQueryBuilder('t')
      .where('t.authorId = :uid', { uid })
      .orWhere('t.assigneeId = :uid', { uid })
      .orWhere('t.assignees @> CAST(:me AS jsonb)', { me: JSON.stringify([{ id: uid }]) })
      .orderBy('t.createdAt', 'DESC')
      .getMany();
    if (tasks.length === 0) return [];

    const taskIds = tasks.map((t) => t.id);
    const bookingIds = [...new Set(tasks.map((t) => t.bookingId))];

    const [replyRows, views, bookings] = await Promise.all([
      this.replyRepo
        .createQueryBuilder('r')
        .select('r.taskId', 'taskId')
        .addSelect("COUNT(*) FILTER (WHERE r.kind = 'message')", 'count')
        .addSelect("MAX(r.createdAt) FILTER (WHERE r.kind = 'message')", 'lastReplyAt')
        .addSelect('MAX(r.createdAt) FILTER (WHERE r.authorId IS DISTINCT FROM CAST(:uid AS uuid))', 'lastOtherAt')
        .where('r.taskId IN (:...taskIds)', { taskIds })
        .setParameter('uid', uid)
        .groupBy('r.taskId')
        .getRawMany<{ taskId: string; count: string; lastReplyAt: Date | null; lastOtherAt: Date | null }>(),
      this.viewRepo.find({ where: { userId: uid, taskId: In(taskIds) } }),
      this.bookingRepo.find({ where: { id: In(bookingIds) }, select: ['id', 'bookingNumber', 'customerName'] }),
    ]);

    const replyByTask = new Map(replyRows.map((r) => [r.taskId, r]));
    const seenByTask = new Map(views.map((v) => [v.taskId, new Date(v.lastSeenAt).getTime()]));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));

    const items = tasks.map((t): MyTaskItem => {
      const iAuthored = t.authorId === uid;
      const iAssigned = t.assigneeId === uid || (t.assignees ?? []).some((a) => a.id === uid);
      const rep = replyByTask.get(t.id);

      // Latest thing someone ELSE did: created the task for me, or replied / resolved / reopened.
      const otherTimes: number[] = [];
      if (!iAuthored) otherTimes.push(new Date(t.createdAt).getTime());
      if (rep?.lastOtherAt) otherTimes.push(new Date(rep.lastOtherAt).getTime());
      const lastOther = otherTimes.length ? Math.max(...otherTimes) : null;
      const seenAt = seenByTask.get(t.id);
      const unseen = lastOther !== null && (seenAt == null || seenAt < lastOther);

      const booking = bookingById.get(t.bookingId);
      return {
        id: t.id,
        bookingId: t.bookingId,
        bookingNumber: booking?.bookingNumber ?? null,
        customerName: booking?.customerName ?? null,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        departmentNames: t.departmentNames ?? [],
        assignees: t.assignees ?? [],
        authorId: t.authorId,
        authorName: t.authorName,
        relation: iAuthored && iAssigned ? 'both' : iAssigned ? 'assigned_to_me' : 'assigned_by_me',
        replyCount: Number(rep?.count ?? 0),
        lastReplyAt: rep?.lastReplyAt ?? null,
        unseen,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        completedAt: t.completedAt,
      };
    });

    const isClosed = (s: BookingTaskStatus) => s === BookingTaskStatus.DONE || s === BookingTaskStatus.CANCELLED;
    const activityAt = (i: MyTaskItem) =>
      Math.max(new Date(i.updatedAt).getTime(), i.lastReplyAt ? new Date(i.lastReplyAt).getTime() : 0);

    // Unseen first, then open before closed, then most recent activity.
    return items.sort(
      (a, b) =>
        Number(b.unseen) - Number(a.unseen) ||
        Number(isClosed(a.status)) - Number(isClosed(b.status)) ||
        activityAt(b) - activityAt(a),
    );
  }

  /** Counts for the navbar badge — open tasks, and how many have unseen activity. */
  async mineSummary(user?: RequestUser | null): Promise<MyTasksSummary> {
    const items = await this.listMine(user);
    return {
      total: items.length,
      open: items.filter((i) => i.status === BookingTaskStatus.TODO || i.status === BookingTaskStatus.IN_PROGRESS).length,
      unseen: items.filter((i) => i.unseen).length,
    };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * THE list of people on a task: its creator plus every assignee (the
   * `assignees` list, or the legacy single-assignee column on older rows).
   * Nobody else — not an admin, not a department-mate, not anyone who merely
   * has access to the booking. Visibility (canSeeTask), chat / resolve /
   * reopen rights (assertCanParticipate) AND notification recipients
   * (doNotify) are ALL derived from this one function, so they can never
   * drift apart.
   */
  private participantIds(task: BookingTask): Set<string> {
    const ids = new Set<string>();
    if (task.authorId) ids.add(task.authorId);
    if (task.assigneeId) ids.add(task.assigneeId);
    for (const a of task.assignees ?? []) if (a?.id) ids.add(a.id);
    return ids;
  }

  /**
   * THE visibility rule: a task is visible to the user who created it and to
   * every user it is assigned to — and to nobody else, not even an admin.
   * No signed-in user → nothing is visible.
   */
  private canSeeTask(task: BookingTask, user?: RequestUser | null): boolean {
    if (!user?.id) return false;
    return this.participantIds(task).has(user.id);
  }

  /**
   * Loads a task for the current user. A task the user may not see is
   * reported as "not found" (404) rather than "forbidden", so its existence
   * isn't revealed to people it isn't theirs.
   */
  private async getTask(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.repo.findOne({ where: { id, bookingId } });
    if (!task || !this.canSeeTask(task, user)) {
      throw new NotFoundException(`Task ${id} not found on this booking`);
    }
    return task;
  }

  private async resolveDepartments(ids: string[]): Promise<{ ids: string[]; names: string[] }> {
    const unique = [...new Set(ids)];
    const rows = await this.departmentRepo.find({ where: { id: In(unique) } });
    const byId = new Map(rows.map((d) => [d.id, d]));
    if (unique.some((id) => !byId.has(id))) {
      throw new BadRequestException('One or more selected departments no longer exist');
    }
    return { ids: unique, names: unique.map((id) => byId.get(id)!.name) };
  }

  private async resolveAssignees(ids: string[]): Promise<BookingTaskAssignee[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const rows = await this.userRepo.find({ where: { id: In(unique) } });
    const byId = new Map(rows.map((u) => [u.id, u]));
    if (unique.some((id) => !byId.has(id))) {
      throw new BadRequestException('One or more selected users no longer exist');
    }
    return unique.map((id) => {
      const u = byId.get(id)!;
      return { id: u.id, name: fullName(u) ?? u.email, email: u.email ?? null };
    });
  }

  /** Keeps the legacy single-assignee columns in step with the first entry of `assignees`. */
  private mirrorLegacyAssignee(task: BookingTask): void {
    const first = task.assignees[0];
    task.assigneeId = first?.id ?? null;
    task.assigneeName = first?.name ?? null;
    task.assigneeEmail = first?.email ?? null;
  }

  /**
   * Only people who can see a task (its creator and assignees) may take part
   * in its chat / resolve / reopen it. getTask() already enforces this, so
   * this is a belt-and-braces re-check on the loaded task.
   */
  private assertCanParticipate(task: BookingTask, user?: RequestUser | null): void {
    if (this.canSeeTask(task, user)) return;
    throw new ForbiddenException('Only the person who assigned this task or the people it is assigned to can take part in it');
  }

  private async addSystemLine(task: BookingTask, text: string, user?: RequestUser | null): Promise<void> {
    await this.replyRepo.save(
      this.replyRepo.create({
        taskId: task.id,
        bookingId: task.bookingId,
        kind: 'system',
        message: text,
        authorId: user?.id ?? null,
        authorName: fullName(user) ?? null,
        authorEmail: user?.email ?? null,
      }),
    );
  }

  /** Mutates `task` into the resolved state. Caller saves. */
  private applyResolved(task: BookingTask, user?: RequestUser | null): void {
    task.status = BookingTaskStatus.DONE;
    task.completedAt = new Date();
    task.resolvedById = user?.id ?? null;
    task.resolvedByName = fullName(user) ?? null;
  }

  // ── Writes ──────────────────────────────────────────────────────────────

  async create(bookingId: string, dto: CreateTaskDto, user?: RequestUser | null): Promise<BookingTaskWithActivity> {
    const departments = await this.resolveDepartments(dto.departmentIds);
    const assignees = await this.resolveAssignees(dto.assigneeIds ?? []);

    const task = this.repo.create({
      bookingId,
      // `title` is auto-derived from the departments — it is no longer typed by hand.
      title: departments.names.join(', '),
      departmentIds: departments.ids,
      departmentNames: departments.names,
      assignees,
      description: dto.description.trim(),
      dueDate: null,
      priority: dto.priority ?? BookingTaskPriority.MEDIUM,
      status: BookingTaskStatus.TODO,
      authorId: user?.id ?? null,
      authorName: fullName(user) ?? null,
      authorEmail: user?.email ?? null,
    });
    this.mirrorLegacyAssignee(task);
    const saved = await this.repo.save(task);

    // Fire-and-forget — the task is already saved by the time this runs.
    if (assignees.length) {
      void this.notify(saved, 'assigned', user ?? undefined, { recipients: assignees.map((a) => a.id) });
    }
    return { ...saved, replyCount: 0, lastReplyAt: null } as BookingTaskWithActivity;
  }

  async update(bookingId: string, id: string, dto: UpdateTaskDto, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);

    const completing = dto.status === BookingTaskStatus.DONE && task.status !== BookingTaskStatus.DONE;
    const reopening = !!dto.status && dto.status !== BookingTaskStatus.DONE && task.status === BookingTaskStatus.DONE;

    if (dto.title !== undefined) task.title = dto.title.trim();
    if (dto.description !== undefined) task.description = dto.description?.trim() || null;
    if (dto.dueDate !== undefined) task.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (dto.priority !== undefined) task.priority = dto.priority;
    if (dto.status !== undefined) task.status = dto.status;

    if (dto.departmentIds !== undefined) {
      const departments = await this.resolveDepartments(dto.departmentIds);
      task.departmentIds = departments.ids;
      task.departmentNames = departments.names;
      task.title = departments.names.join(', ');
    }

    // Assignees: accept the new array, or the legacy single `assigneeId`.
    let newlyAdded: string[] = [];
    const requestedIds =
      dto.assigneeIds !== undefined
        ? dto.assigneeIds
        : dto.assigneeId !== undefined
          ? (dto.assigneeId ? [dto.assigneeId] : [])
          : undefined;
    if (requestedIds !== undefined) {
      const before = new Set((task.assignees ?? []).map((a) => a.id));
      task.assignees = await this.resolveAssignees(requestedIds);
      this.mirrorLegacyAssignee(task);
      newlyAdded = task.assignees.map((a) => a.id).filter((uid) => !before.has(uid));
    }

    if (completing) this.applyResolved(task, user);
    if (reopening) {
      task.completedAt = null;
      task.resolvedById = null;
      task.resolvedByName = null;
    }

    const saved = await this.repo.save(task);
    if (newlyAdded.length) void this.notify(saved, 'assigned', user ?? undefined, { recipients: newlyAdded });
    if (completing) {
      await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} marked this task as resolved`, user);
      void this.notify(saved, 'resolved', user ?? undefined);
    }
    if (reopening) {
      await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} reopened this task`, user);
      void this.notify(saved, 'reopened', user ?? undefined);
    }
    return saved;
  }

  /** Convenience one-click "mark done" — same effect as update({ status: 'done' }). */
  async complete(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    return this.update(bookingId, id, { status: BookingTaskStatus.DONE }, user);
  }

  /** Chat: post a message on a task. Creator and assignees only; resolved tasks must be reopened first. */
  async addReply(bookingId: string, id: string, message: string, user?: RequestUser | null): Promise<BookingTaskReply> {
    const task = await this.getTask(bookingId, id, user);
    this.assertCanParticipate(task, user);

    if (task.status === BookingTaskStatus.DONE || task.status === BookingTaskStatus.CANCELLED) {
      throw new BadRequestException('This task is closed — reopen it to reply');
    }
    const text = message.trim();
    if (!text) throw new BadRequestException('Reply cannot be empty');

    const reply = await this.replyRepo.save(
      this.replyRepo.create({
        taskId: task.id,
        bookingId,
        kind: 'message',
        message: text,
        authorId: user?.id ?? null,
        authorName: fullName(user) ?? null,
        authorEmail: user?.email ?? null,
      }),
    );

    // First response from someone other than the assigner means work has started.
    if (task.status === BookingTaskStatus.TODO && user && task.authorId !== user.id) {
      task.status = BookingTaskStatus.IN_PROGRESS;
      await this.repo.save(task);
    }

    void this.notify(task, 'reply', user ?? undefined, { excerpt: excerpt(text) });
    return reply;
  }

  /** Mark a task resolved (creator or an assignee). Idempotent. */
  async resolve(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    this.assertCanParticipate(task, user);
    if (task.status === BookingTaskStatus.DONE) return task;

    this.applyResolved(task, user);
    const saved = await this.repo.save(task);
    await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} marked this task as resolved`, user);
    void this.notify(saved, 'resolved', user ?? undefined);
    return saved;
  }

  /** Reopen a resolved (or cancelled) task so the conversation can continue. */
  async reopen(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    this.assertCanParticipate(task, user);
    if (task.status !== BookingTaskStatus.DONE && task.status !== BookingTaskStatus.CANCELLED) return task;

    const messages = await this.replyRepo.count({ where: { taskId: task.id, kind: 'message' } });
    task.status = messages > 0 ? BookingTaskStatus.IN_PROGRESS : BookingTaskStatus.TODO;
    task.completedAt = null;
    task.resolvedById = null;
    task.resolvedByName = null;
    const saved = await this.repo.save(task);
    await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} reopened this task`, user);
    void this.notify(saved, 'reopened', user ?? undefined);
    return saved;
  }

  /**
   * Removes a task (the controller gates this route on bookings.edit) — only
   * one the user can see, i.e. created by them or assigned to them. Its chat
   * thread is removed with it (FK cascade).
   */
  async remove(bookingId: string, id: string, user?: RequestUser | null): Promise<{ success: true }> {
    const task = await this.getTask(bookingId, id, user);
    await this.repo.remove(task);
    return { success: true };
  }

  /** Roll-up used by the booking detail header/tab badge — e.g. "3/7 tasks done". */
  async summary(bookingId: string, user?: RequestUser | null): Promise<{
    total: number; todo: number; inProgress: number; done: number; cancelled: number; overdue: number;
  }> {
    // Counts only the tasks this user can see.
    const rows = (await this.repo.find({ where: { bookingId } })).filter((t) => this.canSeeTask(t, user));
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

  // ── Notifications ───────────────────────────────────────────────────────

  private async notify(
    task: BookingTask,
    kind: TaskNotifyKind,
    currentUser?: RequestUser,
    opts: { recipients?: string[]; excerpt?: string } = {},
  ): Promise<void> {
    try {
      await this.doNotify(task, kind, currentUser, opts);
    } catch (err) {
      this.logger.warn(`notify(${kind}) failed for task ${task.id}: ${(err as Error)?.message}`);
    }
  }

  private async doNotify(
    task: BookingTask,
    kind: TaskNotifyKind,
    currentUser: RequestUser | undefined,
    opts: { recipients?: string[]; excerpt?: string },
  ): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: task.bookingId } });
    if (!booking) return;

    const actorId = currentUser?.id ?? null;
    const actorName = fullName(currentUser) || 'Someone';

    // Everyone involved in the task: the assigner plus every assignee.
    const participants = new Map<string, { name: string | null; email: string | null }>();
    if (task.authorId) participants.set(task.authorId, { name: task.authorName, email: task.authorEmail });
    for (const a of task.assignees ?? []) participants.set(a.id, { name: a.name, email: a.email });
    if (task.assigneeId && !participants.has(task.assigneeId)) {
      participants.set(task.assigneeId, { name: task.assigneeName, email: task.assigneeEmail });
    }

    // Recipients are ALWAYS limited to the people on the task (creator + assignees) —
    // even if a caller passes an explicit list, anyone not on the task is dropped.
    // The actor is never notified of their own action.
    const onTask = this.participantIds(task);
    const recipientIds = (opts.recipients ?? [...onTask]).filter((id) => !!id && onTask.has(id) && id !== actorId);
    if (recipientIds.length === 0) return;

    const bookingLabel = booking.customerName ? `${booking.bookingNumber} — ${booking.customerName}` : booking.bookingNumber;
    const link = `/bookings/${task.bookingId}?tab=communication&task=${task.id}`;
    const dept = task.title; // auto-derived department names

    const copy: Record<TaskNotifyKind, { type: string; title: string; message: string }> = {
      assigned: { type: 'booking_task_assigned', title: `${actorName} assigned you a task on ${bookingLabel}`, message: `${dept} — ${excerpt(task.description ?? '')}`.replace(/ — $/, '') },
      reply: { type: 'booking_task_reply', title: `${actorName} replied on a task in ${bookingLabel}`, message: opts.excerpt ?? dept },
      resolved: { type: 'booking_task_resolved', title: `${actorName} resolved a task on ${bookingLabel}`, message: dept },
      reopened: { type: 'booking_task_reopened', title: `${actorName} reopened a task on ${bookingLabel}`, message: dept },
    };
    const { type, title, message } = copy[kind];

    // In-app (bell + dashboard) — one per recipient, each best-effort.
    await Promise.allSettled(
      recipientIds.map((userId) =>
        this.notificationService.notifyUser({ userId, type, title, message, link }),
      ),
    );

    // Email only for the two events that always emailed before: a new
    // assignment (to each newly assigned user) and a resolve (to the assigner).
    const emailIds =
      kind === 'assigned' ? recipientIds
      : kind === 'resolved' && task.authorId && recipientIds.includes(task.authorId) ? [task.authorId]
      : [];
    for (const uid of emailIds) {
      const who = participants.get(uid);
      if (!who?.email) continue;
      try {
        const params: BookingTaskEmailParams = {
          recipientName: who.name || 'there',
          actorName,
          bookingLabel,
          taskTitle: dept,
          taskDescription: task.description ?? undefined,
          bookingUrl: buildFrontendUrl(link),
          kind: kind === 'assigned' ? 'assigned' : 'completed',
        };
        await this.notificationService.sendEmail(who.email, title, bookingTaskHtml(params), bookingTaskText(params));
      } catch { /* best-effort */ }
    }
  }
}
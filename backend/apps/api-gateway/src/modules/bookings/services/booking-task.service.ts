import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  BookingTask,
  BookingTaskAssignee,
  BookingTaskStatus,
  BookingTaskPriority,
  VENDOR_RESPONSE_LABEL,
  VendorResponseStatus,
  isOpenTaskStatus,
  isVendorResponseStatus,
} from '../entities/booking-task.entity';
import { BookingTaskReply } from '../entities/booking-task-reply.entity';
import { BookingTaskView } from '../entities/booking-task-view.entity';
import { Booking } from '../entities/booking.entity';
import { Department } from '../../departments/entities/department.entity';
import { AssignSectionTaskDto, CreateTaskDto, UpdateTaskDto } from '../dto/task.dto';
import {
  departmentHandlesAllVendors,
  departmentOwnsSection,
  isTaskSection,
  OPERATION_HANDOFF_SECTIONS,
  sectionsMatching,
  sectionTaskLink,
  TaskSection,
  TASK_SECTION_LABEL,
} from '../utils/task-section.util';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { User, hasBookingEditorRole, normalizeRoleName } from '@app/auth';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl } from '@app/common';
import { bookingTaskHtml, bookingTaskText, BookingTaskEmailParams } from '../booking-task.templates';
import { FINAL_BOOKING_NOTIFICATION_TYPE, isFinalBookingTaskTitle } from '../utils/final-booking-task.util';
import { bookingDisplayRef } from '../utils/block-workflow.util';
import { AmendLineNotice, describeNotice, taskCoversLine } from '../utils/booking-amend-lines.util';
import { BookingOperationAccessService } from './booking-operation-access.service';

type TaskNotifyKind = 'assigned' | 'reply' | 'resolved' | 'reopened' | 'vendor_response' | 'status_changed' | 'system_due' | 'line_amended' | 'pickup_changed';

/** "partially_paid" → "Partially paid", "wait_listed" → "Wait listed". Empty / null → null. */
export const prettyStatus = (s?: string | null): string | null =>
  s ? s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : null;

/** What each task status is called on screen. */
const TASK_STATUS_TEXT: Record<BookingTaskStatus, string> = {
  [BookingTaskStatus.TODO]: 'To do',
  [BookingTaskStatus.IN_PROGRESS]: 'On going',
  [BookingTaskStatus.CONFIRMED]: 'Confirmed',
  [BookingTaskStatus.WAITLISTED]: 'Waitlisted',
  [BookingTaskStatus.NOT_CONFIRMED]: 'Not able to confirm',
  [BookingTaskStatus.DONE]: 'Resolved',
  [BookingTaskStatus.CANCELLED]: 'Cancelled',
};

interface NotifyOpts {
  recipients?: string[];
  excerpt?: string;
  allowDepartment?: boolean;
  /** Status-change wording: "…changed <what> on <booking>". */
  what?: string;
  /** People already told about this same change through another task — skipped so nobody gets it twice. */
  exclude?: Set<string>;
  /** Automatic ('system_due') notifications: the notification headline. */
  title?: string;
  /** Section 'assigned' notifications: replaces "You have a new task" (also the e-mail subject). */
  headline?: string;
  /** 'line_amended' notifications: the booking version the amendment created. */
  revision?: number;
  /** 'line_amended' notifications that come from an ADDITIONAL booking (pre / post night, airport transfer). */
  additional?: boolean;
}

/**
 * Roles that make someone the HEAD of their department for task oversight. Matched on the normalised
 * role name ("Reservation Manager", "sales_manager", "Department Head", "HOD" …). There is no
 * separate "department head" column in the database, so the role name is the signal — add a word
 * here if your heads carry a differently named role.
 */
const DEPARTMENT_HEAD_ROLE_WORDS = ['manager', 'head', 'hod', 'incharge'];
const isDepartmentHeadRole = (role: string): boolean => {
  const key = normalizeRoleName(role);
  return DEPARTMENT_HEAD_ROLE_WORDS.some((w) => key === w || key.includes(w));
};

/** The signed-in user plus their department and oversight standing — what task visibility is decided on. */
interface Viewer {
  id: string;
  departmentId: string | null;
  /** Super Admin / Admin / Sales Admin: may SEE every task and its conversation (view-only). */
  isAdmin: boolean;
  /** Holds a manager / head role in their department: may SEE that department's tasks (view-only). */
  isDepartmentHead: boolean;
  /** Head only: ids of everyone in the head's own department. */
  departmentMemberIds: Set<string>;
}

/** A task as returned by the list endpoint — the row plus a little chat roll-up. */
export type BookingTaskWithActivity = BookingTask & { replyCount: number; lastReplyAt: Date | null; unseen?: boolean };

/** One row of the cross-booking "My Tasks" page. */
export interface MyTaskItem {
  id: string;
  bookingId: string;
  bookingNumber: string | null;
  customerName: string | null;
  /** 'block' = a room block held for an agent, 'standard' = a normal (confirm) booking. Drives where My Tasks sends the user. */
  bookingType: 'standard' | 'block' | null;
  /** The booking's file name (a block booking has no QT number until QT Generate — see bookingNumber). */
  bookingFileName: string | null;
  /** The booking's primary itinerary + combined title — lets itinerary-level block tasks be grouped and opened by itinerary. */
  bookingItineraryId: string | null;
  bookingItineraryTitle: string | null;
  /** The booking's arrival (departure) date as YYYY-MM-DD — what the My Tasks "Booking date" view is ordered by. */
  bookingDepartureDate: string | null;
  title: string;
  description: string | null;
  status: BookingTaskStatus;
  priority: BookingTaskPriority;
  /** Itinerary-table band this task was assigned from ("Assign Task"), or null for an ordinary task. */
  section: string | null;
  /** Multi-package bookings: the itinerary a section request was sent for (null = whole booking). */
  itineraryId: string | null;
  itineraryTitle: string | null;
  /** 'main' or 'additional' — which half of the Itinerary tab a section task was assigned from. */
  itineraryScope: 'main' | 'additional';
  dueDate: Date | null;
  departmentNames: string[];
  assignees: BookingTaskAssignee[];
  authorId: string | null;
  authorName: string | null;
  /** How the current user relates to the task. */
  relation: 'assigned_to_me' | 'assigned_by_me' | 'both';
  replyCount: number;
  lastReplyAt: Date | null;
  /**
   * The newest line in the task's thread — a chat message OR a system line such as
   * "Priya changed Hotel Yak & Yeti status: Pending → Confirmed". Lets My Tasks and the
   * dashboards show WHAT changed, not just that something did.
   */
  lastActivity: { message: string; authorName: string | null; at: Date; byMe: boolean; kind: 'message' | 'system' } | null;
  /** Someone else did something on this task since the user last opened it. */
  unseen: boolean;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface MyTasksSummary {
  /** Every task the user can see. */
  total: number;
  /** Everything not yet resolved or cancelled (to do, on going, confirmed, waitlisted, not able to confirm). */
  open: number;
  /** Tasks with activity the user hasn't looked at yet — the navbar item blinks while this is > 0. */
  unseen: number;
}

/** A `date` column as YYYY-MM-DD (the driver gives a string; a Date is read in local time so the day never shifts). */
const dateOnly = (d?: Date | string | null): string | null => {
  if (!d) return null;
  if (d instanceof Date) {
    if (Number.isNaN(d.getTime())) return null;
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }
  const v = String(d).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

const excerpt = (text: string, max = 140) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

/**
 * The booking detail page's "Communication" tab. Each task is routed to one or
 * more DEPARTMENTS, assigned to one or more USERS, and works like a small
 * chat: assignees and the assigner reply on the task, but only the person who
 * created the task can mark it resolved (any participant can reopen it). Everyone involved gets an in-app
 * notification (bell + dashboard) for assignment, replies, resolve and reopen;
 * assignment and resolve also send the same emails the task board always did.
 * Only the creator and the assigned users are ever notified — see participantIds().
 * Notification delivery is best-effort and never blocks or fails the request.
 *
 * PRIVACY: a task is worked on ONLY by the person who created it and the users
 * it is assigned to — see isOnTask(). Every write (reply, resolve, reopen, edit, delete)
 * goes through that rule.
 *
 * OVERSIGHT (read-only): Admins (Super Admin / Admin / Sales Admin) can SEE every task and its
 * conversation, and a department HEAD (manager / head role) can see the tasks routed to their
 * department or created by / assigned to people in it — see isOversight() and canSeeTask().
 * Oversight never grants the right to reply, resolve, reopen, edit or delete.
 *
 * SECOND EXCEPTION — a task routed to one or more departments with NOBODY named is shared with every
 * member of those departments (isDepartmentShared). Naming even one person makes it private again.
 *
 * "Assign Task" (see assignSection): a task created from a header band of the
 * booking's Itinerary table carries a `section`. Sent to the WHOLE department (nobody
 * named) it is visible to every member of the department that owns that section. Sent to
 * NAMED people it is private to them (and its creator) — exactly like any other task.
 * Department members may reply and reopen a department-shared task (resolving stays with the
 * creator); only the assigner and the named assignees may edit or delete it.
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
    private readonly operationAccess: BookingOperationAccessService,
  ) {}

  // ── Reads ───────────────────────────────────────────────────────────────

  /**
   * Task list for a booking, oldest first, each with its reply count / last
   * reply time — the tasks the current user is on (created / assigned / department-shared), plus every
   * task an Admin or department head oversees.
   */
  async history(bookingId: string, user?: RequestUser | null): Promise<BookingTaskWithActivity[]> {
    const viewer = await this.viewerOf(user);
    const all = await this.repo.find({ where: { bookingId }, order: { createdAt: 'ASC' } });
    const tasks = all.filter((t) => this.canSeeTask(t, viewer));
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
    const unseen = await this.unseenTaskIds(tasks, user?.id);

    return tasks.map((t) => ({
      ...t,
      replyCount: Number(byTask.get(t.id)?.count ?? 0),
      lastReplyAt: byTask.get(t.id)?.lastReplyAt ?? null,
      unseen: unseen.has(t.id),
    })) as BookingTaskWithActivity[];
  }

  /**
   * Tasks on which someone else did something (created, replied, resolved, reopened) since `uid` last opened
   * them, or which `uid` never opened. Same rule as `unseen` in listMine().
   */
  private async unseenTaskIds(tasks: BookingTask[], uid?: string): Promise<Set<string>> {
    if (!uid || tasks.length === 0) return new Set();
    const taskIds = tasks.map((t) => t.id);
    const [others, views] = await Promise.all([
      this.replyRepo
        .createQueryBuilder('r')
        .select('r.taskId', 'taskId')
        .addSelect('MAX(r.createdAt)', 'lastOtherAt')
        .where('r.taskId IN (:...taskIds)', { taskIds })
        .andWhere('r.authorId IS DISTINCT FROM CAST(:uid AS uuid)', { uid })
        .groupBy('r.taskId')
        .getRawMany<{ taskId: string; lastOtherAt: Date | null }>(),
      this.viewRepo.find({ where: { userId: uid, taskId: In(taskIds) } }),
    ]);
    const otherAt = new Map(others.map((r) => [r.taskId, r.lastOtherAt ? new Date(r.lastOtherAt).getTime() : 0]));
    const seenAt = new Map(views.map((v) => [v.taskId, new Date(v.lastSeenAt).getTime()]));

    return new Set(
      tasks
        .filter((t) => {
          const createdByOther = t.authorId === uid ? 0 : new Date(t.createdAt).getTime();
          const last = Math.max(createdByOther, otherAt.get(t.id) ?? 0);
          return last > 0 && (seenAt.get(t.id) ?? 0) < last;
        })
        .map((t) => t.id),
    );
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

  /**
   * One task, for the Itinerary tab's "new task" card (opened from a
   * notification / My Tasks). Opening it counts as seeing it, which stops the
   * "My Tasks" navbar blink.
   */
  async getOne(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTaskWithActivity> {
    const task = await this.getTask(bookingId, id, user);
    await this.markSeen(task.id, user);
    const replyCount = await this.replyRepo.count({ where: { taskId: task.id, kind: 'message' } });
    return { ...task, replyCount, lastReplyAt: null } as BookingTaskWithActivity;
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
    const viewer = await this.viewerOf(user);

    const query = this.repo
      .createQueryBuilder('t')
      .where('t.authorId = :uid', { uid })
      .orWhere('t.assigneeId = :uid', { uid })
      .orWhere('t.assignees @> CAST(:me AS jsonb)', { me: JSON.stringify([{ id: uid }]) });
    // Tasks routed to a department with nobody named ("Whole department") are shared with all of it; naming people keeps it private.
    if (viewer?.departmentId) {
      query.orWhere(
        "(t.departmentIds @> CAST(:myDept AS jsonb) AND (t.assigneeId IS NULL AND (t.assignees IS NULL OR t.assignees = CAST('[]' AS jsonb))))",
        { myDept: JSON.stringify([viewer.departmentId]) },
      );
    }
    // The SQL above only narrows the rows; isOnTask() stays the rule — "My Tasks" is personal, so Admin /
    // department-head oversight (canSeeTask) deliberately does NOT widen it (no inbox flood, no blinking navbar).
    const tasks = (await query.orderBy('t.createdAt', 'DESC').getMany()).filter((t) => this.isOnTask(t, viewer));
    if (tasks.length === 0) return [];

    const taskIds = tasks.map((t) => t.id);
    const bookingIds = [...new Set(tasks.map((t) => t.bookingId))];

    const [replyRows, views, bookings, latestRows] = await Promise.all([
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
      this.bookingRepo.find({ where: { id: In(bookingIds) }, select: ['id', 'bookingNumber', 'bookingFileName', 'customerName', 'bookingType', 'itineraryId', 'itineraryTitle', 'departureDate'] }),
      // Newest thread line per task (chat message or system line) — DISTINCT ON keeps it to one query.
      this.replyRepo
        .createQueryBuilder('r')
        .distinctOn(['r.taskId'])
        .select('r.taskId', 'taskId')
        .addSelect('r.message', 'message')
        .addSelect('r.kind', 'kind')
        .addSelect('r.authorId', 'authorId')
        .addSelect('r.authorName', 'authorName')
        .addSelect('r.createdAt', 'createdAt')
        .where('r.taskId IN (:...taskIds)', { taskIds })
        .orderBy('r.taskId')
        .addOrderBy('r.createdAt', 'DESC')
        .getRawMany<{
          taskId: string;
          message: string;
          kind: 'message' | 'system';
          authorId: string | null;
          authorName: string | null;
          createdAt: Date;
        }>(),
    ]);
    const latestByTask = new Map(latestRows.map((r) => [r.taskId, r]));

    const replyByTask = new Map(replyRows.map((r) => [r.taskId, r]));
    const seenByTask = new Map(views.map((v) => [v.taskId, new Date(v.lastSeenAt).getTime()]));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));

    const items = tasks.map((t): MyTaskItem => {
      const iAuthored = t.authorId === uid;
      const iAssigned =
        t.assigneeId === uid || (t.assignees ?? []).some((a) => a.id === uid) || this.isDepartmentMember(t, viewer);
      const rep = replyByTask.get(t.id);

      // Latest thing someone ELSE did: created the task for me, or replied / resolved / reopened.
      const otherTimes: number[] = [];
      if (!iAuthored) otherTimes.push(new Date(t.createdAt).getTime());
      if (rep?.lastOtherAt) otherTimes.push(new Date(rep.lastOtherAt).getTime());
      const lastOther = otherTimes.length ? Math.max(...otherTimes) : null;
      const seenAt = seenByTask.get(t.id);
      const unseen = lastOther !== null && (seenAt == null || seenAt < lastOther);

      const booking = bookingById.get(t.bookingId);
      const latest = latestByTask.get(t.id);
      return {
        id: t.id,
        bookingId: t.bookingId,
        // A block booking has no ref number until QT Generate — fall back to its file name so the card is never blank.
        bookingNumber: booking ? bookingDisplayRef(booking) : null,
        customerName: booking?.customerName ?? null,
        bookingType: booking?.bookingType ?? null,
        bookingFileName: booking?.bookingFileName ?? null,
        bookingItineraryId: booking?.itineraryId ?? null,
        bookingItineraryTitle: booking?.itineraryTitle ?? null,
        bookingDepartureDate: dateOnly(booking?.departureDate),
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        section: t.section ?? null,
        itineraryId: t.itineraryId ?? null,
        itineraryTitle: t.itineraryTitle ?? null,
        itineraryScope: t.itineraryScope === 'additional' ? 'additional' : 'main',
        dueDate: t.dueDate ?? null,
        departmentNames: t.departmentNames ?? [],
        assignees: t.assignees ?? [],
        authorId: t.authorId,
        authorName: t.authorName,
        relation: iAuthored && iAssigned ? 'both' : iAssigned ? 'assigned_to_me' : 'assigned_by_me',
        replyCount: Number(rep?.count ?? 0),
        lastReplyAt: rep?.lastReplyAt ?? null,
        lastActivity: latest
          ? {
              message: excerpt(latest.message, 160),
              authorName: latest.authorName ?? null,
              at: latest.createdAt,
              byMe: latest.authorId === uid,
              kind: latest.kind,
            }
          : null,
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
    // Resolved tasks are auto-removed from My Tasks, so they count for nothing here — in particular a
    // task its creator just resolved must not keep the navbar item blinking for the assignees.
    const items = (await this.listMine(user)).filter((i) => i.status !== BookingTaskStatus.DONE);
    return {
      total: items.length,
      open: items.filter((i) => isOpenTaskStatus(i.status)).length,
      unseen: items.filter((i) => i.unseen).length,
    };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  /**
   * THE list of people on a task: its creator plus every assignee (the
   * `assignees` list, or the legacy single-assignee column on older rows).
   * Nobody else — not an admin, not a department-mate, not anyone who merely
   * has access to the booking. Working rights (isOnTask → chat / resolve /
   * reopen via assertCanParticipate) AND notification recipients (doNotify)
   * are derived from this one function, so they can never drift apart.
   * Admin / department-head oversight (isOversight) is read-only and is NOT
   * part of this set, so those people are never notified or counted as assignees.
   */
  private participantIds(task: BookingTask): Set<string> {
    const ids = new Set<string>();
    if (task.authorId) ids.add(task.authorId);
    if (task.assigneeId) ids.add(task.assigneeId);
    for (const a of task.assignees ?? []) if (a?.id) ids.add(a.id);
    return ids;
  }

  /** The signed-in user together with their department (RequestUser doesn't carry it). */
  private async viewerOf(user?: RequestUser | null): Promise<Viewer | null> {
    if (!user?.id) return null;
    const row = await this.userRepo.findOne({ where: { id: user.id }, select: ['id', 'departmentId'] });
    const departmentId = row?.departmentId ?? null;
    const roles = user.roles ?? [];
    const isAdmin = hasBookingEditorRole(roles);
    const isDepartmentHead = !isAdmin && !!departmentId && roles.some(isDepartmentHeadRole);

    // A head also oversees what their own people created or were given.
    let departmentMemberIds = new Set<string>();
    if (isDepartmentHead && departmentId) {
      try {
        const members = await this.userRepo.find({ where: { departmentId }, select: ['id'] });
        departmentMemberIds = new Set(members.map((m) => m.id));
      } catch (err) {
        this.logger.warn(`department members lookup failed for ${departmentId}: ${(err as Error)?.message}`);
      }
    }
    return { id: user.id, departmentId, isAdmin, isDepartmentHead, departmentMemberIds };
  }

  /** True when nobody was named on the task — not even through the legacy single-assignee column. */
  private hasNoNamedAssignees(task: BookingTask): boolean {
    return !task.assigneeId && (task.assignees ?? []).length === 0;
  }

  /**
   * Is the task shared with the whole department(s) it was routed to? True only when it was routed to a
   * department with NOBODY named (an "Assign Task" section task or an ordinary task). Naming even one
   * person makes the task private to its participants again.
   */
  private isDepartmentShared(task: BookingTask): boolean {
    // Only when NOBODY is named. Naming even one person (Assign Task included) keeps the task private to them.
    return (task.departmentIds ?? []).length > 0 && this.hasNoNamedAssignees(task);
  }

  /** Is the viewer in a department this task is shared with? */
  private isDepartmentMember(task: BookingTask, viewer?: Viewer | null): boolean {
    return !!viewer?.departmentId && this.isDepartmentShared(task) && (task.departmentIds ?? []).includes(viewer.departmentId);
  }

  /** Active users of the given departments — the people a department-shared task is announced to. */
  private async departmentMemberIds(departmentIds: string[]): Promise<string[]> {
    if (departmentIds.length === 0) return [];
    const members = await this.userRepo.find({ where: { departmentId: In(departmentIds), isActive: true } });
    return members.map((m) => m.id);
  }

  /**
   * Is the viewer ON the task? The user who created it, every user it is assigned to — and, for an
   * "Assign Task" (section) task or a task routed to a department with nobody named, every member of
   * the department it was routed to. Being on a task is what allows replying, resolving, reopening
   * and (for the assigner / named assignees) editing. No signed-in user → false.
   */
  private isOnTask(task: BookingTask, viewer?: Viewer | null): boolean {
    if (!viewer?.id) return false;
    return this.participantIds(task).has(viewer.id) || this.isDepartmentMember(task, viewer);
  }

  /**
   * Read-only oversight. Admins see every task. A department head sees the tasks routed to their
   * department, plus the ones created by or assigned to someone in their department (so a Sales
   * manager sees what the Sales team sent out, a Reservation manager sees what Reservation received).
   */
  private isOversight(task: BookingTask, viewer?: Viewer | null): boolean {
    if (!viewer?.id) return false;
    if (viewer.isAdmin) return true;
    if (!viewer.isDepartmentHead || !viewer.departmentId) return false;
    if ((task.departmentIds ?? []).includes(viewer.departmentId)) return true;
    const members = viewer.departmentMemberIds;
    for (const id of this.participantIds(task)) if (members.has(id)) return true;
    return false;
  }

  /** THE visibility rule for READING a task and its conversation: people on it, plus Admins and department heads. */
  private canSeeTask(task: BookingTask, viewer?: Viewer | null): boolean {
    return this.isOnTask(task, viewer) || this.isOversight(task, viewer);
  }

  /** Editing / deleting a task is limited to the assigner and the named assignees (department members can only take part). */
  private assertCanManage(task: BookingTask, user?: RequestUser | null): void {
    if (user?.id && this.participantIds(task).has(user.id)) return;
    throw new ForbiddenException('Only the person who assigned this task or the people it is assigned to can change it');
  }

  /**
   * Only the person who CREATED a task may mark it resolved. Assignees and the
   * department it was routed to can still reply and work on it — closing it is
   * the requester's call (e.g. Sales decides when a request to Reservation is done).
   */
  private assertCreatorCanResolve(task: BookingTask, user?: RequestUser | null): void {
    // Automatic tasks (e.g. "Final booking due") have no human creator — the department it was routed to may close it.
    if (!task.authorId && isFinalBookingTaskTitle(task.title)) return;
    if (user?.id && task.authorId && task.authorId === user.id) return;
    throw new ForbiddenException('Only the person who created this task can mark it resolved');
  }

  /**
   * Loads a task for the current user. A task the user may not see is
   * reported as "not found" (404) rather than "forbidden", so its existence
   * isn't revealed to people it isn't theirs.
   */
  private async getTask(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.repo.findOne({ where: { id, bookingId } });
    if (!task || !this.canSeeTask(task, await this.viewerOf(user))) {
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
   * Only people who are ON a task (its creator, assignees and, for department-shared tasks, the
   * department) may take part in its chat / resolve / reopen it. getTask() lets Admins and department
   * heads LOAD a task to read it, so this is the check that keeps them view-only.
   */
  private async assertCanParticipate(task: BookingTask, user?: RequestUser | null): Promise<void> {
    // Admins and department heads can READ a task (canSeeTask) but only the people on it may take part.
    if (this.isOnTask(task, await this.viewerOf(user))) return;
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
    } else if (this.isDepartmentShared(saved)) {
      // Routed to a department with nobody named: every member of it sees the task, so tell them all.
      void this.notifyDepartment(saved, 'assigned', user ?? undefined, saved.departmentIds ?? []);
    }
    return { ...saved, replyCount: 0, lastReplyAt: null } as BookingTaskWithActivity;
  }

  /** Announces a department-shared task to the active members of `departmentIds`. Best-effort. */
  private async notifyDepartment(
    task: BookingTask,
    kind: TaskNotifyKind,
    user: RequestUser | undefined,
    departmentIds: string[],
  ): Promise<void> {
    try {
      const recipients = await this.departmentMemberIds(departmentIds);
      if (recipients.length === 0) return;
      await this.notify(task, kind, user, { recipients, allowDepartment: true });
    } catch (err) {
      this.logger.warn(`notifyDepartment failed for task ${task.id}: ${(err as Error)?.message}`);
    }
  }

  /**
   * Operation Team hand-off rule (Phase 3), applied to the "Assign Task" HTTP route only — the block-booking
   * workflow calls assignSection() directly and keeps its own rules.
   *
   * An Operation member may send a booking to Reservation, Transport, Ticketing or Permit, but only:
   *   • on a booking they hold an OPEN Operation task for (Sales handed it to them), and
   *   • for those four sections — never to the Operation Team itself, and not the Guide / Activities bands.
   * Everyone else (Sales, Sales Admin, admins …) is unaffected and keeps exactly the behaviour they had.
   */
  async assertOperationMayAssign(bookingId: string, dto: AssignSectionTaskDto, user?: RequestUser | null): Promise<void> {
    const { member, canWork } = await this.operationAccess.standing(bookingId, user);
    if (!member) return;
    if (!canWork) {
      throw new ForbiddenException(
        'You can send requests to the departments only while an Operation Team task for this booking is open and assigned to you',
      );
    }
    if (!(OPERATION_HANDOFF_SECTIONS as readonly string[]).includes(dto.section)) {
      throw new ForbiddenException(
        dto.section === 'operation'
          ? 'The Operation Team cannot assign a task to itself — send it to Reservation, Transport, Ticketing or Permit'
          : 'The Operation Team can send requests to Reservation, Transport, Ticketing and Permit only',
      );
    }
  }

  /**
   * When an Operation member hands a booking to a department, write one line into the Operation task's thread
   * ("Operation sent a Reservation request"). The Sales consultant who assigned the booking is on that task, so
   * this is how they follow the hand-offs, and they get the usual "changed …" notification. Best-effort.
   */
  private async logOperationHandoff(sent: BookingTask, user?: RequestUser | null): Promise<void> {
    try {
      if (!user?.id || !sent.section || sent.section === 'operation') return;
      if (!(await this.operationAccess.isMember(user))) return;
      const open = (await this.repo.find({ where: { bookingId: sent.bookingId, section: 'operation' } })).filter((t) =>
        isOpenTaskStatus(t.status),
      );
      const label = TASK_SECTION_LABEL[sent.section as TaskSection] ?? sent.section;
      const line = `${fullName(user) ?? 'Someone'} sent a ${label} request${sent.itineraryTitle ? ` (${sent.itineraryTitle})` : ''}`;
      const told = new Set<string>();
      for (const t of open) {
        await this.addSystemLine(t, line, user);
        const ids = await this.notify(t, 'status_changed', user, { what: 'a hand-off', excerpt: line, exclude: told });
        ids.forEach((id) => told.add(id));
      }
    } catch (err) {
      this.logger.warn(`logOperationHandoff failed for task ${sent.id}: ${(err as Error)?.message}`);
    }
  }

  /**
   * "Assign Task" on a coloured header band of the Itinerary table. The owning
   * department is derived from the section (never chosen by the caller), so a
   * task can't be sent to the wrong team. Everyone in that department — or
   * only the people picked — gets "You have a new task for booking file …".
   */
  async assignSection(bookingId: string, dto: AssignSectionTaskDto, user?: RequestUser | null): Promise<BookingTaskWithActivity> {
    if (!isTaskSection(dto.section)) throw new BadRequestException('Unknown section');
    const label = TASK_SECTION_LABEL[dto.section];

    const activeDepartments = await this.departmentRepo.find({ where: { isActive: true } });
    const owning = activeDepartments.filter((d) => departmentOwnsSection(d, dto.section));
    if (owning.length === 0) {
      throw new BadRequestException(
        dto.section === 'operation'
          ? 'No active Operation department found. Add one under Settings → Departments (its name or code must contain “Operation”), then try again.'
          : `No active department handles the ${label} section yet. Add one under Settings → Departments.`,
      );
    }
    const owningIds = owning.map((d) => d.id);

    // Multi-package bookings: the request can be for ONE costing package. It must belong to this booking.
    // The Operation Team always gets the WHOLE package (booking) — never a single itinerary of it.
    let itineraryId: string | null = null;
    let itineraryTitle: string | null = null;
    if (dto.itineraryId && dto.section !== 'operation') {
      const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
      const pkg = (booking?.packages ?? []).find((p) => p.itineraryId === dto.itineraryId);
      if (!pkg) throw new BadRequestException('That itinerary is not part of this booking');
      itineraryId = pkg.itineraryId;
      itineraryTitle = pkg.title;
    }

    // Optional: only notify specific people — each must belong to an owning department.
    // STAY ONLY: the Operation department's members may be named too (the Assign Task dialog lets Sales notify
    // Reservation, Operation or both). They become assignees, so they see the task in My Tasks; the task itself
    // stays routed to the owning (Reservation) department. Every other section keeps the strict rule.
    const named = await this.resolveAssignees(dto.assigneeIds ?? []);
    if (named.length) {
      const allowedIds = [...owningIds];
      const allowedNames = owning.map((d) => d.name);
      if (dto.section === 'stay') {
        for (const d of activeDepartments) {
          if (departmentHandlesAllVendors(d) && !allowedIds.includes(d.id)) {
            allowedIds.push(d.id);
            allowedNames.push(d.name);
          }
        }
      }
      const rows = await this.userRepo.find({ where: { id: In(named.map((a) => a.id)) } });
      if (rows.some((u) => !u.departmentId || !allowedIds.includes(u.departmentId))) {
        throw new BadRequestException(`Selected people must belong to the ${allowedNames.join(' / ')} department`);
      }
    }

    const task = this.repo.create({
      bookingId,
      title: owning.map((d) => d.name).join(', '),
      section: dto.section,
      itineraryId,
      itineraryTitle,
      // Main vs Additional booking itinerary — the Operation Team task covers the whole booking, so it has no scope.
      itineraryScope: dto.section === 'operation' ? null : dto.itineraryScope === 'additional' ? 'additional' : 'main',
      departmentIds: owningIds,
      departmentNames: owning.map((d) => d.name),
      assignees: named,
      description:
        dto.note?.trim() ||
        (dto.section === 'operation'
          ? 'Please take over this booking: add the booking details (trip start date, pax names & details), then send the requests to Reservation, Transport, Ticketing and Permit.'
          : `Please take a look at the ${label} section of this booking${itineraryTitle ? ` (${itineraryTitle})` : ''}.`),
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      priority: dto.priority ?? BookingTaskPriority.MEDIUM,
      status: BookingTaskStatus.TODO,
      authorId: user?.id ?? null,
      authorName: fullName(user) ?? null,
      authorEmail: user?.email ?? null,
    });
    this.mirrorLegacyAssignee(task);
    const saved = await this.repo.save(task);

    // Who gets the notification: the named people, or every active member of the owning department(s).
    let recipients = named.map((a) => a.id);
    if (recipients.length === 0) {
      const members = await this.userRepo.find({ where: { departmentId: In(owningIds), isActive: true } });
      recipients = members.map((m) => m.id);
    }
    void this.notify(saved, 'assigned', user ?? undefined, {
      recipients,
      allowDepartment: true,
      // Block-booking hand-over: "Hotels confirmed: booking file 027QT0123" instead of the generic wording.
      headline: dto.headline?.trim() || undefined,
    });
    // Operation → department hand-off: leave a trace on the Operation task so the Sales consultant can follow it.
    void this.logOperationHandoff(saved, user);

    return { ...saved, replyCount: 0, lastReplyAt: null } as BookingTaskWithActivity;
  }

  async update(bookingId: string, id: string, dto: UpdateTaskDto, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    this.assertCanManage(task, user);

    // The vendor's answer (Confirmed / Waitlisted / Not able to confirm) is recorded by the department
    // the request was sent to, through setVendorResponse() — never by editing the task.
    if (isVendorResponseStatus(dto.status) && dto.status !== task.status) {
      throw new BadRequestException('Use the Confirmed / Waitlisted / Not able to confirm control on the request to record the vendor’s answer');
    }

    const completing = dto.status === BookingTaskStatus.DONE && task.status !== BookingTaskStatus.DONE;
    if (completing) this.assertCreatorCanResolve(task, user);
    const reopening = !!dto.status && dto.status !== BookingTaskStatus.DONE && task.status === BookingTaskStatus.DONE;

    if (dto.title !== undefined) task.title = dto.title.trim();
    if (dto.description !== undefined) task.description = dto.description?.trim() || null;
    if (dto.dueDate !== undefined) task.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (dto.priority !== undefined) task.priority = dto.priority;
    const previousStatus = task.status;
    if (dto.status !== undefined) task.status = dto.status;

    const departmentsBefore = new Set(task.departmentIds ?? []);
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
    // Re-routed to another department with nobody named: tell the members of the newly added department(s).
    if (dto.departmentIds !== undefined && this.isDepartmentShared(saved)) {
      const addedDepartments = (saved.departmentIds ?? []).filter((id) => !departmentsBefore.has(id));
      if (addedDepartments.length) void this.notifyDepartment(saved, 'assigned', user ?? undefined, addedDepartments);
    }
    if (completing) {
      await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} marked this task as resolved`, user);
      void this.notify(saved, 'resolved', user ?? undefined);
    }
    if (reopening) {
      await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} reopened this task`, user);
      void this.notify(saved, 'reopened', user ?? undefined);
    }
    // Any other status move (To do ⇄ On going, Cancelled …) — resolve / reopen have their own wording above.
    if (dto.status !== undefined && dto.status !== previousStatus && !completing && !reopening) {
      const change = `${TASK_STATUS_TEXT[previousStatus]} → ${TASK_STATUS_TEXT[dto.status]}`;
      await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} changed the task status: ${change}`, user);
      void this.notify(saved, 'status_changed', user ?? undefined, { what: 'a task status', excerpt: change });
    }
    return saved;
  }

  /** Convenience one-click "mark done" — same effect as update({ status: 'done' }). */
  async complete(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    // Same effect as update({ status: 'done' }) — and the same rule: only the task's creator may resolve it.
    return this.resolve(bookingId, id, user);
  }

  /** Chat: post a message on a task. Creator and assignees only; resolved tasks must be reopened first. */
  async addReply(bookingId: string, id: string, message: string, user?: RequestUser | null): Promise<BookingTaskReply> {
    const task = await this.getTask(bookingId, id, user);
    await this.assertCanParticipate(task, user);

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

  /** Mark a task resolved — the task's creator only. Idempotent. */
  async resolve(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    await this.assertCanParticipate(task, user);
    if (task.status === BookingTaskStatus.DONE) return task;
    this.assertCreatorCanResolve(task, user);

    this.applyResolved(task, user);
    const saved = await this.repo.save(task);
    await this.addSystemLine(saved, `${fullName(user) ?? 'Someone'} marked this task as resolved`, user);
    void this.notify(saved, 'resolved', user ?? undefined);
    return saved;
  }

  /** Reopen a resolved (or cancelled) task so the conversation can continue. */
  async reopen(bookingId: string, id: string, user?: RequestUser | null): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    await this.assertCanParticipate(task, user);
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
    this.assertCanManage(task, user);
    await this.repo.remove(task);
    return { success: true };
  }

  /** Roll-up used by the booking detail header/tab badge — e.g. "3/7 tasks done". */
  async summary(bookingId: string, user?: RequestUser | null): Promise<{
    total: number; todo: number; inProgress: number; done: number; cancelled: number; overdue: number;
  }> {
    // Counts only the tasks this user can see (including the ones they oversee as an Admin / department head).
    const viewer = await this.viewerOf(user);
    const rows = (await this.repo.find({ where: { bookingId } })).filter((t) => this.canSeeTask(t, viewer));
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

  /**
   * The vendor answered the preliminary booking email: the department the request was sent to
   * (Reservation for hotels) records Confirmed / Waitlisted / Not able to confirm on the request.
   * Sales — who sent the request — is told and decides when to mark it resolved.
   *
   * Only members of the department the request was routed to (or people it was assigned to by
   * name) may do this; the requester cannot answer on the vendor's behalf.
   */
  async setVendorResponse(
    bookingId: string,
    id: string,
    status: VendorResponseStatus,
    note: string | undefined,
    user?: RequestUser | null,
  ): Promise<BookingTask> {
    const task = await this.getTask(bookingId, id, user);
    if (!task.section) {
      throw new BadRequestException('Only requests sent from the Itinerary table can be answered this way');
    }
    if (task.section === 'operation') {
      throw new BadRequestException('A task for the Operation Team is not a vendor request — reply in its chat instead');
    }
    const viewer = await this.viewerOf(user);
    const namedAssignee =
      !!user?.id && ((task.assignees ?? []).some((a) => a.id === user.id) || task.assigneeId === user.id);
    if (!this.isDepartmentMember(task, viewer) && !namedAssignee) {
      throw new ForbiddenException('Only the department this request was sent to can record the vendor’s answer');
    }
    if (task.status === BookingTaskStatus.DONE || task.status === BookingTaskStatus.CANCELLED) {
      throw new BadRequestException('This request is closed — reopen it first');
    }

    const text = note?.trim() || '';
    if (task.status === status && !text) return task;

    task.status = status;
    const saved = await this.repo.save(task);

    const line = `${fullName(user) ?? 'Reservation'} marked this request as ${VENDOR_RESPONSE_LABEL[status]}${text ? ` — ${text}` : ''}`;
    await this.addSystemLine(saved, line, user);
    // Tell everyone else on the request — the person who sent it AND everyone it is assigned to
    // (never the actor — doNotify skips them).
    void this.notify(saved, 'vendor_response', user ?? undefined, {
      excerpt: excerpt(`${VENDOR_RESPONSE_LABEL[status]}${text ? ` — ${text}` : ''}`),
    });
    return saved;
  }

  /**
   * Called by BookingVendorEmailService after a PRELIMINARY booking email went to a vendor:
   * Sales' open request (To do) for that section moves to "On going" (in_progress), a line is
   * added to the task chat and the person who sent the request is told. Requests that are
   * already On going / done / cancelled are left alone.
   *
   * A request for one itinerary of a multi-package booking only moves when the email covered
   * that itinerary; a request for the whole booking (no itinerary) always moves.
   * Returns the ids of the tasks that were moved.
   */
  async markSectionRequestsOngoing(
    bookingId: string,
    sections: string[],
    scope: { itineraryIds?: string[] },
    user?: RequestUser | null,
    what = 'started work on this request',
  ): Promise<string[]> {
    const covered = new Set(scope.itineraryIds ?? []);
    const open = await this.repo.find({ where: { bookingId, status: BookingTaskStatus.TODO } });
    const targets = open.filter(
      (t) =>
        !!t.section &&
        sections.includes(t.section) &&
        (!t.itineraryId || covered.size === 0 || covered.has(t.itineraryId)),
    );

    const moved: string[] = [];
    for (const task of targets) {
      task.status = BookingTaskStatus.IN_PROGRESS;
      const saved = await this.repo.save(task);
      moved.push(saved.id);
      const line = `${fullName(user) ?? 'Reservation'} ${what} — status set to On going`;
      await this.addSystemLine(saved, line, user);
      // Tell everyone else on the request, not just the sender (never the actor — doNotify skips them).
      void this.notify(saved, 'status_changed', user ?? undefined, {
        what: `${task.section && isTaskSection(task.section) ? TASK_SECTION_LABEL[task.section] : 'a'} request status`,
        excerpt: 'To do → On going',
      });
    }
    return moved;
  }

  // ── Automatic department tasks ("Final booking due") ───────────────────
  //
  // Created by BookingHotelFinalTaskService, never by a person: no author, routed to the
  // department that owns the section (Reservation owns Stay) and visible to every member of it
  // through the normal section-task rule — so it shows on the dashboard's Task Updates, on the
  // Department Dashboard and on My Tasks without those pages knowing anything special.

  /**
   * Creates the task and tells every active member of the owning department(s) (in-app + email).
   * Returns null — and creates nothing — when no active department owns the section or it has no
   * active members, so the caller can simply try again later.
   */
  async createSystemSectionTask(p: {
    bookingId: string;
    section: TaskSection;
    title: string;
    description: string;
    priority: BookingTaskPriority;
    dueDate: string | null;
    notificationTitle: string;
  }): Promise<BookingTask | null> {
    const owning = (await this.departmentRepo.find({ where: { isActive: true } })).filter((d) =>
      departmentOwnsSection(d, p.section),
    );
    if (owning.length === 0) {
      this.logger.warn(`No active department handles ${p.section} — "${p.title}" was not created.`);
      return null;
    }
    const owningIds = owning.map((d) => d.id);
    const members = await this.userRepo.find({ where: { departmentId: In(owningIds), isActive: true } });
    if (members.length === 0) {
      this.logger.warn(`No active user in ${owning.map((d) => d.name).join(' / ')} — "${p.title}" was not created.`);
      return null;
    }

    const task = this.repo.create({
      bookingId: p.bookingId,
      title: p.title,
      section: p.section,
      itineraryId: null,
      itineraryTitle: null,
      departmentIds: owningIds,
      departmentNames: owning.map((d) => d.name),
      assignees: [],
      description: p.description,
      dueDate: p.dueDate ? new Date(p.dueDate) : null,
      priority: p.priority,
      status: BookingTaskStatus.TODO,
      authorId: null,
      authorName: 'Travel ERP (automatic)',
      authorEmail: null,
    });
    this.mirrorLegacyAssignee(task);
    const saved = await this.repo.save(task);

    void this.notify(saved, 'system_due', undefined, {
      recipients: members.map((m) => m.id),
      allowDepartment: true,
      title: p.notificationTitle,
      excerpt: excerpt(p.description),
    });
    return saved;
  }

  /** Open automatic tasks of one section on a booking (optionally only those whose title is `title`). */
  async findOpenSystemTasks(bookingId: string, section: TaskSection, title?: string): Promise<BookingTask[]> {
    const rows = await this.repo.find({ where: { bookingId, section, authorId: IsNull() } });
    return rows.filter((t) => isFinalBookingTaskTitle(t.title) && isOpenTaskStatus(t.status) && (!title || t.title === title));
  }

  /** Closes an automatic task (done = the work was done, cancelled = it no longer applies) and leaves a line in its thread. */
  async finishSystemTask(
    task: BookingTask,
    outcome: 'done' | 'cancelled',
    line: string,
    user?: RequestUser | null,
  ): Promise<void> {
    if (!isOpenTaskStatus(task.status)) return;
    if (outcome === 'done') {
      task.status = BookingTaskStatus.DONE;
      task.completedAt = new Date();
      task.resolvedById = user?.id ?? null;
      task.resolvedByName = fullName(user) ?? 'Travel ERP';
    } else {
      task.status = BookingTaskStatus.CANCELLED;
    }
    const saved = await this.repo.save(task);
    await this.addSystemLine(saved, line, user);
  }

  /** Marks an automatic task urgent (e.g. the hotel's check-in is now within 7 days) and tells the department again. */
  async escalateSystemTask(task: BookingTask, line: string, notificationTitle: string): Promise<void> {
    if (task.priority === BookingTaskPriority.URGENT || !isOpenTaskStatus(task.status)) return;
    task.priority = BookingTaskPriority.URGENT;
    const saved = await this.repo.save(task);
    await this.addSystemLine(saved, line, null);
    const members = await this.userRepo.find({ where: { departmentId: In(saved.departmentIds ?? []), isActive: true } });
    void this.notify(saved, 'system_due', undefined, {
      recipients: members.map((m) => m.id),
      allowDepartment: true,
      title: notificationTitle,
      excerpt: excerpt(line),
    });
  }

  // ── Status-change fan-out ───────────────────────────────────────────────
  //
  // A status shown in a table (the Itinerary table on the booking page, the Department
  // Dashboard, the Bookings list) changed. The people to tell are the ones on the "Assign Task"
  // request(s) for that section: whoever sent it (the creator) and everyone it is assigned to —
  // minus the person who made the change. So an assignee changing a status tells the creator
  // and the other assignees; the creator changing it tells the assignees; an admin / super admin
  // changing it tells all of them. Each person is notified once, even if several requests match.
  // A line is also written into each task's thread, which is what makes the task show up as
  // "New activity" on My Tasks and the Department Dashboard.
  // Best-effort: never throws, never blocks the status change itself.

  /** A single line (hotel, vehicle, guide, flight, permit, activity …) of one Itinerary-table section changed status. */
  async notifyLineStatusChange(
    p: { bookingId: string; section: TaskSection; lineLabel: string; from?: string | null; to: string },
    user?: RequestUser | null,
  ): Promise<void> {
    try {
      const sections = sectionsMatching(p.section);
      const tasks = (await this.repo.find({ where: { bookingId: p.bookingId } })).filter(
        (t) => !!t.section && (sections as string[]).includes(t.section) && t.status !== BookingTaskStatus.CANCELLED,
      );
      const change = p.from ? `${p.from} → ${p.to}` : p.to;
      await this.fanOutStatusChange(tasks, user, {
        line: `${fullName(user) ?? 'Someone'} changed ${p.lineLabel} status: ${change}`,
        what: `${TASK_SECTION_LABEL[p.section]} status`,
        excerpt: `${p.lineLabel}: ${change}`,
      });
    } catch (err) {
      this.logger.warn(`notifyLineStatusChange failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
  }

  /**
   * The pick-up time of a transport line was changed on the booking's Itinerary table.
   *
   * Told: every non-cancelled Transport task of the booking — its creator, everyone it is assigned to AND every
   * member of the department(s) it was routed to (so the whole Transport team hears about it) — minus the person who
   * made the change, each person once. A line is also written into each task's thread, which is what shows the task
   * as "New activity" on My Tasks and the Department Dashboard. Best-effort: never throws, never blocks the save.
   */
  async notifyTransportPickupChange(
    p: { bookingId: string; lineLabel: string; from?: string | null; to: string | null; reset?: boolean },
    user?: RequestUser | null,
  ): Promise<void> {
    try {
      const sections = sectionsMatching('transport');
      const tasks = (await this.repo.find({ where: { bookingId: p.bookingId }, order: { createdAt: 'ASC' } })).filter(
        (t) => !!t.section && (sections as string[]).includes(t.section) && t.status !== BookingTaskStatus.CANCELLED,
      );
      if (tasks.length === 0) return;

      const summary = p.reset
        ? `${p.lineLabel}: pickup time reset to default${p.to ? ` (${p.from && p.from !== p.to ? `${p.from} → ${p.to}` : p.to})` : ''}`
        : p.from && p.from !== p.to
          ? `${p.lineLabel}: pickup time amended ${p.from} → ${p.to}`
          : `${p.lineLabel}: pickup time set to ${p.to}`;
      const actor = fullName(user) ?? 'Someone';
      const told = new Set<string>();

      for (const task of tasks) {
        await this.addSystemLine(task, `${actor} updated the transport pickup time — ${summary}`, user);

        const named = [...(task.assignees ?? []).map((a) => a.id), ...(task.assigneeId ? [task.assigneeId] : [])];
        const audience = new Set<string>(named);
        if (task.authorId) audience.add(task.authorId);
        // Only a request sent to the whole department is announced to all of it; a request sent to named people stays with them.
        if (named.length === 0) for (const id of await this.departmentMemberIds(task.departmentIds ?? [])) audience.add(id);

        const ids = await this.notify(task, 'pickup_changed', user ?? undefined, {
          recipients: [...audience],
          allowDepartment: true,
          excerpt: excerpt(summary, 240),
          exclude: told,
        });
        ids.forEach((id) => told.add(id));
      }
    } catch (err) {
      this.logger.warn(`notifyTransportPickupChange failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
  }

  /** The booking as a whole changed status (Confirmed, Cancelled …) — everyone on any open task of the booking is told. */
  async notifyBookingStatusChange(
    p: { bookingId: string; from?: string | null; to: string },
    user?: RequestUser | null,
  ): Promise<void> {
    try {
      const tasks = (await this.repo.find({ where: { bookingId: p.bookingId } })).filter(
        (t) => t.status !== BookingTaskStatus.CANCELLED,
      );
      const change = p.from ? `${p.from} → ${p.to}` : p.to;
      await this.fanOutStatusChange(tasks, user, {
        line: `${fullName(user) ?? 'Someone'} changed the booking status: ${change}`,
        what: 'the booking status',
        excerpt: change,
      });
    } catch (err) {
      this.logger.warn(`notifyBookingStatusChange failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
  }

  /** The invoice status of the booking (Sent / Payment received) changed. */
  async notifyInvoiceStatusChange(
    p: { bookingId: string; from?: string | null; to: string },
    user?: RequestUser | null,
  ): Promise<void> {
    try {
      const tasks = (await this.repo.find({ where: { bookingId: p.bookingId } })).filter(
        (t) => t.status !== BookingTaskStatus.CANCELLED,
      );
      const change = p.from ? `${p.from} → ${p.to}` : p.to;
      await this.fanOutStatusChange(tasks, user, {
        line: `${fullName(user) ?? 'Someone'} changed the invoice status: ${change}`,
        what: 'the invoice status',
        excerpt: `Invoice: ${change}`,
      });
    } catch (err) {
      this.logger.warn(`notifyInvoiceStatusChange failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
  }

  /**
   * A booking AMENDMENT added, updated or removed supplier lines (hotels, transport, flights, guides, permits,
   * activity suppliers). Tells the people linked to the booking through its "Assign Task" requests:
   *
   *   • every non-cancelled request of the line's section (Stay / Transport / Flight / Guide / Permit / Activities),
   *     and every open Operation Team request (the whole booking) — one notification per person per section,
   *   • who: the request's creator and the people named on it, or — when nobody is named — every active member of
   *     the department it was routed to (same audience as the original "You have a new task" notification),
   *   • never the person who made the amendment,
   *   • a line is written into each request's thread, so it shows as "New activity" on My Tasks and the dashboard.
   *
   * A request for ONE package of a multi-package booking only hears about lines of that package.
   * Best-effort: never throws, never blocks the amendment (which is already saved when this runs).
   */
  async notifyAmendedLines(
    p: {
      bookingId: string;
      revisionNumber: number;
      lines: AmendLineNotice[];
      /** From an additional booking: the wording says "ADDITIONAL BOOKING … added" instead of "amended". */
      additional?: boolean;
      /** Sections whose department already got its own "Additional booking" task — their open tasks are not told twice. */
      skipSections?: string[];
    },
    user?: RequestUser | null,
  ): Promise<void> {
    try {
      if (p.lines.length === 0) return;
      const tasks = (await this.repo.find({ where: { bookingId: p.bookingId }, order: { createdAt: 'ASC' } })).filter(
        (t) => !!t.section && t.status !== BookingTaskStatus.CANCELLED,
      );
      const actor = fullName(user) ?? 'Someone';
      // Activities and Activity Suppliers are one department, so one person is told once for both bands.
      const toldBySection = new Map<string, Set<string>>();

      for (const task of tasks) {
        const section = task.section as string;
        const isOperation = section === 'operation';
        // An Operation request covers the whole booking, but only matters while it is still open.
        if (isOperation && !isOpenTaskStatus(task.status)) continue;
        if (!isOperation && !isTaskSection(section)) continue;
        if (!isOperation && p.skipSections?.includes(section)) continue;

        const lines = p.lines.filter(
          (l) =>
            taskCoversLine(task, l) &&
            (isOperation || (sectionsMatching(l.section) as string[]).includes(section)),
        );
        if (lines.length === 0) continue;

        const summary = lines.map(describeNotice).join('; ');
        await this.addSystemLine(
          task,
          p.additional
            ? `ADDITIONAL BOOKING (version ${p.revisionNumber}) — ${actor} added to this booking: ${summary}`
            : `AMENDMENT (version ${p.revisionNumber}) — ${actor} amended this booking: ${summary}`,
          user,
        );

        // Who to tell: creator + named people, or the whole department when nobody is named.
        const named = [...(task.assignees ?? []).map((a) => a.id), ...(task.assigneeId ? [task.assigneeId] : [])];
        const audience = new Set<string>(named);
        if (task.authorId) audience.add(task.authorId);
        if (named.length === 0) for (const id of await this.departmentMemberIds(task.departmentIds ?? [])) audience.add(id);

        const bucket = isOperation ? 'operation' : (sectionsMatching(section as TaskSection) as string[]).slice().sort().join('+');
        const told = toldBySection.get(bucket) ?? new Set<string>();
        toldBySection.set(bucket, told);

        const ids = await this.notify(task, 'line_amended', user ?? undefined, {
          recipients: [...audience],
          allowDepartment: true,
          excerpt: excerpt(summary, 240),
          exclude: told,
          revision: p.revisionNumber,
          additional: p.additional,
        });
        ids.forEach((id) => told.add(id));
      }
    } catch (err) {
      this.logger.warn(`notifyAmendedLines failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
  }

  /**
   * ADDITIONAL BOOKING (pre night, post night, airport arrival / departure) — tells the department that has to work
   * the new lines, with a clear "Additional booking" task:
   *   • pre night / post night            → the Reservation department (the Stay section),
   *   • airport arrival / airport departure → the Transport department (the Transport section).
   * It is a normal section task (the same thing "Assign Task" on an Itinerary band creates), so it shows on My Tasks,
   * the dashboard task list and the booking's Itinerary band, and every member of the department gets the bell
   * notification (+ e-mail) "Additional booking: booking file …". The person who made the addition is never told.
   * Returns the sections that got a task. Best-effort: never throws, never blocks the (already saved) addition.
   */
  async notifyAdditionalBooking(
    p: {
      bookingId: string;
      revisionNumber: number;
      items: { kind: 'pre_night' | 'post_night' | 'airport_arrival' | 'airport_departure'; dayNumber: number; detail: string }[];
      /** false when the booking was not confirmed yet (the note then does not call it a confirmed booking). Default true. */
      bookingWasConfirmed?: boolean;
    },
    user?: RequestUser | null,
  ): Promise<TaskSection[]> {
    const created: TaskSection[] = [];
    try {
      const actor = fullName(user) ?? 'Someone';
      const groups: { section: TaskSection; noun: string; kinds: string[]; work: string }[] = [
        { section: 'stay', noun: 'Stay', kinds: ['pre_night', 'post_night'], work: 'hotel booking for the new night(s)' },
        { section: 'transport', noun: 'Transport', kinds: ['airport_arrival', 'airport_departure'], work: 'transport (vehicle number and road captain) for the new transfer(s)' },
      ];
      const label: Record<string, string> = {
        pre_night: 'Pre night',
        post_night: 'Post night',
        airport_arrival: 'Airport arrival',
        airport_departure: 'Airport departure',
      };
      for (const g of groups) {
        const items = p.items.filter((i) => g.kinds.includes(i.kind));
        if (items.length === 0) continue;
        const list = items.map((i) => `${label[i.kind]} (Day ${i.dayNumber}${i.detail ? ` · ${i.detail}` : ''})`).join('; ');
        const note =
          `ADDITIONAL BOOKING (version ${p.revisionNumber}) — ${actor} added to this ${p.bookingWasConfirmed === false ? '' : 'confirmed '}booking: ${list}. ` +
          `Please arrange the ${g.work} and confirm the new ${g.noun} line(s) on the Itinerary tab. Only the new lines are Pending.`;
        try {
          await this.assignSection(
            p.bookingId,
            { section: g.section, note, headline: 'Additional booking', itineraryScope: 'additional' } as AssignSectionTaskDto,
            user,
          );
          created.push(g.section);
        } catch (err) {
          this.logger.warn(`Additional-booking task (${g.section}) failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
        }
      }
    } catch (err) {
      this.logger.warn(`notifyAdditionalBooking failed for booking ${p.bookingId}: ${(err as Error)?.message}`);
    }
    return created;
  }

  private async fanOutStatusChange(
    tasks: BookingTask[],
    user: RequestUser | null | undefined,
    copy: { line: string; what: string; excerpt: string },
  ): Promise<void> {
    const alreadyTold = new Set<string>();
    for (const task of tasks) {
      await this.addSystemLine(task, copy.line, user);
      const told = await this.notify(task, 'status_changed', user ?? undefined, {
        what: copy.what,
        excerpt: copy.excerpt,
        exclude: alreadyTold,
      });
      told.forEach((id) => alreadyTold.add(id));
    }
  }

  // ── Notifications ───────────────────────────────────────────────────────

  private async notify(
    task: BookingTask,
    kind: TaskNotifyKind,
    currentUser?: RequestUser,
    opts: NotifyOpts = {},
  ): Promise<string[]> {
    try {
      return await this.doNotify(task, kind, currentUser, opts);
    } catch (err) {
      this.logger.warn(`notify(${kind}) failed for task ${task.id}: ${(err as Error)?.message}`);
      return [];
    }
  }

  private async doNotify(
    task: BookingTask,
    kind: TaskNotifyKind,
    currentUser: RequestUser | undefined,
    opts: NotifyOpts,
  ): Promise<string[]> {
    const booking = await this.bookingRepo.findOne({ where: { id: task.bookingId } });
    if (!booking) return [];

    const actorId = currentUser?.id ?? null;
    const actorName = kind === 'system_due' ? 'Travel ERP' : fullName(currentUser) || 'Someone';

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
    //
    // Department-shared tasks ("Assign Task" tasks, and tasks routed to a department with nobody
    // named): the department members the task was just routed to are explicitly allowed
    // (`allowDepartment`), and once a
    // department member has taken part in the chat they are "on the task" too.
    const onTask = this.participantIds(task);
    if (this.isDepartmentShared(task)) {
      if (opts.allowDepartment) for (const id of opts.recipients ?? []) onTask.add(id);
      const talkers = await this.replyRepo
        .createQueryBuilder('r')
        .select('DISTINCT r.authorId', 'authorId')
        .where('r.taskId = :taskId', { taskId: task.id })
        .andWhere('r.authorId IS NOT NULL')
        .getRawMany<{ authorId: string }>();
      for (const t of talkers) if (t.authorId) onTask.add(t.authorId);
    }
    const recipientIds = (opts.recipients ?? [...onTask]).filter(
      (id) => !!id && onTask.has(id) && id !== actorId && !opts.exclude?.has(id),
    );
    if (recipientIds.length === 0) return [];

    // Contact details for people who are on the task only through their department.
    const missing = recipientIds.filter((id) => !participants.has(id));
    if (missing.length) {
      const rows = await this.userRepo.find({ where: { id: In(missing) } });
      for (const u of rows) participants.set(u.id, { name: fullName(u), email: u.email ?? null });
    }

    // A block booking has no ref number until QT Generate — use its file name so messages are never blank.
    const bookingRef = bookingDisplayRef(booking);
    const bookingLabel = booking.customerName ? `${bookingRef} — ${booking.customerName}` : bookingRef;
    // Section tasks open the exact spot on the Itinerary tab; ordinary tasks open the Communication tab.
    const link =
      task.section && isTaskSection(task.section)
        ? sectionTaskLink(task.bookingId, task.section, task.id, task.itineraryScope)
        : `/bookings/${task.bookingId}?tab=communication&task=${task.id}`;
    const dept = task.title; // auto-derived department names
    const sectionLabel = task.section && isTaskSection(task.section) ? TASK_SECTION_LABEL[task.section] : null;

    const copy: Record<TaskNotifyKind, { type: string; title: string; message: string }> = {
      assigned: sectionLabel
        ? {
            type: 'booking_task_section_assigned',
            title: opts.headline ? `${opts.headline}: booking file ${bookingRef}` : `You have a new task for booking file ${bookingRef}`,
            message: `${actorName} · ${sectionLabel}${task.itineraryTitle ? ` (${task.itineraryTitle})` : ''}${task.description ? ` — ${excerpt(task.description)}` : ''}`,
          }
        : { type: 'booking_task_assigned', title: `${actorName} assigned you a task on ${bookingLabel}`, message: `${dept} — ${excerpt(task.description ?? '')}`.replace(/ — $/, '') },
      status_changed: {
        type: 'booking_task_status_changed',
        title: `${actorName} changed ${opts.what ?? 'a status'} on ${bookingLabel}`,
        message: `${sectionLabel ? `${sectionLabel} · ` : ''}${opts.excerpt ?? dept}`,
      },
      reply: { type: 'booking_task_reply', title: `${actorName} replied on a task in ${bookingLabel}`, message: opts.excerpt ?? dept },
      resolved: { type: 'booking_task_resolved', title: `${actorName} resolved a task on ${bookingLabel}`, message: dept },
      reopened: { type: 'booking_task_reopened', title: `${actorName} reopened a task on ${bookingLabel}`, message: dept },
      system_due: {
        type: FINAL_BOOKING_NOTIFICATION_TYPE,
        title: opts.title ?? `Final booking due: ${bookingRef}`,
        message: opts.excerpt ?? dept,
      },
      vendor_response: {
        type: 'booking_task_vendor_response',
        title: `${sectionLabel ?? 'Vendor'} request on ${bookingLabel}: ${opts.excerpt?.split(' — ')[0] ?? 'updated'}`,
        message: `${actorName}${task.itineraryTitle ? ` · ${task.itineraryTitle}` : ''}${opts.excerpt?.includes(' — ') ? ` — ${opts.excerpt.split(' — ').slice(1).join(' — ')}` : ''}`,
      },
      // The pick-up time of a transport line was changed. Same notification type as a status change, so it shows in the
      // bell, Task Updates, My Tasks and the dashboard like any other task update.
      pickup_changed: {
        type: 'booking_task_status_changed',
        title: `Transport pickup time updated · Booking file ${bookingRef}`,
        message: `${actorName} · ${opts.excerpt ?? dept}`,
      },
      // A booking amendment added / updated / removed lines the recipient's department looks after. Reuses the
      // 'status_changed' notification type so it shows in the bell, Task Updates and My Tasks like any other task update.
      line_amended: {
        type: 'booking_task_status_changed',
        title: opts.additional
          ? `Additional booking${opts.revision ? ` (version ${opts.revision})` : ''} · Booking file ${bookingRef} — please review ${sectionLabel && task.section !== 'operation' ? `the ${sectionLabel} section` : 'the additions'}`
          : `Amendment${opts.revision ? ` (version ${opts.revision})` : ''} · Booking file ${bookingRef} — please review ${sectionLabel && task.section !== 'operation' ? `the ${sectionLabel} section` : 'the changes'}`,
        message: opts.additional ? `${actorName} added: ${opts.excerpt ?? dept}` : `${actorName} amended: ${opts.excerpt ?? dept}`,
      },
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
      kind === 'assigned' || kind === 'system_due' ? recipientIds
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
          taskTitle: sectionLabel ? `${sectionLabel}${task.itineraryTitle ? ` (${task.itineraryTitle})` : ''} — ${dept}` : dept,
          taskDescription: task.description ?? undefined,
          bookingUrl: buildFrontendUrl(link),
          kind: kind === 'resolved' ? 'completed' : 'assigned',
        };
        await this.notificationService.sendEmail(who.email, title, bookingTaskHtml(params), bookingTaskText(params));
      } catch { /* best-effort */ }
    }
    return recipientIds;
  }
}
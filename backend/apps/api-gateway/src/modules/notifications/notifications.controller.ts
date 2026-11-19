import { Controller, Get, Patch, Param, ParseUUIDPipe, Query, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser, User } from '@app/auth';
import { BookingTask, BookingTaskStatus } from '../bookings/entities/booking-task.entity';
import { NotificationService } from '@app/notification';
import type { RequestUser } from '../itinerary/services/itinerary.service';

// Roles that can see everyone's notifications, not just their own — mirrors
// the OWNERSHIP_BYPASS_ROLES set in ItineraryService (super_admin/admin see
// every record regardless of who created it; this is the same idea applied
// to the notification feed for dashboard visibility).
const ADMIN_ROLES = ['super_admin', 'admin'];

type FeedRow = Awaited<ReturnType<NotificationService['listForUser']>>[number];

/** Every booking-task notification links to its task as `?task=<uuid>` (see BookingTaskService#doNotify). */
const TASK_ID_IN_LINK = /[?&]task=([0-9a-fA-F-]{36})(?:&|$)/;
const TASK_NOTIFICATION_PREFIX = 'booking_task_';

/** How many of a user's newest notifications are inspected per request. */
const SCAN_PAGE_SIZE = 100;
const SCAN_MAX_ROWS = 2000;
const UNREAD_SCAN_MAX_ROWS = 300;
const DEFAULT_PAGE_SIZE = 30;

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationService: NotificationService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(BookingTask)
    private readonly taskRepo: Repository<BookingTask>,
  ) {}

  /**
   * AUTO-REMOVAL OF RESOLVED TASKS: a notification about a task (assigned, reply, status change,
   * resolved …) stops being shown the moment that task is resolved — for the assigner and every
   * assignee alike. Nothing is deleted: if the task is reopened its notifications show again.
   * Returns the ids of the given notifications that belong to a resolved task.
   */
  private async hiddenByResolvedTask(rows: FeedRow[]): Promise<Set<string>> {
    const taskIdByNotification = new Map<string, string>();
    for (const n of rows) {
      if (!n.type?.startsWith(TASK_NOTIFICATION_PREFIX) || !n.link) continue;
      const m = TASK_ID_IN_LINK.exec(n.link);
      if (m) taskIdByNotification.set(n.id, m[1]);
    }
    if (taskIdByNotification.size === 0) return new Set();

    let resolved = new Set<string>();
    try {
      const done = await this.taskRepo.find({
        where: { id: In([...new Set(taskIdByNotification.values())]), status: BookingTaskStatus.DONE },
        select: ['id'],
      });
      resolved = new Set(done.map((t) => t.id));
    } catch {
      // Best-effort: if the lookup fails, show everything rather than break the bell.
      return new Set();
    }
    const hidden = new Set<string>();
    for (const [notificationId, taskId] of taskIdByNotification) if (resolved.has(taskId)) hidden.add(notificationId);
    return hidden;
  }

  /**
   * Walks the user's notifications newest-first, page by page, splitting them into the ones to show
   * and the ones hidden because their task is resolved. Stops once `enough` visible rows were found.
   */
  private async scanFeed(
    userId: string,
    maxRows: number,
    enoughVisible?: number,
  ): Promise<{ visible: FeedRow[]; hidden: FeedRow[] }> {
    const visible: FeedRow[] = [];
    const hidden: FeedRow[] = [];
    const seen = new Set<string>();
    let offset = 0;
    while (offset < maxRows && (enoughVisible === undefined || visible.length < enoughVisible)) {
      const page = await this.notificationService.listForUser(userId, SCAN_PAGE_SIZE, offset);
      const fresh = page.filter((n) => !seen.has(n.id));
      if (fresh.length === 0) break; // end of the feed (or a service that ignores offset)
      fresh.forEach((n) => seen.add(n.id));
      offset += page.length;
      const hide = await this.hiddenByResolvedTask(fresh);
      for (const n of fresh) (hide.has(n.id) ? hidden : visible).push(n);
    }
    return { visible, hidden };
  }

  // No @RequirePermission — any authenticated user reads their own feed
  // (PermissionsGuard allows through when no permission is declared).

  private isAdmin(user: RequestUser | null): boolean {
    return !!user?.roles?.some((r) => ADMIN_ROLES.includes(r));
  }

  @Get()
  @ApiOperation({ summary: "Current user's notifications (header bell uses the default page, /notifications page paginates with limit+offset)" })
  async list(
    @CurrentUser('id') userId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const take = limit && Number(limit) > 0 ? Number(limit) : DEFAULT_PAGE_SIZE;
    const skip = offset && Number(offset) > 0 ? Number(offset) : 0;
    // Notifications of resolved tasks are left out (see hiddenByResolvedTask).
    const { visible } = await this.scanFeed(userId, SCAN_MAX_ROWS, skip + take);
    return visible.slice(skip, skip + take);
  }

  @Get('count')
  @ApiOperation({ summary: "Current user's total notification count (read + unread) — backs the /notifications page's 'Load more'" })
  async count(@CurrentUser('id') userId: string) {
    const [total, { hidden }] = await Promise.all([
      this.notificationService.countForUser(userId),
      this.scanFeed(userId, SCAN_MAX_ROWS),
    ]);
    return { count: Math.max(0, total - hidden.length) };
  }

  @Get('unread-count')
  @ApiOperation({ summary: "Current user's unread notification count" })
  async unreadCount(@CurrentUser('id') userId: string) {
    // Unread items are almost always recent, so only the newest rows are inspected here (this is polled).
    const [unread, { hidden }] = await Promise.all([
      this.notificationService.unreadCount(userId),
      this.scanFeed(userId, UNREAD_SCAN_MAX_ROWS),
    ]);
    return { count: Math.max(0, unread - hidden.filter((n) => !n.isRead).length) };
  }

  /**
   * Office-wide activity feed for super_admin/admin — every user's
   * notifications (comments, mentions, Verify & Lock requests, etc), not
   * just the caller's own, so an admin can see everything happening across
   * the team from the dashboard at a glance. 403s for anyone else; the
   * frontend only calls this when useAuth().isSuperAdmin (or the "admin"
   * role) is true, but the guard here is the real enforcement.
   */
  @Get('admin/all')
  @ApiOperation({ summary: 'Every user\'s notifications, newest first (super_admin/admin only)' })
  async listAllForAdmin(
    @CurrentUser() user: RequestUser | null,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    if (!this.isAdmin(user)) {
      throw new ForbiddenException('Only admins can view the team-wide notification feed');
    }
    const notifications = await this.notificationService.listAllRecent(
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
    const userIds = [...new Set(notifications.map((n) => n.userId))];
    const recipients = userIds.length ? await this.userRepo.find({ where: { id: In(userIds) } }) : [];
    const recipientMap = new Map(recipients.map((u) => [u.id, u]));
    return notifications.map((n) => {
      const recipient = recipientMap.get(n.userId);
      return {
        ...n,
        recipientName: recipient ? [recipient.firstName, recipient.lastName].filter(Boolean).join(' ').trim() : null,
        recipientEmail: recipient?.email ?? null,
      };
    });
  }

  @Get('admin/count')
  @ApiOperation({ summary: 'Total notification count across every user (super_admin/admin only)' })
  async countAllForAdmin(@CurrentUser() user: RequestUser | null) {
    if (!this.isAdmin(user)) {
      throw new ForbiddenException('Only admins can view the team-wide notification feed');
    }
    const count = await this.notificationService.countAllRecent();
    return { count };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one notification read' })
  markRead(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.notificationService.markRead(id, userId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: "Mark all of the current user's notifications read" })
  markAllRead(@CurrentUser('id') userId: string) {
    return this.notificationService.markAllRead(userId);
  }
}
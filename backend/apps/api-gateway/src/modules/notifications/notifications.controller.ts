import { Controller, Get, Patch, Param, ParseUUIDPipe, Query, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser, User } from '@app/auth';
import { NotificationService } from '@app/notification';
import type { RequestUser } from '../itinerary/services/itinerary.service';

// Roles that can see everyone's notifications, not just their own — mirrors
// the OWNERSHIP_BYPASS_ROLES set in ItineraryService (super_admin/admin see
// every record regardless of who created it; this is the same idea applied
// to the notification feed for dashboard visibility).
const ADMIN_ROLES = ['super_admin', 'admin'];

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationService: NotificationService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  // No @RequirePermission — any authenticated user reads their own feed
  // (PermissionsGuard allows through when no permission is declared).

  private isAdmin(user: RequestUser | null): boolean {
    return !!user?.roles?.some((r) => ADMIN_ROLES.includes(r));
  }

  @Get()
  @ApiOperation({ summary: "Current user's notifications (header bell uses the default page, /notifications page paginates with limit+offset)" })
  list(
    @CurrentUser('id') userId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.notificationService.listForUser(
      userId,
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
  }

  @Get('count')
  @ApiOperation({ summary: "Current user's total notification count (read + unread) — backs the /notifications page's 'Load more'" })
  count(@CurrentUser('id') userId: string) {
    return this.notificationService.countForUser(userId).then((count) => ({ count }));
  }

  @Get('unread-count')
  @ApiOperation({ summary: "Current user's unread notification count" })
  unreadCount(@CurrentUser('id') userId: string) {
    return this.notificationService.unreadCount(userId).then((count) => ({ count }));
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
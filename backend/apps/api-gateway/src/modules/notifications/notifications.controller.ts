import { Controller, Get, Patch, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser } from '@app/auth';
import { NotificationService } from '@app/notification';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  // No @RequirePermission — any authenticated user reads their own feed
  // (PermissionsGuard allows through when no permission is declared).

  @Get()
  @ApiOperation({ summary: "Current user's recent notifications (header bell)" })
  list(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.notificationService.listForUser(userId, limit ? Number(limit) : undefined);
  }

  @Get('unread-count')
  @ApiOperation({ summary: "Current user's unread notification count" })
  unreadCount(@CurrentUser('id') userId: string) {
    return this.notificationService.unreadCount(userId).then((count) => ({ count }));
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

import { Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingTaskService } from '../services/booking-task.service';
import { TransportAllocationReminderService } from '../services/transport-allocation-reminder.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Cross-booking task inbox behind the "My Tasks" navbar item and page.
 * Strictly per-user: only tasks the signed-in user created or is assigned to
 * are ever returned (same rule as every other task endpoint).
 */
@ApiTags('My Tasks')
@ApiBearerAuth()
@Controller('my-tasks')
export class MyTasksController {
  constructor(
    private readonly taskService: BookingTaskService,
    private readonly transportReminders: TransportAllocationReminderService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Every task the current user created or is assigned to, across all bookings" })
  @RequirePermission('bookings.view')
  list(@CurrentUser() user: RequestUser | null) {
    return this.taskService.listMine(user ?? undefined);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Open + unseen counts for the navbar badge' })
  @RequirePermission('bookings.view')
  async summary(@CurrentUser() user: RequestUser | null) {
    const summary = await this.taskService.mineSummary(user ?? undefined);
    // The Transport team's monthly reminder is an open item on their My Tasks page too. Best-effort: never breaks the badge.
    const reminders = await this.transportReminders.openCountFor(user ?? undefined).catch(() => 0);
    return reminders > 0 ? { ...summary, total: summary.total + reminders, open: summary.open + reminders } : summary;
  }

  @Get('reminders')
  @ApiOperation({ summary: "Open department reminders for the current user (Transport: the monthly \"Transport allocation reminder\")" })
  @RequirePermission('bookings.view')
  reminders(@CurrentUser() user: RequestUser | null) {
    return this.transportReminders.listOpenFor(user ?? undefined);
  }

  @Patch('reminders/:id/resolve')
  @ApiOperation({ summary: 'Mark the Transport allocation reminder resolved (any Transport department member)' })
  @RequirePermission('bookings.view')
  resolveReminder(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.transportReminders.resolve(id, user ?? undefined);
  }
}
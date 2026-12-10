import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingTaskService } from '../services/booking-task.service';
import { DeleteMyTasksDto } from '../dto/task.dto';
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
  constructor(private readonly taskService: BookingTaskService) {}

  @Get()
  @ApiOperation({ summary: "Every task the current user created or is assigned to, across all bookings" })
  @RequirePermission('bookings.view')
  list(@CurrentUser() user: RequestUser | null) {
    return this.taskService.listMine(user ?? undefined);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Open + unseen counts for the navbar badge' })
  @RequirePermission('bookings.view')
  summary(@CurrentUser() user: RequestUser | null) {
    return this.taskService.mineSummary(user ?? undefined);
  }

  @Post('delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete one or more of my own tasks (restricted to one named user)' })
  @RequirePermission('bookings.view')
  removeMany(@Body() dto: DeleteMyTasksDto, @CurrentUser() user: RequestUser | null) {
    return this.taskService.removeMine(dto.ids, user ?? undefined);
  }
}
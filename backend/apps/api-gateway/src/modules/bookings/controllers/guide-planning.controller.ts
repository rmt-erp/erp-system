import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { GuidePlanningService } from '../services/guide-planning.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Guide Planning sheet (Bookings → Guide Planning). Read-only.
 *
 * Mounted at `guide-planning` (NOT under `bookings/`) so it can never be swallowed by BookingsController's
 * `bookings/:id` routes, whatever order the controllers are registered in.
 */
@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('guide-planning')
export class GuidePlanningController {
  constructor(private readonly service: GuidePlanningService) {}

  @Get()
  @ApiOperation({ summary: 'Guide planning sheet: every booking with the guides / assistant guides planned on it' })
  @RequirePermission('bookings.view')
  list(@CurrentUser() user: RequestUser | null, @Query('date') date?: string) {
    return this.service.list(user ?? undefined, /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : undefined);
  }
}
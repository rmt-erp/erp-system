import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { TransportPlanningService } from '../services/transport-planning.service';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Transport Planning sheet (Resource Planning → Transport Planning). Read-only.
 *
 * Mounted at `transport-planning` (NOT under `bookings/`) so it can never be swallowed by BookingsController's
 * `bookings/:id` routes, whatever order the controllers are registered in.
 */
@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('transport-planning')
export class TransportPlanningController {
  constructor(private readonly service: TransportPlanningService) {}

  @Get('movements')
  @ApiOperation({ summary: 'Transport movement: every transport of every booking, one row per movement' })
  @RequirePermission('bookings.view')
  movements() {
    return this.service.movements();
  }

  @Get()
  @ApiOperation({ summary: 'Transport planning sheet: every booking with the road captain, vehicle and vehicle number planned on it' })
  @RequirePermission('bookings.view')
  list(@CurrentUser() user: RequestUser | null) {
    return this.service.list(user ?? undefined);
  }
}
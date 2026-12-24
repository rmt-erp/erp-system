import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser, User, hasAdminTierRole } from '@app/auth';
import { sectionForDepartment } from '../utils/task-section.util';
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
  constructor(
    private readonly service: TransportPlanningService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  @Get('movements')
  @ApiOperation({ summary: 'Transport movement: every transport of every booking, one row per movement' })
  @RequirePermission('bookings.view')
  async movements(@CurrentUser() user: RequestUser | null) {
    await this.assertTransport(user);
    return this.service.movements();
  }

  @Get('movements/options')
  @ApiOperation({ summary: 'Transport movement: filter lists (inventory vehicle numbers, transport vendors)' })
  @RequirePermission('bookings.view')
  async movementOptions(@CurrentUser() user: RequestUser | null) {
    await this.assertTransport(user);
    return this.service.movementOptions();
  }

  private async assertTransport(user: RequestUser | null) {
    // Transport department only (Super Admin / Admin keep access).
    if (!hasAdminTierRole(user?.roles)) {
      const row = user?.id ? await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] }) : null;
      if (sectionForDepartment(row?.department) !== 'transport') {
        throw new ForbiddenException('Transport Movement is only available to the Transport department');
      }
    }
  }

  @Get()
  @ApiOperation({ summary: 'Transport planning sheet: every booking with the road captain, vehicle and vehicle number planned on it' })
  @RequirePermission('bookings.view')
  list(@CurrentUser() user: RequestUser | null, @Query('date') date?: string) {
    return this.service.list(user ?? undefined, /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : undefined);
  }
}
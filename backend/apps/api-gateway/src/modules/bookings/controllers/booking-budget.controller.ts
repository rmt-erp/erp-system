import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, CurrentUser, hasAdminTierRole } from '@app/auth';
import { BookingBudgetService } from '../services/booking-budget.service';
import { UpdateBookingBudgetDto } from '../dto/update-booking-budget.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingBudgetController {
  constructor(private readonly service: BookingBudgetService) {}

  // `bookings/:id/budget` is a three-segment path, so it can never be swallowed by BookingsController's
  // `bookings/:id` routes (same reasoning as `:id/invoice-tracking`).
  @Get(':id/budget')
  @ApiOperation({ summary: 'The saved Preliminary and Final budgets of a booking' })
  @RequirePermission('bookings.view')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.get(id, user ?? undefined);
  }

  @Put(':id/budget/:kind')
  @ApiOperation({ summary: 'Save (or clear with null) the Preliminary or Final budget of a booking' })
  @RequirePermission('bookings.view')
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Body() dto: UpdateBookingBudgetDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Only Super Admin / Admin may change a budget; everyone else can only read it (view-only on the budget page).
    if (!hasAdminTierRole(user?.roles)) throw new ForbiddenException('Only an admin can edit a budget');
    return this.service.save(id, kind, dto.budget, user ?? undefined);
  }
}
import { Controller, ForbiddenException, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, hasSuperAdminRole } from '@app/auth';
import { BookingRevisionService } from '../services/booking-revision.service';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * One-off maintenance: moves the pre / post nights of bookings made on the New Booking page out of
 * Booking.addedItems and into the booking's itinerary days, so the Itinerary tab shows them under "Additional
 * booking itinerary" and the Additional booking window lists them. See BookingRevisionService#normalizeLegacyNights.
 *
 * Its own path (not under bookings/:id) because it spans bookings. Super Admin only.
 *   GET  bookings-maintenance/legacy-nights/preview   → what WOULD change, nothing is written
 *   POST bookings-maintenance/legacy-nights/apply     → does it
 * Both accept ?bookingNumber=… (one booking) and ?limit=… (first N, oldest first) so it can be tried on one booking first.
 */
@ApiTags('Booking maintenance')
@ApiBearerAuth()
@Controller('bookings-maintenance/legacy-nights')
export class BookingLegacyNightsController {
  constructor(private readonly revisionService: BookingRevisionService) {}

  private assertSuperAdmin(user: RequestUser | null) {
    if (!hasSuperAdminRole(user?.roles)) throw new ForbiddenException('Only a super admin can run this');
  }

  private static limitOf(raw?: string): number | undefined {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }

  @Get('preview')
  @ApiOperation({ summary: 'Super admin: list the bookings whose pre / post nights would be moved into the itinerary (writes nothing)' })
  @ApiQuery({ name: 'bookingNumber', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @RequirePermission('bookings.view')
  preview(@CurrentUser() user: RequestUser | null, @Query('bookingNumber') bookingNumber?: string, @Query('limit') limit?: string) {
    this.assertSuperAdmin(user);
    return this.revisionService.normalizeLegacyNights({
      apply: false,
      bookingNumber: bookingNumber?.trim() || undefined,
      limit: BookingLegacyNightsController.limitOf(limit),
    });
  }

  @Post('apply')
  @ApiOperation({ summary: 'Super admin: move the pre / post nights of those bookings into the itinerary (each booking in its own transaction)' })
  @ApiQuery({ name: 'bookingNumber', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @RequirePermission('bookings.view')
  apply(@CurrentUser() user: RequestUser | null, @Query('bookingNumber') bookingNumber?: string, @Query('limit') limit?: string) {
    this.assertSuperAdmin(user);
    return this.revisionService.normalizeLegacyNights({
      apply: true,
      bookingNumber: bookingNumber?.trim() || undefined,
      limit: BookingLegacyNightsController.limitOf(limit),
    });
  }
}
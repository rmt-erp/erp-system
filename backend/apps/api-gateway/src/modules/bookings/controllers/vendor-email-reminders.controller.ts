import { Controller, ForbiddenException, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, hasAdminTierRole } from '@app/auth';
import { BookingVendorReminderService } from '../services/booking-vendor-reminder.service';
import { BookingHotelFinalTaskService } from '../services/booking-hotel-final-task.service';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * "Final bookings due" — the vendors that are due their final booking email + vouchers (15 days
 * before their first service). Its own path (not under bookings/:bookingId) because it spans
 * bookings. Each person only gets the sections their department handles (Reservation: all).
 */
@ApiTags('Vendor email reminders')
@ApiBearerAuth()
@Controller('vendor-email-reminders')
export class VendorEmailRemindersController {
  constructor(
    private readonly reminders: BookingVendorReminderService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
  ) {}

  @Get('due')
  @ApiOperation({ summary: 'Final booking emails coming due, for the signed-in user\'s department' })
  @RequirePermission('bookings.view')
  due(@CurrentUser() user: RequestUser | null) {
    return this.reminders.listDue(user ?? undefined);
  }

  @Post('hotel-final-tasks/sync')
  @ApiOperation({ summary: 'Admin: create the "Final booking due" Reservation tasks now instead of waiting for 08:15' })
  @RequirePermission('bookings.view')
  async syncHotelTasks(@CurrentUser() user: RequestUser | null) {
    if (!hasAdminTierRole(user?.roles)) throw new ForbiddenException('Only an admin can run this');
    return this.hotelFinalTasks.runAll();
  }
}
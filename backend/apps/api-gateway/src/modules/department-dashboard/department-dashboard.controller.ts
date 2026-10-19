import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@app/auth';
import { DepartmentDashboardService } from './department-dashboard.service';
import { SendVendorEmailDto } from './dto/send-vendor-email.dto';
import { UpdateBookingStatusDto } from './dto/update-booking-status.dto';
import { UpdateLineStatusDto } from './dto/update-line-status.dto';
import type { RequestUser } from '../itinerary/services/itinerary.service';

/**
 * Backs the department-scoped dashboard (Transport / Reservation (Hotel) /
 * Ticketing / Permit / …). No @RequirePermission decorator on purpose —
 * this route is meant to be reachable by any authenticated staff member so
 * they can see their own department's slice of booked-itinerary data,
 * mirroring the "no decorator = any authenticated user" convention already
 * used elsewhere (see PermissionsGuard). Only super_admin users can
 * additionally pass ?departmentCode= to view any department — every other
 * role (including admin/*_manager) is pinned to their own assigned
 * department only — see DepartmentDashboardService#canSwitchDepartment.
 */
@ApiTags('Department Dashboard')
@ApiBearerAuth()
@Controller('department-dashboard')
export class DepartmentDashboardController {
  constructor(private readonly service: DepartmentDashboardService) {}

  @Get('summary')
  getSummary(
    @Query('departmentCode') departmentCode: string | undefined,
    @Query('search') search: string | undefined,
    @Query('status') status: string | undefined,
    @Query('fromDate') fromDate: string | undefined,
    @Query('toDate') toDate: string | undefined,
    @Query('requestStatus') requestStatus: string | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.getSummary(
      { departmentCode, search, status, fromDate, toDate, requestStatus },
      user ?? undefined,
    );
  }

  /**
   * Inline "Status" dropdown on the dashboard table — lets whoever's
   * looking at a department's bookings move one from draft → confirmed →
   * in_progress → completed (or cancel it) without leaving the dashboard.
   * Same "any authenticated user" access as the summary route; the service
   * itself still enforces that a non-super_admin can only touch a booking
   * that actually appears on their own department's dashboard.
   */
  @Patch('bookings/:bookingId/status')
  updateBookingStatus(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: UpdateBookingStatusDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.updateBookingStatus(bookingId, dto.status, user ?? undefined);
  }

  /**
   * Inline "Status" dropdown on ONE dashboard row — updates only that row
   * (Confirmed / Cancelled / Not Available / Wait Listed). Does not touch the
   * booking's own status or any other row. Same access rules as above.
   */
  @Patch('bookings/:bookingId/line-status')
  updateLineStatus(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: UpdateLineStatusDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.updateLineStatus(bookingId, dto.lineKey, dto.status, user ?? undefined);
  }

  /**
   * "Email Vendors" — sends one message to a set of vendors picked from the
   * current dashboard view (e.g. Reservation/Hotel staff emailing the hotels
   * behind a batch of bookings). Same "any authenticated user" access as the
   * summary route above — the vendor picker is itself already scoped to
   * whatever the caller could see on their own dashboard.
   */
  @Post('send-vendor-email')
  sendVendorEmail(
    @Body() dto: SendVendorEmailDto,
    @CurrentUser() user: (RequestUser & { firstName?: string; lastName?: string }) | null,
  ) {
    const sentBy = user
      ? { id: user.id ?? null, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || null, email: user.email ?? null }
      : undefined;
    return this.service.sendVendorEmail(dto, sentBy);
  }
}
import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingRevisionService } from '../services/booking-revision.service';
import { CreateBookingRevisionDto } from '../dto/create-booking-revision.dto';
import { CreateTripRevisionDto } from '../dto/create-trip-revision.dto';
import { CreateAdditionalBookingDto } from '../dto/create-additional-booking.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Amendments of a LOCKED (confirmed) booking, with full version history.
 *
 * Kept in its own controller so the existing booking / fulfilment controllers
 * are untouched. All routes are two-plus segments under bookings/:bookingId,
 * so none can collide with `GET bookings/:id`.
 */
@ApiTags('Booking Revisions')
@ApiBearerAuth()
@Controller('bookings/:bookingId/revisions')
export class BookingRevisionsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly revisionService: BookingRevisionService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Revision history of a booking, newest first (empty until it is first amended)' })
  @RequirePermission('bookings.view')
  async list(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.revisionService.list(bookingId);
  }

  // Declared BEFORE ':revisionNumber' so 'logs' is never read as a version number.
  @Get('logs')
  @ApiOperation({ summary: 'Amendment logs: every amendment, newest first, with what it changed as before → after rows' })
  @RequirePermission('bookings.view')
  async logs(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.revisionService.amendmentLogs(bookingId);
  }

  // Declared BEFORE ':revisionNumber' so 'edit-logs' is never read as a version number.
  @Get('edit-logs')
  @ApiOperation({ summary: 'Edit logs: every save of the booking Edit page, newest first, with what it changed as before → after rows' })
  @RequirePermission('bookings.view')
  async editLogs(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.bookingsService.editLogs(bookingId);
  }

  // Declared BEFORE ':revisionNumber' so 'additional-access' is never read as a version number.
  @Get('additional-access')
  @ApiOperation({ summary: 'May the signed-in user make an additional booking on this booking? (shows / hides the button)' })
  @RequirePermission('bookings.view')
  additionalAccess(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    return this.revisionService.additionalAccess(bookingId, user ?? undefined);
  }

  @Get(':revisionNumber')
  @ApiOperation({ summary: 'One revision including its full snapshot (for viewing / comparing an older version)' })
  @RequirePermission('bookings.view')
  async get(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('revisionNumber', ParseIntPipe) revisionNumber: number,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.revisionService.get(bookingId, revisionNumber);
  }

  @Post()
  @ApiOperation({ summary: 'Amend a locked booking: change only the selected days (and optionally the costing)' })
  // Route-level gate is bookings.view, same as PATCH bookings/:id: the booking's
  // creator may not hold bookings.edit. The real rule (creator / super admin /
  // admin / sales admin) is enforced in BookingRevisionService.
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.CREATED)
  create(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateBookingRevisionDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.revisionService.apply(bookingId, dto, user);
  }

  @Post('trip-details')
  @ApiOperation({
    summary: 'Amend a locked booking\'s travel dates, pax size and travellers. Removing a traveller needs an explicit list of who stays.',
  })
  // Same route-level gate and in-service rule as the day amendment above.
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.CREATED)
  createTripDetails(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateTripRevisionDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.revisionService.applyTripDetails(bookingId, dto, user);
  }

  @Post('additional')
  @ApiOperation({
    summary:
      'Additional booking on a locked booking: add pre nights, post nights, airport arrivals and airport departures as new days. The price is not changed.',
  })
  // Same route-level gate and in-service rule as the amendments above.
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.CREATED)
  createAdditional(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateAdditionalBookingDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.revisionService.applyAdditional(bookingId, dto, user);
  }
}
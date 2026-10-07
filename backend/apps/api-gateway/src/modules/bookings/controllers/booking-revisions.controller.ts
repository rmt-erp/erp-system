import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingRevisionService } from '../services/booking-revision.service';
import { CreateBookingRevisionDto } from '../dto/create-booking-revision.dto';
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
}
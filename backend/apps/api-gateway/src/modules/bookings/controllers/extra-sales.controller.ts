import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { RequestUser } from '../../itinerary/services/itinerary.service';
import { CreateExtraSaleDto } from '../dto/create-extra-sale.dto';
import { ExtraSalesService } from '../services/extra-sales.service';

/**
 * Extra Sales (nav → Extra Sales).
 *
 * Mounted at `extra-sales` (NOT under `bookings/`) so it can never be swallowed by BookingsController's
 * `bookings/:id` routes, whatever order the controllers are registered in.
 *
 * NOTE: every fixed-path route (years, form-lookups, booking-search, bookings/:id) is declared before any
 * `:id` route that gets added later, so a word like "years" is never read as an id.
 */
@ApiTags('Extra Sales')
@ApiBearerAuth()
@Controller('extra-sales')
export class ExtraSalesController {
  constructor(private readonly service: ExtraSalesService) {}

  @Get()
  @ApiOperation({ summary: 'Extra sales, newest first (search + year + status filter, paged). Declined ones are hidden unless status=declined' })
  @RequirePermission('bookings.view')
  list(
    @Query('search') search?: string,
    @Query('year') year?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list({
      search,
      year: year ? Number(year) : undefined,
      status,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @ApiOperation({ summary: 'Create an extra sale and give it the next EX number (Sales department and Super Admin only)' })
  @RequirePermission('bookings.view')
  create(@Body() dto: CreateExtraSaleDto, @CurrentUser() user: RequestUser | null) {
    return this.service.create(dto, user);
  }

  @Get('years')
  @ApiOperation({ summary: 'Years that have at least one extra sale (for the Year filter)' })
  @RequirePermission('bookings.view')
  years() {
    return this.service.years();
  }

  @Get('form-lookups')
  @ApiOperation({ summary: 'Create form: active brands (company dropdown) and guides (tour leader dropdown)' })
  @RequirePermission('bookings.view')
  formLookups() {
    return this.service.formLookups();
  }

  @Get('booking-search')
  @ApiOperation({ summary: 'Create form: find a booking by QT number, file name or customer (max 10 hits)' })
  @RequirePermission('bookings.view')
  searchBookings(@Query('q') q?: string) {
    return this.service.searchBookings(q ?? '');
  }

  @Get('by-booking/:bookingId')
  @ApiOperation({ summary: 'Every extra sale linked to a QT booking (feeds the "Extra itinerary" tab of its Itinerary section)' })
  @RequirePermission('bookings.view')
  byBooking(@Param('bookingId', ParseUUIDPipe) bookingId: string) {
    return this.service.byBooking(bookingId);
  }

  @Get('by-extra-booking/:bookingId')
  @ApiOperation({ summary: 'The extra sale whose companion booking this is (null when the booking is not an extra sale)' })
  @RequirePermission('bookings.view')
  byExtraBooking(@Param('bookingId', ParseUUIDPipe) bookingId: string) {
    return this.service.byExtraBooking(bookingId);
  }

  @Post(':id/open')
  @ApiOperation({ summary: 'Where an extra sale opens: its own booking-style page, or the linked booking\'s Extra itinerary tab' })
  @RequirePermission('bookings.view')
  open(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.open(id, user);
  }

  @Post(':id/verify')
  @ApiOperation({ summary: 'Approve — marks the extra sale approved/verified and closes its verification task (Super Admin only)' })
  @RequirePermission('bookings.view')
  verify(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.service.verify(id, user);
  }

  @Post(':id/decline')
  @ApiOperation({ summary: 'Decline an extra sale — hides it from the main list and closes its verification task (Super Admin only)' })
  @RequirePermission('bookings.view')
  decline(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string } | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.decline(id, body?.reason, user);
  }

  @Patch(':id/payment-status')
  @ApiOperation({ summary: 'Set the Payment Status (confirmed / cancelled) of an extra sale (Sales department and Super Admin only)' })
  @RequirePermission('bookings.view')
  paymentStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { status?: string } | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.service.updatePaymentStatus(id, body?.status, user);
  }

  @Get('bookings/:id')
  @ApiOperation({ summary: 'Create form: the details copied from the selected booking' })
  @RequirePermission('bookings.view')
  async bookingDetail(@Param('id', ParseUUIDPipe) id: string) {
    const detail = await this.service.bookingDetail(id);
    if (!detail) throw new NotFoundException('Booking not found');
    return detail;
  }
}
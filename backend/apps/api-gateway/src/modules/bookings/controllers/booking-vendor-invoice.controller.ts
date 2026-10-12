import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingVendorInvoiceService } from '../services/booking-vendor-invoice.service';
import { DecideInvoiceChangeDto, RequestInvoiceChangeDto, SaveVendorInvoiceDto } from '../dto/booking-vendor-invoice.dto';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Vendor invoice verification. Routes only need bookings.view; WHO may record / approve / decide is
 * decided in BookingVendorInvoiceService from the invoices.record / invoices.approve permissions
 * (Admin and Super Admin can do everything). Deliberately not blocked on confirmed bookings.
 */
@ApiTags('Booking vendor invoices')
@ApiBearerAuth()
@Controller('bookings/:bookingId/vendor-invoices')
export class BookingVendorInvoicesController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly invoices: BookingVendorInvoiceService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Vendors of this booking with their invoice, lock state and open change request' })
  @RequirePermission('bookings.view')
  async list(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.list(booking, user);
  }

  @Get('changes')
  @ApiOperation({ summary: 'Change requests on this booking\'s invoices, newest first' })
  @RequirePermission('bookings.view')
  async changes(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.changeHistory(bookingId, user);
  }

  @Put()
  @ApiOperation({ summary: 'Reservation Officer: record or edit (until approved) a vendor\'s invoice' })
  @RequirePermission('bookings.view')
  async save(@Param('bookingId', ParseUUIDPipe) bookingId: string, @Body() dto: SaveVendorInvoiceDto, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.save(booking, dto, user);
  }

  @Patch(':invoiceId/approve')
  @ApiOperation({ summary: 'Reservation Manager: approve — approver and date are set automatically; locks the service' })
  @RequirePermission('bookings.view')
  async approve(@Param('bookingId', ParseUUIDPipe) bookingId: string, @Param('invoiceId', ParseUUIDPipe) invoiceId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.approve(bookingId, invoiceId, user);
  }

  @Post(':invoiceId/change-requests')
  @ApiOperation({ summary: 'Ask the Admin to correct an approved invoice or unblock its service' })
  @RequirePermission('bookings.view')
  async requestChange(@Param('bookingId', ParseUUIDPipe) bookingId: string, @Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() dto: RequestInvoiceChangeDto, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.requestChange(bookingId, invoiceId, dto, user);
  }

  @Patch('changes/:changeId/decision')
  @ApiOperation({ summary: 'Admin: approve or reject a change request' })
  @RequirePermission('bookings.view')
  async decide(@Param('bookingId', ParseUUIDPipe) bookingId: string, @Param('changeId', ParseUUIDPipe) changeId: string, @Body() dto: DecideInvoiceChangeDto, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.invoices.decideChange(bookingId, changeId, dto, user);
  }
}

/**
 * Dashboard panels for vendor invoices. Its own path (not under bookings/:bookingId) because it
 * spans bookings: "awaiting approval" for the Reservation Manager, "change requests" for the Admin.
 */
@ApiTags('Booking vendor invoices')
@ApiBearerAuth()
@Controller('vendor-invoices')
export class VendorInvoiceQueueController {
  constructor(private readonly invoices: BookingVendorInvoiceService) {}

  @Get('queue')
  @ApiOperation({ summary: 'Invoices awaiting approval (Manager) and open change requests (Admin)' })
  @RequirePermission('bookings.view')
  queue(@CurrentUser() user: RequestUser | null) {
    return this.invoices.dashboardQueue(user);
  }
}
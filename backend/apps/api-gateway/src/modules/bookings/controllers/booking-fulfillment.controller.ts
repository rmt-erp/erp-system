import { Controller, Get, Post, Patch, Delete, Body, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermission, CurrentUser } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingSupplierStatusService } from '../services/booking-supplier-status.service';
import { BookingVoucherService } from '../services/booking-voucher.service';
import { BookingAmendmentService } from '../services/booking-amendment.service';
import { BookingCommentService } from '../services/booking-comment.service';
import { CreateSupplierStatusDto, UpdateSupplierStatusDto } from '../dto/supplier-status.dto';
import { GenerateVoucherDto } from '../dto/generate-voucher.dto';
import { CreateAmendmentDto } from '../dto/create-amendment.dto';
import { CreateCommentDto } from '../dto/create-comment.dto';
import { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * Fulfilment-side actions on a booking that happen *after* it's created:
 * tracking each supplier's own confirmation, generating vouchers off the
 * itinerary, and recording amendments. Kept separate from
 * BookingsController (which owns booking CRUD + the PDF/costing flow) so
 * that file doesn't grow unboundedly as more post-booking workflows land.
 */
@ApiTags('Booking Fulfilment')
@ApiBearerAuth()
@Controller('bookings/:bookingId')
export class BookingFulfillmentController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly supplierStatusService: BookingSupplierStatusService,
    private readonly voucherService: BookingVoucherService,
    private readonly amendmentService: BookingAmendmentService,
    private readonly commentService: BookingCommentService,
  ) {}

  // ── Supplier booking status tracking ────────────────────────────────────

  @Get('suppliers')
  @ApiOperation({ summary: 'List supplier confirmation statuses (hotel/transport/guide/flight) for this booking' })
  @RequirePermission('bookings.view')
  async listSuppliers(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.list(bookingId);
  }

  @Get('suppliers/summary')
  @ApiOperation({ summary: 'Confirmed / pending / cancelled roll-up across all suppliers for this booking' })
  @RequirePermission('bookings.view')
  async supplierSummary(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.summary(bookingId);
  }

  @Post('suppliers/auto-seed')
  @ApiOperation({ summary: 'Seed supplier status lines from the booking itinerary (hotels, transport, guides, flights already selected)' })
  @RequirePermission('bookings.edit')
  async autoSeedSuppliers(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.autoSeedFromItinerary(booking);
  }

  @Post('suppliers')
  @ApiOperation({ summary: 'Add a supplier status line manually (e.g. a supplier not on the itinerary)' })
  @RequirePermission('bookings.edit')
  async createSupplier(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateSupplierStatusDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.create(bookingId, dto);
  }

  @Patch('suppliers/:id')
  @ApiOperation({ summary: 'Update a supplier status line (confirm/cancel, confirmation number, notes)' })
  @RequirePermission('bookings.edit')
  async updateSupplier(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierStatusDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.update(bookingId, id, dto, user?.id);
  }

  @Delete('suppliers/:id')
  @ApiOperation({ summary: 'Remove a supplier status line' })
  @RequirePermission('bookings.edit')
  async removeSupplier(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.remove(bookingId, id);
  }

  // ── Voucher generation ───────────────────────────────────────────────────

  @Get('vouchers')
  @ApiOperation({ summary: 'List vouchers generated for this booking' })
  @RequirePermission('bookings.view')
  async listVouchers(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.voucherService.list(bookingId);
  }

  @Post('vouchers/generate')
  @ApiOperation({ summary: 'Auto-generate hotel/transfer vouchers from the booking itinerary data' })
  @RequirePermission('bookings.edit')
  async generateVouchers(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: GenerateVoucherDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.voucherService.generate(booking, dto, user?.id);
  }

  @Patch('vouchers/:id/mark-sent')
  @ApiOperation({ summary: 'Mark a voucher as sent to the supplier' })
  @RequirePermission('bookings.edit')
  async markVoucherSent(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.voucherService.markSent(bookingId, id);
  }

  @Delete('vouchers/:id')
  @ApiOperation({ summary: 'Delete a voucher' })
  @RequirePermission('bookings.edit')
  async removeVoucher(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.voucherService.remove(bookingId, id);
  }

  @Get('vouchers/:id/pdf')
  @ApiOperation({ summary: 'Download a voucher as PDF' })
  @RequirePermission('bookings.view')
  async downloadVoucher(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    const voucher = await this.voucherService.findOne(bookingId, id);
    const buffer = await this.voucherService.getPdfBuffer(bookingId, id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${voucher.voucherNumber}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  // ── Amendment workflow (date change / pax change with version history) ──

  @Get('amendments')
  @ApiOperation({ summary: 'Full amendment/version history for this booking' })
  @RequirePermission('bookings.view')
  async listAmendments(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.amendmentService.history(bookingId);
  }

  @Post('amendments')
  @ApiOperation({ summary: 'Apply a date-change or pax-change amendment to the booking and record it in version history' })
  @RequirePermission('bookings.edit')
  async createAmendment(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateAmendmentDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.amendmentService.apply(booking, dto, user?.id);
  }

  // ── Comments (discussion thread on the booking detail page) ─────────────

  @Get('comments')
  @ApiOperation({ summary: 'Full comment history for this booking, oldest first' })
  @RequirePermission('bookings.view')
  async listComments(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.commentService.history(bookingId);
  }

  @Post('comments')
  @ApiOperation({ summary: 'Post a new comment on this booking' })
  @RequirePermission('bookings.edit')
  async createComment(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.commentService.create(bookingId, dto, user ?? undefined);
  }

  @Delete('comments/:id')
  @ApiOperation({ summary: 'Delete a comment (author only)' })
  @RequirePermission('bookings.edit')
  async removeComment(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.commentService.remove(bookingId, id, user ?? undefined);
  }
}
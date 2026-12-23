import { Controller, Get, Post, Patch, Delete, Body, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermission, CurrentUser, hasAdminTierRole } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingSupplierStatusService } from '../services/booking-supplier-status.service';
import { BookingTourLeaderService } from '../services/booking-tour-leader.service';
import { BookingVoucherService } from '../services/booking-voucher.service';
import { BookingAmendmentService } from '../services/booking-amendment.service';
import { BookingTaskService, prettyStatus } from '../services/booking-task.service';
import { SECTION_BY_SUPPLIER_TYPE_VALUE } from '../utils/task-section.util';
import { BookingVendorEmailService } from '../services/booking-vendor-email.service';
import { BookingGuideEmailService } from '../services/booking-guide-email.service';
import { BookingVendorInvoiceService } from '../services/booking-vendor-invoice.service';
import { BookingAutoConfirmService } from '../services/booking-auto-confirm.service';
import { CreateSupplierStatusDto, FinalizeStayNightDto, UpdateItineraryTableLineDto, UpdateSupplierStatusDto, UpdateTransportPickupTimeDto } from '../dto/supplier-status.dto';
import { GenerateVoucherDto } from '../dto/generate-voucher.dto';
import { SetTourLeaderDto } from '../dto/tour-leader.dto';
import { CreateAmendmentDto } from '../dto/create-amendment.dto';
import {
  SendBookingVendorEmailDto,
  VendorEmailComposeQueryDto,
  VendorEmailVendorsQueryDto,
} from '../dto/booking-vendor-email.dto';
import { GuideEmailComposeQueryDto, SendBookingGuideEmailDto } from '../dto/booking-guide-email.dto';
import { AssignSectionTaskDto, CreateTaskDto, UpdateTaskDto, CreateTaskReplyDto, SetVendorResponseDto } from '../dto/task.dto';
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
    private readonly taskService: BookingTaskService,
    private readonly vendorEmailService: BookingVendorEmailService,
    private readonly guideEmailService: BookingGuideEmailService,
    private readonly invoices: BookingVendorInvoiceService,
    private readonly autoConfirm: BookingAutoConfirmService,
    private readonly tourLeaders: BookingTourLeaderService,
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
  // View permission is enough: this only adds the status lines the itinerary already has and are still missing.
  @RequirePermission('bookings.view')
  async autoSeedSuppliers(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    this.bookingsService.assertNotLocked(booking);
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
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    this.bookingsService.assertNotLocked(booking);
    await this.supplierStatusService.assertNewLineAllowed(bookingId, dto.supplierType, dto.supplierName, user);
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
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    this.bookingsService.assertNotLocked(booking);
    // Approved vendor invoice → this vendor's lines are frozen (Admin can still change them).
    await this.supplierStatusService.assertRowUnlocked(bookingId, id, user);
    // Status changes belong to the department that owns the supplier type (hotel → Reservation, …).
    if (dto.status !== undefined) {
      await this.supplierStatusService.assertMayChangeStatus(bookingId, id, user);
    }
    return this.saveSupplierUpdate(bookingId, id, dto, user);
  }

  /**
   * Saves a supplier-line update and, when the status changed, tells the people on the request (best-effort).
   * Shared by the full editor route above and the Itinerary-table route below — the callers do the access checks.
   */
  private async saveSupplierUpdate(
    bookingId: string,
    id: string,
    dto: UpdateSupplierStatusDto,
    user: RequestUser | null,
  ) {
    // Remember the status BEFORE the change so the change can be reported to the people on the request.
    const before = dto.status !== undefined ? await this.supplierStatusService.findLine(bookingId, id) : null;
    const saved = await this.supplierStatusService.update(bookingId, id, dto, user?.id, { enforceVehicleNumbers: true });
    await this.autoConfirm.run(bookingId, user);
    const section = SECTION_BY_SUPPLIER_TYPE_VALUE[saved.supplierType];
    if (before && section && before.status !== saved.status) {
      // Fire-and-forget (best-effort) — the status is already saved.
      void this.taskService.notifyLineStatusChange(
        {
          bookingId,
          section,
          lineLabel: `${saved.supplierName}${saved.dayNumber ? ` (Day ${saved.dayNumber})` : ''}`,
          from: prettyStatus(before.status),
          to: prettyStatus(saved.status) ?? saved.status,
        },
        user,
      );
    }
    return saved;
  }

  @Patch('itinerary-table/suppliers/:id')
  @ApiOperation({
    summary:
      'Itinerary table cells only: change a line\'s status, a transport line\'s vehicle number / road captain, or a guide line\'s guide — ' +
      'for a user holding bookings.itinerary_update (or bookings.edit) who works that band',
  })
  // Route-level gate: the full editor (bookings.edit) OR the table-only permission. The real rule — only the
  // department that owns the band (or an admin / an open task of that band) — is enforced for EVERY cell below.
  @RequirePermission('bookings.edit', 'bookings.itinerary_update')
  async updateSupplierFromTable(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryTableLineDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    this.bookingsService.assertNotLocked(booking);
    // Approved vendor invoice → this vendor's lines are frozen (Admin can still change them).
    await this.supplierStatusService.assertRowUnlocked(bookingId, id, user);
    await this.supplierStatusService.assertMayWorkTableLine(bookingId, id, dto, user);
    return this.saveSupplierUpdate(bookingId, id, dto, user);
  }

  // ── Tour leaders (Itinerary table → Guide column) ───────────────────────

  @Get('tour-leaders')
  @ApiOperation({
    summary:
      'How many tour leaders the booking\'s itinerary has (0 = none) and the names typed in so far, per day',
  })
  @RequirePermission('bookings.view')
  async getTourLeaders(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.tourLeaders.get(booking);
  }

  @Patch('itinerary-table/tour-leaders')
  @ApiOperation({ summary: 'Itinerary table → Guide: save the typed name of ONE tour leader slot on ONE day (Sales department + admin tier)' })
  @RequirePermission('bookings.edit', 'bookings.itinerary_update')
  async setTourLeader(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: SetTourLeaderDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    // The tour leader's NAME is often only known after the booking is confirmed: Super Admin / Admin may still type it
    // on a locked booking (Sales stays locked out, as for the rest of the Guide column).
    if (!hasAdminTierRole(user?.roles)) this.bookingsService.assertNotLocked(booking);
    await this.tourLeaders.assertMayEdit(user);
    return this.tourLeaders.set(booking, dto);
  }

  @Patch('itinerary-table/stay-finalize')
  @ApiOperation({
    summary:
      'Itinerary table → Stay → View more: finalize (or re-open) ONE Pre / Post night, so the stay vendor email lists only its finalized pax',
  })
  // Same gate as the other table cells; the real rule (the department that owns hotel lines, the admin tier, or an
  // open Stay task) is enforced in the service. Not switched off on a confirmed booking: Pre / Post nights are added
  // to those, and this only writes a marker on the night's hotel line.
  @RequirePermission('bookings.edit', 'bookings.itinerary_update')
  async finalizeStayNight(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: FinalizeStayNightDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Visibility check only (throws if the user may not open this booking).
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.supplierStatusService.setNightFinalized(bookingId, dto, user);
  }

  @Patch('itinerary-table/suppliers/:id/pickup-time')
  @ApiOperation({
    summary:
      'Itinerary table: change the pick-up time of ONE transport line of this booking, and tell the people on its Transport task(s)',
  })
  // Same gate as the other table cells. Unlike them it is NOT switched off when the booking is confirmed: a pick-up
  // time still changes after confirmation, and the Transport team has to hear about it. It never touches money or
  // the vendor invoice, so the confirmed-booking lock and the approved-invoice lock do not apply.
  @RequirePermission('bookings.edit', 'bookings.itinerary_update')
  async updateTransportPickupTime(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTransportPickupTimeDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Visibility check only (throws if the user may not open this booking).
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    await this.supplierStatusService.assertMayWorkPickupTime(bookingId, id, user);
    const { row, previous } = await this.supplierStatusService.setPickupTime(bookingId, id, dto, user?.id);
    const isReset = dto.pickupTime === null;
    const now = dto.pickupTime ?? dto.defaultPickupTime ?? null;
    if (previous !== now) {
      // Fire-and-forget (best-effort) — the time is already saved.
      void this.taskService.notifyTransportPickupChange(
        {
          bookingId,
          lineLabel: `${row.supplierName}${row.dayNumber ? ` (Day ${row.dayNumber})` : ''}`,
          from: previous,
          to: now,
          reset: isReset,
        },
        user,
      );
    }
    return row;
  }

  @Delete('suppliers/:id')
  @ApiOperation({ summary: 'Remove a supplier status line' })
  @RequirePermission('bookings.edit')
  async removeSupplier(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    this.bookingsService.assertNotLocked(booking);
    await this.supplierStatusService.assertRowUnlocked(bookingId, id, user);
    return this.supplierStatusService.remove(bookingId, id);
  }

  // ── Vendor emails (Reservation workflow: preliminary booking / amendment / final booking + vouchers) ───
  //
  // One email goes to ONE vendor about ONE booking (QT number). Who may send is decided in
  // BookingVendorEmailService (Reservation for every vendor section, the owning department for its
  // own section, Admin for any; Sales cannot) — so these routes only need bookings.view, which the
  // Reservation role has even though it cannot edit bookings. They are deliberately NOT blocked on
  // confirmed bookings: vendor communication happens after a booking is confirmed.

  @Get('vendor-emails')
  @ApiOperation({ summary: 'Every vendor email sent for this booking, newest first' })
  @RequirePermission('bookings.view')
  async vendorEmailHistory(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.vendorEmailService.history(bookingId);
  }

  // Fixed routes before any `:id` style route.
  @Get('vendor-emails/vendors')
  @ApiOperation({ summary: 'The vendors of one Itinerary-table section of this booking, with contact details and what was already sent to each' })
  @RequirePermission('bookings.view')
  async vendorEmailVendors(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Query() q: VendorEmailVendorsQueryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.vendorEmailService.listVendors(booking, q.section, user ?? undefined);
  }

  @Get('vendor-emails/tour-leader')
  @ApiOperation({ summary: "The booking's tour leader (name + phone) — shown on the Rooming List / Guest Activity List" })
  @RequirePermission('bookings.view')
  async vendorEmailTourLeader(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.vendorEmailService.bookingTourLeader(booking);
  }

  @Get('vendor-emails/compose')
  @ApiOperation({ summary: 'Pre-filled draft (To, CC, subject, body) of a preliminary / amendment / final email to one vendor' })
  @RequirePermission('bookings.view')
  async composeVendorEmail(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Query() q: VendorEmailComposeQueryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.vendorEmailService.compose(booking, q, user ?? undefined);
  }

  @Post('vendor-emails/send')
  @ApiOperation({ summary: 'Send the vendor email (final booking attaches the generated service vouchers; preliminary moves Sales\' request to On going)' })
  @RequirePermission('bookings.view')
  async sendVendorEmail(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: SendBookingVendorEmailDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.vendorEmailService.send(booking, dto, user ?? undefined);
  }

  // ── Guide emails (one guide per email — only that guide's own days, plus pax details) ───

  @Get('guide-emails/guides')
  @ApiOperation({ summary: 'The guides picked on this booking\'s itinerary, each with only the days they are on' })
  @RequirePermission('bookings.view')
  async guideEmailGuides(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.guideEmailService.listGuides(booking, user ?? undefined);
  }

  @Get('guide-emails/compose')
  @ApiOperation({ summary: 'Pre-filled draft of the email to one guide (their days, program, pax details)' })
  @RequirePermission('bookings.view')
  async composeGuideEmail(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Query() q: GuideEmailComposeQueryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.guideEmailService.compose(booking, q.guideId, user ?? undefined);
  }

  @Post('guide-emails/send')
  @ApiOperation({ summary: 'Send the email to one guide' })
  @RequirePermission('bookings.view')
  async sendGuideEmail(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: SendBookingGuideEmailDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.guideEmailService.send(booking, dto, user ?? undefined);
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
    this.bookingsService.assertNotLocked(booking);
    if (dto.departureDate || dto.returnDate) {
      await this.invoices.assertNoApprovedInvoice(bookingId, user);
    }
    return this.amendmentService.apply(booking, dto, user?.id);
  }

  // ── Tasks (department-routed, multi-assignee task chat on the booking detail page's Communication tab) ───

  @Get('tasks')
  @ApiOperation({ summary: 'Full task list for this booking, oldest first (with reply counts)' })
  @RequirePermission('bookings.view')
  async listTasks(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.history(bookingId, user ?? undefined);
  }

  @Get('tasks/summary')
  @ApiOperation({ summary: 'Todo / in-progress / done / cancelled / overdue roll-up for this booking\'s tasks' })
  @RequirePermission('bookings.view')
  async taskSummary(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.summary(bookingId, user ?? undefined);
  }

  @Get('tasks/options')
  @ApiOperation({ summary: 'Active departments and users to pick from when creating a task' })
  @RequirePermission('bookings.view')
  async taskOptions(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.options();
  }

  // NOTE: declared after the fixed `tasks/summary` and `tasks/options` routes so `:id` never swallows them.
  @Get('tasks/:id')
  @ApiOperation({ summary: 'One task (used by the Itinerary tab when opened from a task notification); marks it as seen' })
  @RequirePermission('bookings.view')
  async getTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.getOne(bookingId, id, user ?? undefined);
  }

  @Post('tasks/assign-section')
  @ApiOperation({
    summary:
      '"Assign Task" on an Itinerary-table header band — sends a task to the department that owns that section (notifies the whole department or the people picked)',
  })
  @RequirePermission('bookings.edit')
  async assignSectionTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: AssignSectionTaskDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Deliberately NOT blocked on confirmed bookings: handing work to operations is exactly what sales does once a booking is confirmed.
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    // Operation Team members may only hand a booking they were given on to Reservation / Transport / Ticketing / Permit.
    await this.taskService.assertOperationMayAssign(bookingId, dto, user ?? undefined);
    return this.taskService.assignSection(bookingId, dto, user ?? undefined);
  }

  @Post('tasks')
  @ApiOperation({ summary: 'Create a task routed to one or more departments and assigned to one or more users' })
  // Any user who can open the booking may create a task (same convention as reply / resolve / reopen below);
  // BookingTaskService still decides who can see and work on it.
  @RequirePermission('bookings.view')
  async createTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateTaskDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.create(bookingId, dto, user ?? undefined);
  }

  @Patch('tasks/:id')
  @ApiOperation({ summary: 'Update a task (departments, description, priority, status, assignees)' })
  @RequirePermission('bookings.edit')
  async updateTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.update(bookingId, id, dto, user ?? undefined);
  }

  @Patch('tasks/:id/complete')
  @ApiOperation({ summary: 'One-click mark a task as done' })
  @RequirePermission('bookings.edit')
  async completeTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.complete(bookingId, id, user ?? undefined);
  }

  @Delete('tasks/:id')
  @ApiOperation({ summary: 'Delete a task (and its chat thread)' })
  @RequirePermission('bookings.edit')
  async removeTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.remove(bookingId, id, user ?? undefined);
  }

  // Task chat. These need only bookings.view — the people a task is assigned
  // to often can't edit bookings — and BookingTaskService itself restricts
  // every task endpoint (list, summary, chat, update, resolve, delete…) to the
  // task's creator and the users it is assigned to. Nobody else can see it.

  @Get('tasks/:id/replies')
  @ApiOperation({ summary: 'Chat thread for a task, oldest first' })
  @RequirePermission('bookings.view')
  async listTaskReplies(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.listReplies(bookingId, id, user ?? undefined);
  }

  @Post('tasks/:id/replies')
  @ApiOperation({ summary: 'Reply on a task (notifies everyone else on it)' })
  @RequirePermission('bookings.view')
  async addTaskReply(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskReplyDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.addReply(bookingId, id, dto.message, user ?? undefined);
  }

  @Patch('tasks/:id/resolve')
  @ApiOperation({ summary: 'Mark a task resolved (assigner, assignees or admin)' })
  @RequirePermission('bookings.view')
  async resolveTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.resolve(bookingId, id, user ?? undefined);
  }

  @Patch('tasks/:id/vendor-response')
  @ApiOperation({
    summary: 'Record the vendor\'s answer on a request: Confirmed / Waitlisted / Not able to confirm (department the request was sent to)',
  })
  // Same convention as reply / resolve / reopen: bookings.view to reach it, and the service checks that the
  // caller belongs to the department the request was routed to (so Reservation needs no bookings.edit).
  @RequirePermission('bookings.view')
  async setTaskVendorResponse(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetVendorResponseDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.setVendorResponse(bookingId, id, dto.status, dto.note, user ?? undefined);
  }

  @Patch('tasks/:id/reopen')
  @ApiOperation({ summary: 'Reopen a resolved task so the conversation can continue' })
  @RequirePermission('bookings.view')
  async reopenTask(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.taskService.reopen(bookingId, id, user ?? undefined);
  }
}
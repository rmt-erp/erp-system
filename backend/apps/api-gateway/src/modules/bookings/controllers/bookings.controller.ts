import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
  Param,
  Query,
  Res,
  Req,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import type { Response, Request as ExpressRequest } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { BookingsService, LOCKED_BOOKING_STATUSES } from '../services/bookings.service';
import { BookingSupplierStatusService } from '../services/booking-supplier-status.service';
import { BookingTaskService, prettyStatus } from '../services/booking-task.service';
import { BookingHotelFinalTaskService } from '../services/booking-hotel-final-task.service';
import { CreateBookingFromItineraryDto } from '../dto/create-booking.dto';
import { UpdateBookingDto } from '../dto/update-booking.dto';
import { UpdateBookingCountsDto } from '../dto/update-booking-counts.dto';
import { UpdateBookingNumberDto } from '../dto/update-booking-number.dto';
import { UpdateBookingPdfDto } from '../dto/update-booking-pdf.dto';
import { SendBookingEmailDto } from '../dto/send-booking-email.dto';
import { AiRephraseDto } from '../../itinerary/dto/ai-rephrase.dto';
import { AiDayFillDto } from '../../itinerary/dto/ai-day-fill.dto';
import { RouteMapPromptDto } from '../../itinerary/dto/route-map-prompt.dto';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { RequirePermission } from '@app/auth';
import { CurrentUser } from '@app/auth';
import { RequestUser } from '../../itinerary/services/itinerary.service';

// ── Upload storage for booking PDF images ────────────────────────────────────
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
const BOOKING_IMAGE_DIR = join(UPLOAD_ROOT, 'booking-pdf-images');
if (!fs.existsSync(BOOKING_IMAGE_DIR)) fs.mkdirSync(BOOKING_IMAGE_DIR, { recursive: true });

const storage = diskStorage({
  destination: (_req, _file, cb) => cb(null, BOOKING_IMAGE_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${extname(file.originalname).toLowerCase()}`);
  },
});

const imageFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  if (!file.mimetype.startsWith('image/')) {
    return cb(new BadRequestException('Only image files are allowed'), false);
  }
  cb(null, true);
};

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly supplierStatusService: BookingSupplierStatusService,
    private readonly taskService: BookingTaskService,
    private readonly hotelFinalTasks: BookingHotelFinalTaskService,
  ) {}

  private baseUrl(req: ExpressRequest): string {
    return process.env.API_BASE_URL ?? `${req.protocol}://${req.get('host')}`;
  }

  // ── List / detail ───────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Get all bookings with filters' })
  @RequirePermission('bookings.view')
  findAll(@Query() filterDto: BookingFilterDto, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.findAll(filterDto, user ?? undefined);
  }

  @Get('block-itineraries')
  @ApiOperation({ summary: 'Block bookings grouped by the itinerary they use (with counts)' })
  @RequirePermission('bookings.view')
  listBlockItineraries(@CurrentUser() user: RequestUser | null) {
    return this.bookingsService.listBlockItineraries(user ?? undefined);
  }

  @Get('next-number')
  @ApiOperation({
    summary:
      'Preview the booking number that would be assigned right now (not reserved). ' +
      'Pass ?travelDate=YYYY-MM-DD (the selected departure date) so the preview reflects ' +
      'that year\'s prefix, e.g. a 2027 travel date previews 027QT####.',
  })
  @RequirePermission('bookings.create')
  previewNextBookingNumber(@Query('travelDate') travelDate?: string) {
    return this.bookingsService.previewNextBookingNumber(travelDate);
  }

  @Get('trash')
  @ApiOperation({ summary: 'Trash: bookings that were deleted (soft-deleted) and can still be restored' })
  @RequirePermission('bookings.delete')
  listTrash(@Query() filterDto: BookingFilterDto, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.listTrash(filterDto, user ?? undefined);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking by ID' })
  @RequirePermission('bookings.view')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.findOneWithCreator(id, user ?? undefined);
  }

  // ── Step 1: costing preview before creating the booking ────────────────────

  @Get('itinerary/:itineraryId/costing')
  @ApiOperation({ summary: 'Preview itinerary details + computed costing before booking' })
  @RequirePermission('bookings.create')
  previewCosting(
    @Param('itineraryId', ParseUUIDPipe) itineraryId: string,
    @Query('groupSize') groupSize: string | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.previewCosting(
      itineraryId,
      groupSize ? Number(groupSize) : undefined,
      user ?? undefined,
    );
  }

  // ── Step 2: create booking from selected itinerary ──────────────────────────

  @Post('from-itinerary')
  @ApiOperation({ summary: 'Create a booking from a selected itinerary' })
  @RequirePermission('bookings.create')
  @HttpCode(HttpStatus.CREATED)
  createFromItinerary(
    @Body() dto: CreateBookingFromItineraryDto,
    @CurrentUser('id') userId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.createFromItinerary(dto, userId, user ?? undefined);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a booking (creator, super admin, admin or sales admin)' })
  // Route-level gate is bookings.view only: the booking's creator may not hold
  // bookings.edit in Settings → Roles. The real rule (creator / super admin /
  // admin / sales admin) is enforced in BookingsService#assertCanEdit.
  @RequirePermission('bookings.view')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    // Saving a status that locks the booking goes through the same gate as the Confirm button.
    if (dto.status && LOCKED_BOOKING_STATUSES.includes(dto.status)) {
      await this.bookingsService.findOne(id, user ?? undefined);
      await this.supplierStatusService.assertReadyToConfirm(id);
    }
    return this.bookingsService.update(id, dto, user ?? undefined);
  }

  @Get(':id/counts-access')
  @ApiOperation({ summary: 'May the signed-in user change the Travellers / Rooms counts of this booking?' })
  @RequirePermission('bookings.view')
  countsAccess(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.countsAccess(id, user ?? undefined);
  }

  @Patch(':id/counts')
  @ApiOperation({
    summary:
      'Change the number of travellers (and, on a block booking, the rooms held) from the booking page stat cards — ' +
      'the creator, an agent team member, someone assigned to the booking (or their department), or an admin',
  })
  // Route-level gate is bookings.view only: department users who were assigned the booking may not hold
  // bookings.edit. The real rule is enforced in BookingsService#canUpdateCounts.
  @RequirePermission('bookings.view')
  updateCounts(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingCountsDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.updateCounts(id, dto, user ?? undefined);
  }

  @Post(':id/confirm')
  @ApiOperation({ summary: 'One-click convert an accepted (draft/tentative) booking into a confirmed booking — creator, super admin, admin or sales admin only' })
  // Route-level gate is bookings.view only (same as PATCH bookings/:id): the booking's
  // creator may not hold bookings.edit. The real rule is enforced in
  // BookingsService#confirmBooking → assertCanEdit.
  @RequirePermission('bookings.view')
  async confirmBooking(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    // Existence / ownership first, then the vehicle-number rule, then the status change.
    const before = await this.bookingsService.findOne(id, user ?? undefined);
    await this.supplierStatusService.assertVehicleNumbersForConfirm(id);
    // Every line must be Confirmed / Issued — checked here too, not only by the screen's Confirm button.
    if (before.status === 'draft' || before.status === 'tentative') {
      await this.supplierStatusService.assertReadyToConfirm(id);
    }
    const confirmed = await this.bookingsService.confirmBooking(id, user ?? undefined);
    // Tell everyone on the booking's tasks (creator + assignees, except the person who confirmed it).
    void this.taskService.notifyBookingStatusChange(
      { bookingId: id, from: prettyStatus(before.status), to: prettyStatus(confirmed.status) ?? confirmed.status },
      user,
    );
    // The booking is now made — flag any hotel whose check-in is already within 15 days for Reservation.
    void this.hotelFinalTasks.syncBooking(confirmed.id).catch(() => undefined);
    return confirmed;
  }

  @Post(':id/unlock')
  @ApiOperation({ summary: 'Unlock a confirmed booking (back to tentative) — Super Admin only' })
  // Route-level gate is bookings.view only; the real rule (Super Admin) is enforced in BookingsService#unlockBooking.
  @RequirePermission('bookings.view')
  async unlockBooking(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    const unlocked = await this.bookingsService.unlockBooking(id, user ?? undefined);
    // Tell everyone on the booking's tasks (except the Super Admin who unlocked it).
    void this.taskService.notifyBookingStatusChange(
      { bookingId: id, from: 'Confirmed', to: prettyStatus(unlocked.status) ?? unlocked.status },
      user,
    );
    return unlocked;
  }

  @Patch(':id/booking-number')
  @ApiOperation({ summary: 'Change a booking number (QT) — Super Admin only; the number must be unique' })
  // Route-level gate is bookings.view only; the real rule (Super Admin) is enforced in
  // BookingsService#updateBookingNumber, which also rejects a number already used by any other
  // booking (409), trashed ones included.
  @RequirePermission('bookings.view')
  updateBookingNumber(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingNumberDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.updateBookingNumber(id, dto.bookingNumber, user ?? undefined);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a booking — moves it to the Trash (soft delete); it can be restored from there' })
  @RequirePermission('bookings.delete')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.remove(id, user ?? undefined);
  }

  @Post(':id/restore')
  @ApiOperation({ summary: 'Restore a booking from the Trash' })
  @RequirePermission('bookings.delete')
  @HttpCode(HttpStatus.OK)
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.restore(id, user ?? undefined);
  }

  @Delete(':id/permanent')
  @ApiOperation({ summary: 'Permanently delete a booking that is in the Trash (cannot be undone)' })
  @RequirePermission('bookings.delete')
  @HttpCode(HttpStatus.OK)
  permanentlyDelete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.permanentlyDelete(id, user ?? undefined);
  }

  // ── Step 3: editable PDF content ────────────────────────────────────────────

  @Get(':id/pdf-preview')
  @ApiOperation({ summary: 'Get the current itinerary PDF as HTML (for the in-app editor preview)' })
  @RequirePermission('bookings.view')
  async getPdfPreview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    const html = await this.bookingsService.getPdfPreviewHtml(id, user ?? undefined);
    return { html };
  }

  @Patch(':id/pdf-content')
  @ApiOperation({ summary: 'Edit the itinerary PDF text (intro/outro, per-day overrides, costing visibility)' })
  @RequirePermission('bookings.edit')
  updatePdfContent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingPdfDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.updatePdfContent(id, dto, user ?? undefined);
  }

  @Get(':id/pdf-document')
  @ApiOperation({ summary: 'Get everything the "Edit PDF" WYSIWYG page needs: booking, images, and body HTML (generated from the itinerary if not yet authored)' })
  @RequirePermission('bookings.view')
  getWysiwygDocument(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.getWysiwygDocument(id, user ?? undefined);
  }

  @Post(':id/pdf-document/regenerate')
  @ApiOperation({ summary: 'Regenerate the default body HTML from the booking itinerary at the chosen detail level (discards manual edits; nothing is saved)' })
  // Pure read: builds the body HTML from the booking and returns it, nothing is saved — so anyone who can view the booking can look at every PDF version.
  @RequirePermission('bookings.view')
  regenerateDefaultBody(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('detailLevel') detailLevel: 'full' | 'short' | 'office' | undefined,
    @CurrentUser() user: RequestUser | null,
  ) {
    const level = detailLevel === 'short' || detailLevel === 'office' ? detailLevel : 'full';
    return this.bookingsService.regenerateDefaultBody(id, level, user ?? undefined);
  }

  /** "Generate with AI" — rephrases the posted body HTML. Returns it; nothing is persisted. */
  @Post(':id/pdf-document/ai-rephrase')
  @ApiOperation({ summary: 'Rephrase the editor body HTML with AI (returns the HTML, does not save)' })
  @RequirePermission('bookings.edit')
  aiRephrase(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiRephraseDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.aiRephraseBody(
      id,
      dto.bodyHtml,
      dto.detailLevel ?? 'full',
      dto.tone,
      dto.mode,
      user ?? undefined,
    );
  }

  /** "Fill page gaps" — extra text for Day by Day days that leave empty space on their page. Returns it; nothing is persisted. */
  @Post(':id/pdf-document/ai-day-fill')
  @ApiOperation({ summary: 'Write extra Day by Day text for days with empty space under them (returns it, does not save)' })
  @RequirePermission('bookings.edit')
  aiDayFill(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiDayFillDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.aiFillDayGaps(id, dto, user ?? undefined);
  }

  /** The prompt behind the Trip Summary route map (from the booking's current plan) — shown in the "Generate with new prompt" dialog. Read-only. */
  @Get(':id/pdf-document/route-map-prompt')
  @ApiOperation({ summary: 'The prompt behind the Trip Summary route map (read-only)' })
  @RequirePermission('bookings.edit')
  routeMapPrompt(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.getRouteMapPrompt(id, user ?? undefined);
  }

  /** Draws a new Trip Summary route map from an edited prompt. Returns `{ src }`; nothing is persisted. */
  @Post(':id/pdf-document/route-map')
  @ApiOperation({ summary: 'Draw a new Trip Summary route map from an edited prompt (returns it, does not save)' })
  @RequirePermission('bookings.edit')
  generateRouteMap(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RouteMapPromptDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.generateRouteMap(id, dto.prompt, user ?? undefined);
  }

  /**
   * Streaming twin of the endpoint above over Server-Sent Events — identical event contract to the itinerary
   * PDF page (`chunk` { delta }, `done` { bodyHtml }, `error` { message }).
   */
  @Post(':id/pdf-document/ai-rephrase/stream')
  @ApiOperation({ summary: 'Rephrase the editor body HTML with AI, streamed over SSE' })
  @RequirePermission('bookings.edit')
  async aiRephraseStream(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AiRephraseDto,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    (res as any).flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const { bodyHtml } = await this.bookingsService.aiRephraseBodyStream(
        id,
        dto.bodyHtml,
        dto.detailLevel ?? 'full',
        dto.tone,
        (delta) => send('chunk', { delta }),
        dto.mode,
        user ?? undefined,
      );
      send('done', { bodyHtml });
    } catch (err: any) {
      send('error', { message: err?.message || 'AI generation failed' });
    } finally {
      res.end();
    }
  }

  @Get(':id/pdf')
  @ApiOperation({ summary: 'Download the rendered itinerary PDF' })
  @RequirePermission('bookings.view')
  async downloadPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(id, user ?? undefined);
    const buffer = await this.bookingsService.getPdfBuffer(id, user ?? undefined);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${booking.bookingNumber}-itinerary.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  /**
   * Renders the PDF from the PDF page's live (possibly unsaved) editor state instead of what was last saved,
   * so "Download PDF" always matches the preview. Writes nothing; Save is still a separate click.
   */
  @Post(':id/pdf/live')
  @ApiOperation({ summary: 'Render the PDF from live editor content (cover + body) without saving' })
  @RequirePermission('bookings.view')
  async downloadLivePdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingPdfDto,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(id, user ?? undefined);
    const buffer = await this.bookingsService.getPdfBuffer(id, user ?? undefined, {
      coverTitle: dto.coverTitle,
      coverSubtitle: dto.coverSubtitle,
      proposalFor: dto.proposalFor,
      proposalValidity: dto.proposalValidity,
      pdfBodyHtml: dto.pdfBodyHtml,
    });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${booking.bookingNumber}-itinerary.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  // ── Images for the PDF (cover image or per-day images) ──────────────────────

  @Get(':id/images')
  @ApiOperation({ summary: 'List images attached to this booking PDF' })
  @RequirePermission('bookings.view')
  listImages(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser | null) {
    return this.bookingsService.listImages(id, user ?? undefined);
  }

  @Post(':id/images')
  @ApiOperation({ summary: 'Upload an image for the itinerary PDF (cover image if dayNumber omitted)' })
  @RequirePermission('bookings.edit')
  @UseInterceptors(FileInterceptor('file', { storage, fileFilter: imageFilter, limits: { fileSize: 15 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        dayNumber: { type: 'number', nullable: true },
        caption: { type: 'string', nullable: true },
        slotIndex: { type: 'number', nullable: true },
      },
    },
  })
  async uploadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('dayNumber') dayNumber: string | undefined,
    @Body('caption') caption: string | undefined,
    // 1-based slot number — only meaningful for dayNumber 0 (gallery), -1 (section photos), -2 (logos).
    @Body('slotIndex') slotIndex: string | undefined,
    @Req() req: ExpressRequest,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!file) throw new BadRequestException('No file received');
    const url = `${this.baseUrl(req)}/static/booking-pdf-images/${file.filename}`;
    return this.bookingsService.addImage(
      id,
      url,
      dayNumber !== undefined && dayNumber !== '' ? Number(dayNumber) : null,
      caption,
      user ?? undefined,
      slotIndex !== undefined && slotIndex !== '' ? Number(slotIndex) : undefined,
    );
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({ summary: 'Remove an image from the itinerary PDF' })
  @RequirePermission('bookings.edit')
  removeImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.removeImage(id, imageId, user ?? undefined);
  }

  // ── Step 4: send PDF to customer by email ───────────────────────────────────

  @Post(':id/send-email')
  @ApiOperation({ summary: 'Email the finished itinerary PDF to the customer' })
  @RequirePermission('bookings.edit')
  sendEmail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendBookingEmailDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    return this.bookingsService.sendEmail(id, dto, user ?? undefined);
  }
}
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingTicketingService, TICKET_MAX_BYTES, TICKET_MAX_FILES_PER_UPLOAD } from '../services/booking-ticketing.service';
import { BookingTicketingReminderService } from '../services/booking-ticketing-reminder.service';
import {
  SaveSalesFlightInfoDto,
  SaveTicketingLineDto,
  SendTicketingEmailDto,
  TicketingEmailComposeQueryDto,
  TicketingSummaryQueryDto,
} from '../dto/booking-ticketing.dto';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

const LINE_KEY_RE = /^\d+:\d+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Ticketing workflow of ONE booking: PNR, ACTUAL fare and ticketing time limit per airline line, and the
 * airline email for STOL / International sectors. Routes only need bookings.view — WHO may save or email is
 * decided in BookingTicketingService (Ticketing department, Admin, Super Admin).
 */
@ApiTags('Booking ticketing')
@ApiBearerAuth()
@Controller('bookings/:bookingId/ticketing')
export class BookingTicketingController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly ticketing: BookingTicketingService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Airline lines of this booking with PNR, fare, time limit and email status' })
  @RequirePermission('bookings.view')
  async list(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.list(booking, user);
  }

  // NOTE: the two "emails/…" routes are declared BEFORE ':lineKey' so "emails" is never read as a line key.
  @Get('emails/compose')
  @ApiOperation({ summary: 'Draft the airline email for one or more STOL / international lines of ONE airline' })
  @RequirePermission('bookings.view')
  async compose(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Query() q: TicketingEmailComposeQueryDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.compose(booking, q.lineKeys.split(','), user);
  }

  @Post('emails/send')
  @ApiOperation({ summary: 'Send the airline email (requires PNR, actual fare and time limit on every line)' })
  @RequirePermission('bookings.view')
  async send(@Param('bookingId', ParseUUIDPipe) bookingId: string, @Body() dto: SendTicketingEmailDto, @CurrentUser() user: RequestUser | null) {
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.send(booking, dto, user);
  }

  @Put(':lineKey')
  @ApiOperation({ summary: 'Save PNR / actual fare / ticketing time limit / ticketed flag of one airline line' })
  @RequirePermission('bookings.view')
  async save(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Body() dto: SaveTicketingLineDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.save(booking, lineKey, dto, user);
  }

  @Put(':lineKey/sales-info')
  @ApiOperation({ summary: 'Save the Arrival / Departure flight number and time of one airline line (Sales department only)' })
  @RequirePermission('bookings.view')
  async saveSalesInfo(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Body() dto: SaveSalesFlightInfoDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.saveSalesFlightInfo(booking, lineKey, dto, user);
  }

  // ── Issued ticket file ─────────────────────────────────────────────────────
  // Upload / remove: Ticketing department or Admin (checked in the service). Download: anyone who can open the booking.

  @Post(':lineKey/ticket')
  @ApiOperation({ summary: 'Upload one or more issued tickets to one airline line — PDF / JPG / PNG / WEBP, max 10 MB each' })
  @RequirePermission('bookings.view')
  @UseInterceptors(
    FilesInterceptor('files', TICKET_MAX_FILES_PER_UPLOAD, { storage: memoryStorage(), limits: { fileSize: TICKET_MAX_BYTES, files: TICKET_MAX_FILES_PER_UPLOAD } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } } } })
  async uploadTickets(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.uploadTickets(booking, lineKey, files, user);
  }

  @Get(':lineKey/ticket/:fileId')
  @ApiOperation({ summary: 'Download / view one issued ticket of an airline line' })
  @RequirePermission('bookings.view')
  async downloadTicket(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Res() res: Response,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    const file = await this.ticketing.getTicketFile(booking, lineKey, fileId);
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    res.download(file.absPath, file.fileName);
  }

  @Delete(':lineKey/ticket/:fileId')
  @ApiOperation({ summary: 'Remove one uploaded ticket of an airline line' })
  @RequirePermission('bookings.view')
  async removeTicket(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('lineKey') lineKey: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    if (!LINE_KEY_RE.test(lineKey)) throw new BadRequestException('lineKey must look like "2:0"');
    const booking = await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.ticketing.removeTicket(booking, lineKey, fileId, user);
  }
}

/** Cross-booking ticketing reads: the All Bookings column and the Ticketing dashboard panel. */
@ApiTags('Booking ticketing')
@ApiBearerAuth()
@Controller('booking-ticketing')
export class TicketingOverviewController {
  constructor(
    private readonly ticketing: BookingTicketingService,
    private readonly reminders: BookingTicketingReminderService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Ticketing progress per booking (for the All Bookings list)' })
  @RequirePermission('bookings.view')
  summary(@Query() q: TicketingSummaryQueryDto) {
    return this.ticketing.summaries(q.bookingIds.split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)));
  }

  @Get('lines')
  @ApiOperation({ summary: 'Per-line PNR / time limit / email state for many bookings (Ticketing dashboard)' })
  @RequirePermission('bookings.view')
  lines(@Query() q: TicketingSummaryQueryDto) {
    return this.ticketing.lineStates(q.bookingIds.split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)));
  }

  @Get('ttl-due')
  @ApiOperation({ summary: 'Tickets whose time limit is overdue or close, for the Ticketing dashboard' })
  @RequirePermission('bookings.view')
  due(@CurrentUser() user: RequestUser | null) {
    return this.reminders.listDue(user ?? undefined);
  }
}
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { BookingsService } from '../services/bookings.service';
import { BookingMemoService } from '../services/booking-memo.service';
import { CreateBookingMemoDto, UpdateBookingMemoDto } from '../dto/create-booking-memo.dto';
import type { RequestUser } from '../../itinerary/services/itinerary.service';

/**
 * The Memo tab of a booking: titled rich-text notes with the date they were saved (and editable afterwards). Same route-level gate as the rest of
 * the booking page (bookings.view); anyone who can open the booking can read and add memos — BookingsService
 * #findOne is called first so a booking the caller may not see answers exactly as it does everywhere else.
 */
@ApiTags('Booking memos')
@ApiBearerAuth()
@Controller('bookings/:bookingId/memos')
export class BookingMemosController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly memos: BookingMemoService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Memos of this booking, newest first' })
  @RequirePermission('bookings.view')
  async list(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: RequestUser | null) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.memos.list(bookingId);
  }

  @Post()
  @ApiOperation({ summary: 'Add a memo (title + text). The date is the day it is saved.' })
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateBookingMemoDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.memos.create(bookingId, dto, user);
  }

  @Patch(':memoId')
  @ApiOperation({ summary: 'Edit a memo (title and / or text) — its author or an admin. The memo keeps its date.' })
  @RequirePermission('bookings.view')
  async update(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('memoId', ParseUUIDPipe) memoId: string,
    @Body() dto: UpdateBookingMemoDto,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    return this.memos.update(bookingId, memoId, dto, user);
  }

  @Delete(':memoId')
  @ApiOperation({ summary: 'Remove a memo (its author or an admin)' })
  @RequirePermission('bookings.view')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Param('memoId', ParseUUIDPipe) memoId: string,
    @CurrentUser() user: RequestUser | null,
  ) {
    await this.bookingsService.findOne(bookingId, user ?? undefined);
    await this.memos.remove(bookingId, memoId, user);
  }
}

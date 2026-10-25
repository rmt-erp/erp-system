import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { LedgerService } from '../services/ledger.service';
import { AutoPostingService } from '../services/auto-posting.service';
import type { FinanceActor } from '../finance.types';

/** Finance view of a single booking — feeds the "Finance" tab on the booking page. */
@ApiTags('Finance - Bookings')
@ApiBearerAuth()
@Controller('finance/bookings')
export class BookingFinanceController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly autoPosting: AutoPostingService,
  ) {}

  @Get(':bookingId/summary')
  @RequirePermission('finance.journal.view')
  @ApiOperation({ summary: 'Ledger totals, journal entries and anything not yet posted for one booking' })
  async summary(@Param('bookingId', ParseUUIDPipe) bookingId: string) {
    const [summary, pending] = await Promise.all([
      this.ledger.bookingSummary(bookingId),
      this.autoPosting.pendingForBooking(bookingId),
    ]);
    return { ...summary, pending };
  }

  @Post(':bookingId/post-pending')
  @RequirePermission('finance.journal.post')
  @ApiOperation({ summary: 'Post this booking\'s pending payments and approved vendor invoices' })
  postPending(@Param('bookingId', ParseUUIDPipe) bookingId: string, @CurrentUser() user: FinanceActor | null) {
    return this.autoPosting.postPendingForBooking(bookingId, user);
  }
}

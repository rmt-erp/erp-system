import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '@app/auth';
import { AutoPostingService } from '../services/auto-posting.service';
import type { FinanceActor } from '../finance.types';

@ApiTags('Finance - Auto-posting')
@ApiBearerAuth()
@Controller('finance/auto-posting')
export class AutoPostingController {
  constructor(private readonly autoPosting: AutoPostingService) {}

  @Get('status')
  @RequirePermission('finance.journal.view')
  @ApiOperation({ summary: 'How many records are waiting to be posted to the ledger' })
  async status() {
    const [unpostedPayments, unpostedVendorInvoices, unpostedRevenue] = await Promise.all([
      this.autoPosting.countUnpostedPayments(),
      this.autoPosting.countUnpostedVendorInvoices(),
      this.autoPosting.countUnpostedRevenue(),
    ]);
    return {
      unpostedPayments,
      unpostedVendorInvoices,
      unpostedRevenue,
      total: unpostedPayments + unpostedVendorInvoices + unpostedRevenue,
    };
  }

  @Post('backfill')
  @RequirePermission('finance.journal.post')
  @ApiOperation({ summary: 'Post all pending booking payments, approved vendor invoices and due booking revenue (up to 200 of each per call)' })
  backfillAll(@CurrentUser() user: FinanceActor | null, @Body() _body?: unknown) {
    return this.autoPosting.backfillAll(user);
  }

  @Post('payments/backfill')
  @RequirePermission('finance.journal.post')
  @ApiOperation({ summary: 'Post booking payments that have no journal entry yet (up to 200 per call)' })
  backfill(@CurrentUser() user: FinanceActor | null, @Body() _body?: unknown) {
    return this.autoPosting.backfillBookingPayments(user);
  }
}

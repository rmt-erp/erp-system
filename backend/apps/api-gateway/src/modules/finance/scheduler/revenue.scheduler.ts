import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AutoPostingService } from '../services/auto-posting.service';

/**
 * Daily: book revenue for bookings whose trip has ended (see REVENUE_RECOGNITION),
 * and pick up any payment / vendor invoice that failed to post earlier.
 * Nothing here ever throws — a failure is logged and shows up under "Post pending".
 */
@Injectable()
export class FinanceScheduler {
  private readonly logger = new Logger(FinanceScheduler.name);

  constructor(private readonly autoPosting: AutoPostingService) {}

  @Cron('30 8 * * *', { name: 'finance-auto-posting', timeZone: 'Asia/Kathmandu' })
  async run() {
    try {
      const r = await this.autoPosting.backfillAll(null);
      if (r.attempted > 0) {
        this.logger.log(`Auto-posting: ${r.posted}/${r.attempted} posted, ${r.failed.length} failed, ${r.remaining} still pending`);
      }
    } catch (e: any) {
      this.logger.error(`Auto-posting run failed: ${e?.message ?? e}`);
    }
  }
}

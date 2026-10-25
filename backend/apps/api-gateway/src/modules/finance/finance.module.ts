import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AccountingPeriod,
  Currency,
  CurrencyExchangeRate,
  FiscalYear,
} from '@app/settings';

// Entities
import { Account } from './entities/account.entity';
import { JournalEntry } from './entities/journal-entry.entity';
import { JournalLine } from './entities/journal-line.entity';

// Services
import { FinanceContextService } from './services/finance-context.service';
import { AccountsService } from './services/accounts.service';
import { JournalService } from './services/journal.service';
import { LedgerService } from './services/ledger.service';
import { AutoPostingService } from './services/auto-posting.service';

// Controllers
import { AccountsController } from './controllers/accounts.controller';
import { JournalController } from './controllers/journal.controller';
import { ReportsController } from './controllers/reports.controller';
import { AutoPostingController } from './controllers/auto-posting.controller';
import { FinanceScheduler } from './scheduler/revenue.scheduler';
import { BookingFinanceController } from './controllers/booking-finance.controller';

/**
 * Finance — double-entry accounting.
 * Phase 1: chart of accounts, journal entries, ledger, trial balance.
 * Phase 2: auto-posting of business events — booking payments, approved vendor
 * invoices, booking revenue (daily job + on demand).
 * (SequenceService comes from the global CommonModule.)
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Account,
      JournalEntry,
      JournalLine,
      // Settings entities read for fiscal years, periods and exchange rates
      FiscalYear,
      AccountingPeriod,
      Currency,
      CurrencyExchangeRate,
    ]),
  ],
  controllers: [AccountsController, JournalController, ReportsController, AutoPostingController, BookingFinanceController],
  providers: [FinanceContextService, AccountsService, JournalService, LedgerService, AutoPostingService, FinanceScheduler],
  exports: [FinanceContextService, AccountsService, JournalService, LedgerService, AutoPostingService],
})
export class FinanceModule {}

import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import { LedgerService } from '../services/ledger.service';
import { LedgerQueryDto, TrialBalanceQueryDto } from '../dto/journal.dto';

@ApiTags('Finance - Reports')
@ApiBearerAuth()
@Controller('finance/reports')
export class ReportsController {
  constructor(private readonly ledger: LedgerService) {}

  @Get('trial-balance')
  @RequirePermission('finance.reports.view')
  @ApiOperation({ summary: 'Trial balance in base currency' })
  trialBalance(@Query() q: TrialBalanceQueryDto) {
    return this.ledger.trialBalance(q);
  }

  @Get('ledger/:accountId')
  @RequirePermission('finance.reports.view')
  @ApiOperation({ summary: 'Account ledger with running balance' })
  accountLedger(@Param('accountId', ParseUUIDPipe) accountId: string, @Query() q: LedgerQueryDto) {
    return this.ledger.accountLedger(accountId, q);
  }
}

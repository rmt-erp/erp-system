import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import { AccountsService } from '../services/accounts.service';
import { FinanceContextService } from '../services/finance-context.service';
import { AccountQueryDto, CreateAccountDto, UpdateAccountDto } from '../dto/account.dto';

@ApiTags('Finance - Chart of Accounts')
@ApiBearerAuth()
@Controller('finance')
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly ctx: FinanceContextService,
  ) {}

  /** Small lookup bundle the finance screens need (currencies, fiscal years, base currency). */
  @Get('meta')
  @RequirePermission('finance.view')
  @ApiOperation({ summary: 'Finance lookups: base currency, currencies, fiscal years' })
  async meta() {
    const [baseCurrency, currencies, fiscalYears] = await Promise.all([
      this.ctx.getBaseCurrency(),
      this.ctx.listCurrencies(),
      this.ctx.listFiscalYears(),
    ]);
    return { baseCurrency, currencies, fiscalYears };
  }

  @Get('accounts')
  @RequirePermission('finance.accounts.view', 'finance.journal.view', 'finance.journal.create')
  @ApiOperation({ summary: 'List chart of accounts (optionally with balances)' })
  list(@Query() q: AccountQueryDto) {
    return this.accounts.list(q);
  }

  // Declared before ':id' so "seed-defaults" is never parsed as an id.
  @Post('accounts/seed-defaults')
  @RequirePermission('finance.accounts.manage')
  @ApiOperation({ summary: 'Add any missing default accounts (idempotent)' })
  seedDefaults() {
    return this.accounts.seedDefaults();
  }

  @Get('accounts/:id')
  @RequirePermission('finance.accounts.view')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.findOne(id);
  }

  @Post('accounts')
  @RequirePermission('finance.accounts.manage')
  create(@Body() dto: CreateAccountDto) {
    return this.accounts.create(dto);
  }

  @Patch('accounts/:id')
  @RequirePermission('finance.accounts.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto) {
    return this.accounts.update(id, dto);
  }

  @Delete('accounts/:id')
  @RequirePermission('finance.accounts.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.remove(id);
  }
}

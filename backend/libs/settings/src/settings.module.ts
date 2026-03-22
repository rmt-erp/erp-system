import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CurrencyModule } from './currency/currency.module';
import { FiscalYearModule } from './fiscalYear/fiscal-year.module';
import { CompanyModule } from './company/company.module';
import { FinancialPolicyModule } from './financial-policy/financial-policy.module';
import { ExpenseHeadModule } from './expense-heads/expense-heads.module';
import { Currency } from './currency/entities/currency.entity';
import { CurrencySetting } from './currency/entities/currency-setting.entity';
import { CurrencyFiscalYear } from './currency/entities/currency-fiscal-year.entity';
import { ExchangeRate } from './currency/entities/exchange-rate.entity';
import { ExchangeRateChangeLog } from './currency/entities/exchange-rate-change-log.entity';
import { ExpenseHead } from './expense-heads/entities/expense-heads.entity';
import { AuditLogModule } from './audit-log/audit-log.module';
import { FinancialPolicy } from './financial-policy/entities/financial-policy.entity';
import { ExpenseCategory } from './financial-policy/entities/expense-category.entity';
import { CostCentre } from './financial-policy/entities/cost-centre.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Currency,
      CurrencySetting,
      CurrencyFiscalYear,
      ExchangeRate,
      ExchangeRateChangeLog,
      ExpenseHead,
      FinancialPolicy,
      ExpenseCategory,
      CostCentre,
    ]),
    FiscalYearModule,
    CompanyModule,
    CurrencyModule,
    FinancialPolicyModule,
    ExpenseHeadModule, // ✅ Registered once only
    AuditLogModule,
  ],
  exports: [
    FiscalYearModule,
    CompanyModule,
    CurrencyModule,
    FinancialPolicyModule,
    AuditLogModule,
    ExpenseHeadModule,
  ],
})
export class SettingsModule {}

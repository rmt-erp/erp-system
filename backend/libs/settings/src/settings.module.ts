import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CurrencyModule } from "./currency/currency.module";
import { FiscalYearModule } from "./fiscalYear/fiscal-year.module";
import { CompanyModule } from "./company/company.module";
import { FinancialPolicyModule } from "./financial-policy/financial-policy.module";
import { Currency } from "./currency/entities/currency.entity";
import { CurrencySetting } from "./currency/entities/currency-setting.entity";
import { CurrencyFiscalYear } from "./currency/entities/currency-fiscal-year.entity";
import { ExchangeRate } from "./currency/entities/exchange-rate.entity";
import { ExchangeRateChangeLog } from "./currency/entities/exchange-rate-change-log.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Currency,
      CurrencySetting,
      CurrencyFiscalYear,
      ExchangeRate,
      ExchangeRateChangeLog,
    ]),
    FiscalYearModule,
    CompanyModule,
    CurrencyModule,
    FinancialPolicyModule,
  ],
  exports: [FiscalYearModule, CompanyModule, CurrencyModule, FinancialPolicyModule],
})
export class SettingsModule { }

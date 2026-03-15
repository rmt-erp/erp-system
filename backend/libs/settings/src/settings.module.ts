import { Module } from "@nestjs/common";
import { CurrencyModule } from "./currency/currency.module";
import { FiscalYearModule } from "./fiscalYear/fiscal-year.module";
import { CompanyModule } from "./company/company.module";

@Module({
  imports: [FiscalYearModule, CompanyModule, CurrencyModule],
  exports: [FiscalYearModule, CompanyModule, CurrencyModule],
})
export class SettingsModule { }

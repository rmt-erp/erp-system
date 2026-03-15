import { Module } from "@nestjs/common";
import { CurrencyModule } from "./currency/currency.module";
import { FiscalYearModule } from "./fiscalYear/fiscal-year.module";
import { CompanyModule } from "./company/company.module";
import { FinancialPolicyModule } from "./financial-policy/financial-policy.module";

@Module({
  imports: [FiscalYearModule, CompanyModule, CurrencyModule, FinancialPolicyModule],
  exports: [FiscalYearModule, CompanyModule, CurrencyModule, FinancialPolicyModule],
})
export class SettingsModule { }

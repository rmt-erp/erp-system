import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

// Entities
import { FiscalYear } from "./entities/fiscal-year.entity";
import { AccountingPeriod } from "./entities/accounting-period.entity";
import { FiscalSetting } from "./entities/fiscal-setting.entity";
import { Holiday } from "./entities/holiday.entity";
import { YearEndRollover } from "./entities/year-end-rollover.entity";
import { FinancialPolicy } from "../financial-policy/entities/financial-policy.entity";
import { CurrencyFiscalYear } from "../currency/entities/currency-fiscal-year.entity";
import { CurrencyExchangeRate } from "../currency/entities/exchange-rate.entity";

// Services
import { FiscalYearService } from "./services/fiscal-year.service";
import { AccountingPeriodService } from "./services/accounting-period.service";
import { FiscalSettingService } from "./services/fiscal-setting.service";
import { HolidayService } from "./services/holiday.service";
import { YearEndRolloverService } from "./services/year-end-rollover.service";

// Controllers
import { FiscalYearController } from "./controllers/fiscal-year.controller";
import { AccountingPeriodController } from "./controllers/accounting-period.controller";
import { FiscalSettingController } from "./controllers/fiscal-setting.controller";
import { HolidayController } from "./controllers/holiday.controller";
import { YearEndRolloverController } from "./controllers/year-end-rollover.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FiscalYear,
      AccountingPeriod,
      FiscalSetting,
      Holiday,
      YearEndRollover,
      FinancialPolicy,
      CurrencyFiscalYear,
      CurrencyExchangeRate,
    ]),
  ],
  providers: [
    FiscalYearService,
    AccountingPeriodService,
    FiscalSettingService,
    HolidayService,
    YearEndRolloverService,
  ],
  controllers: [
    FiscalYearController,
    AccountingPeriodController,
    FiscalSettingController,
    HolidayController,
    YearEndRolloverController,
  ],
  exports: [
    FiscalYearService,
    FiscalSettingService,
    AccountingPeriodService,
    HolidayService,
    YearEndRolloverService,
  ],
})
export class FiscalYearModule {}

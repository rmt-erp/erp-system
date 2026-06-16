import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Currency } from './entities/currency.entity';
import { CurrencyFiscalYear } from './entities/currency-fiscal-year.entity';
import { ExchangeRate } from './entities/exchange-rate.entity';
import { ExchangeRateChangeLog } from './entities/exchange-rate-change-log.entity';
import { CurrencySetting } from './entities/currency-setting.entity';
import { CurrencyService } from './services/currency.service';
import { CurrencySettingService } from './services/currency-setting.service';
import { CurrencyFiscalYearService } from './services/currency-fiscal-year.service';
import { ExchangeRateService } from './services/exchange-rate.service';
import { ExchangeRateChangeLogService } from './services/exchange-rate-change-log.service';
import { CurrencyController } from './controllers/currency.controller';
import { ExchangeRateController } from './controllers/exchange-rate.controller';
import { ExchangeRateChangeLogController } from './controllers/exchange-rate-change-log.controller';
import { ExchangeRateHistoryController } from './controllers/exchange-rate-history.controller';
import { FiscalYear } from '../fiscalYear/entities/fiscal-year.entity';
import { FiscalYearModule } from '../fiscalYear/fiscal-year.module';
import { User } from '@app/auth';

@Module({
  imports: [
    FiscalYearModule,
    TypeOrmModule.forFeature([
      Currency,
      CurrencyFiscalYear,
      ExchangeRate,
      ExchangeRateChangeLog,
      CurrencySetting,
      FiscalYear,
      User,
    ]),
  ],
  controllers: [
    CurrencyController,
    ExchangeRateController,
    ExchangeRateChangeLogController,
    ExchangeRateHistoryController,
  ],
  providers: [
    CurrencyService,
    CurrencySettingService,
    CurrencyFiscalYearService,
    ExchangeRateService,
    ExchangeRateChangeLogService,
  ],
  exports: [
    CurrencyService,
    CurrencySettingService,
    CurrencyFiscalYearService,
    ExchangeRateService,
    ExchangeRateChangeLogService,
  ],
})
export class CurrencyModule { }
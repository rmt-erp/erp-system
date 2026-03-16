import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  ExchangeRateChangeLogFilterDto,
  ExchangeRateChangeLogResponseDto,
} from "../dto/exchange-rate-change-log.dto";
import { ExchangeRateChangeLogService } from "../services/exchange-rate-change-log.service";

@ApiTags("Settings")
@Controller(["settings/exchange-rate-change-logs", "exchange-rate-change-logs"])
export class ExchangeRateChangeLogController {
  constructor(
    private readonly exchangeRateChangeLogService: ExchangeRateChangeLogService,
  ) { }

  @Get()
  findAll(
    @Query() filters: ExchangeRateChangeLogFilterDto,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.exchangeRateChangeLogService.findAll(filters);
  }

  @Get("exchange-rate/:exchangeRateId")
  findByExchangeRate(
    @Param("exchangeRateId") exchangeRateId: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.exchangeRateChangeLogService.findByExchangeRate(exchangeRateId);
  }

  @Get("history/:currencyId/:fiscalYearId")
  findByCurrencyAndFiscalYear(
    @Param("currencyId") currencyId: string,
    @Param("fiscalYearId") fiscalYearId: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.exchangeRateChangeLogService.findByCurrencyAndFiscalYear(
      currencyId,
      fiscalYearId,
    );
  }
}
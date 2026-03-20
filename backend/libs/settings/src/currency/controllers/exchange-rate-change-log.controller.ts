import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  ExchangeRateChangeLogFilterDto,
  ExchangeRateChangeLogResponseDto,
} from "../dto/exchange-rate-change-log.dto";
import { ExchangeRateChangeLogService } from "../services/exchange-rate-change-log.service";
import { PERMISSIONS } from "libs/shared/permissions";
import { RequirePermission } from "@app/auth";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller(["settings/exchange-rate-change-logs", "exchange-rate-change-logs"])
export class ExchangeRateChangeLogController {
  constructor(
    private readonly exchangeRateChangeLogService: ExchangeRateChangeLogService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Get all exchange rate change logs" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  findAll(
    @Query() filters: ExchangeRateChangeLogFilterDto,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.exchangeRateChangeLogService.findAll(filters);
  }

  @Get("exchange-rate/:exchangeRateId")
  @ApiOperation({
    summary: "Get exchange rate change logs by exchange rate ID",
  })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  findByExchangeRate(
    @Param("exchangeRateId") exchangeRateId: string,
  ): Promise<ExchangeRateChangeLogResponseDto[]> {
    return this.exchangeRateChangeLogService.findByExchangeRate(exchangeRateId);
  }

  @Get("history/:currencyId/:fiscalYearId")
  @ApiOperation({
    summary: "Get exchange rate change logs by currency and fiscal year",
  })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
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

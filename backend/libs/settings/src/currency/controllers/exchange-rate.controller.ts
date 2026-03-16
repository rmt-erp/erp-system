import { CurrentUser } from "@app/auth";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Put,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  CreateExchangeRateDto,
  OverrideExchangeRateDto,
  UpdateExchangeRateDto,
} from "../dto/exchange-rate.dto";
import { ExchangeRateChangeLogService } from "../services/exchange-rate-change-log.service";
import { ExchangeRateService } from "../services/exchange-rate.service";

@ApiTags("Settings")
@Controller(["settings/exchange-rate", "settings/exchange-rates", "exchange-rate"])
export class ExchangeRateController {
  constructor(
    private readonly exchangeRateService: ExchangeRateService,
    private readonly exchangeRateChangeLogService: ExchangeRateChangeLogService,
  ) { }

  @Post()
  create(
    @Body() createExchangeRateDto: CreateExchangeRateDto,
    @CurrentUser("id") userId: string,
  ) {
    return this.exchangeRateService.create(createExchangeRateDto, userId);
  }

  @Get()
  findAllByFiscalYear(
    @Query("fiscalYearId") fiscalYearId?: string,
    @Query("fy") fiscalYearIdAlias?: string,
    @Query("currencyId") currencyId?: string,
  ) {
    const targetFiscalYearId = fiscalYearId ?? fiscalYearIdAlias;

    if (!targetFiscalYearId) {
      throw new BadRequestException("fiscalYearId query parameter is required.");
    }

    return this.exchangeRateService.findAllByFiscalYear(targetFiscalYearId, currencyId);
  }

  @Get('fiscal-year/:fiscalYearId')
  findAllByFiscalYearLegacy(@Param('fiscalYearId') fiscalYearId: string) {
    return this.exchangeRateService.findAllByFiscalYear(fiscalYearId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.exchangeRateService.findOne(id);
  }

  @Get(':id/logs')
  getChangeLogs(@Param('id') id: string) {
    return this.exchangeRateChangeLogService.findByExchangeRate(id);
  }

  @Get("current/:currencyId")
  getCurrentRate(
    @Param("currencyId") currencyId: string,
    @Query("fiscalYearId") fiscalYearId?: string,
    @Query("fy") fiscalYearIdAlias?: string,
  ) {
    return this.exchangeRateService.getCurrentExchangeRate(
      currencyId,
      fiscalYearId ?? fiscalYearIdAlias,
    );
  }

  @Patch(':id')
  updateMidYear(
    @Param('id') id: string,
    @Body() updateExchangeRateDto: UpdateExchangeRateDto,
    @CurrentUser("id") userId: string,
  ) {
    // Temporary testing mode: allow all authenticated users to override mid-year.
    return this.exchangeRateService.updateMidYear(id, updateExchangeRateDto, userId, true);
  }

  @Put("override")
  async override(
    @Body() dto: OverrideExchangeRateDto,
    @CurrentUser("id") userId: string,
  ) {
    const existing = await this.exchangeRateService.findByFiscalYearAndCurrency(
      dto.fiscalYearId,
      dto.currencyId,
    );

    if (!existing) {
      throw new BadRequestException(
        "No existing exchange rate found for this fiscal year and currency.",
      );
    }

    return this.exchangeRateService.updateMidYear(
      existing.id,
      { rateToNpr: dto.rateToNpr, reason: dto.reason },
      userId,
      true,
    );
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.exchangeRateService.remove(id);
  }
}

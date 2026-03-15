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
@Controller(["settings/exchange-rates", "exchange-rate"])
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

  @Get('fiscal-year/:fiscalYearId')
  findAllByFiscalYear(@Param('fiscalYearId') fiscalYearId: string) {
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

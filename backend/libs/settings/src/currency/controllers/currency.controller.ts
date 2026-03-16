import { CurrentUser } from "@app/auth";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  CreateCurrencyDto,
  SetCurrencyRateDto,
  UpdateCurrencyDto,
} from "../dto/currency.dto";
import { UpdateCurrencySettingDto } from "../dto/currency-setting.dto";
import { CurrencyService } from "../services/currency.service";
import { CurrencySettingService } from "../services/currency-setting.service";
import { CurrencyFiscalYearService } from "../services/currency-fiscal-year.service";
import { ExchangeRateService } from "../services/exchange-rate.service";
import { FiscalYearService } from "../../fiscalYear/services/fiscal-year.service";

@ApiTags("Settings")
@Controller(["settings/currency", "settings/currencies", "currencies", "currency"])
export class CurrencyController {
  constructor(
    private readonly currencyService: CurrencyService,
    private readonly currencySettingService: CurrencySettingService,
    private readonly currencyFiscalYearService: CurrencyFiscalYearService,
    private readonly exchangeRateService: ExchangeRateService,
    private readonly fiscalYearService: FiscalYearService,
  ) { }

  @Post()
  async create(
    @Body() createCurrencyDto: CreateCurrencyDto,
    @CurrentUser("id") userId: string,
  ) {
    const currency = await this.currencyService.create(createCurrencyDto);

    const initialRateToNpr =
      typeof createCurrencyDto.initialRateToNpr === "number"
        ? createCurrencyDto.initialRateToNpr
        : currency.isBase
          ? 1
          : undefined;

    if (typeof initialRateToNpr === "number") {
      const activeFy = await this.fiscalYearService.getActive();
      const fiscalYearId = createCurrencyDto.fiscalYearId || activeFy.id;

      await this.exchangeRateService.create(
        {
          fiscalYearId,
          currencyId: currency.id,
          rateToNpr: initialRateToNpr,
        },
        userId,
      );
    }

    return currency;
  }

  @Get()
  findAll(
    @Query("fy") fiscalYearId?: string,
    @Query("fiscalYearId") fiscalYearIdAlt?: string,
  ) {
    return this.currencyService.findAllByFiscalYear(fiscalYearId ?? fiscalYearIdAlt);
  }

  @Get("additional-settings")
  getSettings() {
    return this.currencySettingService.getSettings();
  }

  @Patch("additional-settings")
  updateSettings(@Body() dto: UpdateCurrencySettingDto) {
    return this.currencySettingService.updateSettings(dto);
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.currencyService.findOne(id);
  }

  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body() updateCurrencyDto: UpdateCurrencyDto,
  ) {
    return this.currencyService.update(id, updateCurrencyDto);
  }

  @Patch(":id/activate")
  activate(
    @Param("id") id: string,
    @Query("fiscalYearId") fiscalYearId?: string,
    @Query("fy") fiscalYearIdAlias?: string,
  ) {
    const targetFiscalYearId = fiscalYearId ?? fiscalYearIdAlias;

    if (targetFiscalYearId) {
      return this.currencyFiscalYearService.activateForFiscalYear(
        id,
        targetFiscalYearId,
      );
    }

    return this.currencyService.setActiveStatus(id, true);
  }

  @Patch(":id/deactivate")
  deactivate(
    @Param("id") id: string,
    @Query("fiscalYearId") fiscalYearId?: string,
    @Query("fy") fiscalYearIdAlias?: string,
  ) {
    const targetFiscalYearId = fiscalYearId ?? fiscalYearIdAlias;

    if (targetFiscalYearId) {
      return this.currencyFiscalYearService.deactivateForFiscalYear(
        id,
        targetFiscalYearId,
      );
    }

    return this.currencyService.setActiveStatus(id, false);
  }

  @Post(":id/rate")
  async setRate(
    @Param("id") id: string,
    @Body() dto: SetCurrencyRateDto,
    @CurrentUser("id") userId: string,
  ) {
    const fiscalYearId =
      dto.fiscalYearId || (await this.fiscalYearService.getActive()).id;
    const existing = await this.exchangeRateService.findByFiscalYearAndCurrency(
      fiscalYearId,
      id,
    );

    if (!existing) {
      return this.exchangeRateService.create(
        {
          fiscalYearId,
          currencyId: id,
          rateToNpr: dto.rateToNpr,
        },
        userId,
      );
    }

    return this.exchangeRateService.updateMidYear(
      existing.id,
      { rateToNpr: dto.rateToNpr, reason: dto.reason?.trim() || "" },
      userId,
      true,
    );
  }

  @Get(":id/rate-log")
  getRateLog(@Param("id") id: string, @Query("fy") fiscalYearId?: string) {
    return this.currencyService.getRateLog(id, fiscalYearId);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.currencyService.remove(id);
  }
}

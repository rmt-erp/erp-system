import { CurrentUser, RequirePermission } from "@app/auth";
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
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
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
import { PERMISSIONS } from "@app/common";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller(["settings/currency", "settings/currencies", "currencies", "currency"])
export class CurrencyController {
  constructor(
    private readonly currencyService: CurrencyService,
    private readonly currencySettingService: CurrencySettingService,
    private readonly currencyFiscalYearService: CurrencyFiscalYearService,
    private readonly exchangeRateService: ExchangeRateService,
    private readonly fiscalYearService: FiscalYearService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a new currency" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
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
      // FIX: only call getActive() as a fallback when fiscalYearId was NOT provided.
      // Previously getActive() was always called and threw "No active fiscal year found"
      // when no FY had isActive=true — even if the frontend explicitly passed a fiscalYearId.
      let fiscalYearId = createCurrencyDto.fiscalYearId;
      if (!fiscalYearId) {
        // No FY in the request — try to fall back to the active one.
        // If none is active this throws and the client gets a meaningful error.
        const activeFy = await this.fiscalYearService.getActive();
        fiscalYearId = activeFy.id;
      }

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
  @ApiOperation({ summary: "Get all currencies" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  findAll(
    @Query("fy") fiscalYearId?: string,
    @Query("fiscalYearId") fiscalYearIdAlt?: string,
  ) {
    return this.currencyService.findAllByFiscalYear(fiscalYearId ?? fiscalYearIdAlt);
  }

  @Get("additional-settings")
  @ApiOperation({ summary: "Get currency settings" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  getSettings() {
    return this.currencySettingService.getSettings();
  }

  @Patch("additional-settings")
  @ApiOperation({ summary: "Update currency settings" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
  updateSettings(@Body() dto: UpdateCurrencySettingDto) {
    return this.currencySettingService.updateSettings(dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a currency by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  findOne(@Param("id") id: string) {
    return this.currencyService.findOne(id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a currency by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
  update(
    @Param("id") id: string,
    @Body() updateCurrencyDto: UpdateCurrencyDto,
  ) {
    return this.currencyService.update(id, updateCurrencyDto);
  }

  @Patch(":id/activate")
  @ApiOperation({ summary: "Activate a currency" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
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
  @ApiOperation({ summary: "Deactivate a currency" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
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
  @ApiOperation({ summary: "Set a currency rate" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
  async setRate(
    @Param("id") id: string,
    @Body() dto: SetCurrencyRateDto,
    @CurrentUser("id") userId: string,
  ) {
    // FIX: same pattern — only fall back to getActive() when fiscalYearId not provided.
    let fiscalYearId = dto.fiscalYearId;
    if (!fiscalYearId) {
      const activeFy = await this.fiscalYearService.getActive();
      fiscalYearId = activeFy.id;
    }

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
  @ApiOperation({ summary: "Get a currency rate log" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
  getRateLog(@Param("id") id: string, @Query("fy") fiscalYearId?: string) {
    return this.currencyService.getRateLog(id, fiscalYearId);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a currency" })
  @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.MANAGE)
  remove(@Param("id") id: string) {
    return this.currencyService.remove(id);
  }
}
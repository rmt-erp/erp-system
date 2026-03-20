import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ExchangeRateChangeLogResponseDto } from "../dto/exchange-rate-change-log.dto";
import { ExchangeRateChangeLogService } from "../services/exchange-rate-change-log.service";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller(["settings/exchange-rate/history", "exchange-rate/history"])
export class ExchangeRateHistoryController {
    constructor(
        private readonly exchangeRateChangeLogService: ExchangeRateChangeLogService,
    ) { }

    @Get(":currencyId")
    @ApiOperation({ summary: "Get exchange rate history by currency" })
    @RequirePermission(PERMISSIONS.SETTINGS.CURRENCY.VIEW)
    findByCurrency(
        @Param("currencyId") currencyId: string,
        @Query("fiscalYearId") fiscalYearId?: string,
        @Query("fy") fiscalYearIdAlias?: string,
    ): Promise<ExchangeRateChangeLogResponseDto[]> {
        return this.exchangeRateChangeLogService.findHistoryByCurrency(
            currencyId,
            fiscalYearId ?? fiscalYearIdAlias,
        );
    }
}

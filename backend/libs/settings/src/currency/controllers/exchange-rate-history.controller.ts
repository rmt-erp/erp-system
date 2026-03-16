import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { ExchangeRateChangeLogResponseDto } from "../dto/exchange-rate-change-log.dto";
import { ExchangeRateChangeLogService } from "../services/exchange-rate-change-log.service";

@ApiTags("Settings")
@Controller(["settings/exchange-rate/history", "exchange-rate/history"])
export class ExchangeRateHistoryController {
    constructor(
        private readonly exchangeRateChangeLogService: ExchangeRateChangeLogService,
    ) { }

    @Get(":currencyId")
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

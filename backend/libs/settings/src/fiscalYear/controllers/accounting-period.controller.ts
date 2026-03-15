import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Patch,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { AccountingPeriodService } from "../services/accounting-period.service";

@ApiTags("Settings")
@Controller("settings/accounting-periods")
export class AccountingPeriodController {
  constructor(private readonly service: AccountingPeriodService) {}

  @Post("generate/:fiscalYearId")
  generate(@Param("fiscalYearId") fiscalYearId: string) {
    return this.service.generatePeriodsForFiscalYear(fiscalYearId);
  }

  @Patch(":id/close")
  close(@Param("id") id: string, @Body("closedBy") closedBy: string) {
    return this.service.closePeriod(id, closedBy);
  }

  @Patch(":id/reopen")
  reopen(@Param("id") id: string) {
    return this.service.reopenPeriod(id);
  }

  @Get("by-fiscal-year/:fiscalYearId")
  getByFiscalYear(@Param("fiscalYearId") fiscalYearId: string) {
    return this.service.getPeriodsByFiscalYear(fiscalYearId);
  }
}

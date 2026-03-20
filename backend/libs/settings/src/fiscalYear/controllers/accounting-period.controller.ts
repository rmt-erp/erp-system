import { Controller, Get, Post, Body, Param, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccountingPeriodService } from "../services/accounting-period.service";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings/accounting-periods")
export class AccountingPeriodController {
  constructor(private readonly service: AccountingPeriodService) {}

  @Post("generate/:fiscalYearId")
  @ApiOperation({ summary: "Generate accounting periods for fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  generate(@Param("fiscalYearId") fiscalYearId: string) {
    return this.service.generatePeriodsForFiscalYear(fiscalYearId);
  }

  @Patch(":id/close")
  @ApiOperation({ summary: "Close accounting period" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  close(@Param("id") id: string, @Body("closedBy") closedBy: string) {
    return this.service.closePeriod(id, closedBy);
  }

  @Patch(":id/reopen")
  @ApiOperation({ summary: "Reopen accounting period" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  reopen(@Param("id") id: string) {
    return this.service.reopenPeriod(id);
  }

  @Get("by-fiscal-year/:fiscalYearId")
  @ApiOperation({ summary: "Get accounting periods by fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  getByFiscalYear(@Param("fiscalYearId") fiscalYearId: string) {
    return this.service.getPeriodsByFiscalYear(fiscalYearId);
  }
}

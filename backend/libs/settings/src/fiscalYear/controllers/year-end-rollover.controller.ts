import { Controller, Get, Post, Body, Param } from "@nestjs/common";
import { ApiOperation, ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import { YearEndRolloverService } from "../services/year-end-rollover.service";
import { CreateYearEndRolloverDto } from "../dto/year-end-rollover.dto";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings/year-end-rollovers")
export class YearEndRolloverController {
  constructor(private readonly service: YearEndRolloverService) {}

  @Post()
  @ApiOperation({ summary: "Create year-end rollover" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  create(@Body() dto: CreateYearEndRolloverDto) {
    return this.service.executeYearEndRollover(dto);
  }

  @Get("history")
  @ApiOperation({ summary: "Get year-end rollover history" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  findAll() {
    return this.service.getRolloverHistory();
  }
}

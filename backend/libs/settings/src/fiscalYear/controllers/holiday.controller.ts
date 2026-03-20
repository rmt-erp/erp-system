import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Patch,
  Query,
  Delete,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { HolidayService } from "../services/holiday.service";
import { CreateHolidayDto } from "../dto/holiday.dto";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings/holidays")
export class HolidayController {
  constructor(private readonly service: HolidayService) {}

  @Post()
  @ApiOperation({ summary: "Create holiday" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  create(@Body() dto: CreateHolidayDto) {
    return this.service.createHoliday(dto);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update holiday" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  update(@Param("id") id: string, @Body() dto: Partial<CreateHolidayDto>) {
    return this.service.updateHoliday(id, dto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete holiday" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  remove(@Param("id") id: string) {
    return this.service.deleteHoliday(id);
  }

  @Get()
  @ApiOperation({ summary: "Get holidays" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  findAll(@Query("fiscalYearId") fiscalYearId?: string) {
    return this.service.getHolidays(fiscalYearId);
  }

  @Get("check")
  @ApiOperation({ summary: "Check if a date is a holiday" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  check(@Query("date") date: string) {
    return this.service.checkHoliday(new Date(date));
  }
}

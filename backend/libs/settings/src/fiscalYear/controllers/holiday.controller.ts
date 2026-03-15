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
import { ApiTags } from "@nestjs/swagger";
import { HolidayService } from "../services/holiday.service";
import { CreateHolidayDto } from "../dto/holiday.dto";

@ApiTags("Settings")
@Controller("settings/holidays")
export class HolidayController {
  constructor(private readonly service: HolidayService) {}

  @Post()
  create(@Body() dto: CreateHolidayDto) {

    return this.service.createHoliday(dto);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: Partial<CreateHolidayDto>) {
    return this.service.updateHoliday(id, dto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.service.deleteHoliday(id);
  }

  @Get()
  findAll(@Query("fiscalYearId") fiscalYearId?: string) {
    return this.service.getHolidays(fiscalYearId);
  }

  @Get("check")
  check(@Query("date") date: string) {
    return this.service.checkHoliday(new Date(date));
  }
}

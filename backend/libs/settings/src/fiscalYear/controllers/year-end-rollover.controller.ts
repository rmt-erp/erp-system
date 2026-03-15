import { Controller, Get, Post, Body, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { YearEndRolloverService } from "../services/year-end-rollover.service";
import { CreateYearEndRolloverDto } from "../dto/year-end-rollover.dto";

@ApiTags("Settings")
@Controller("settings/year-end-rollovers")
export class YearEndRolloverController {
  constructor(private readonly service: YearEndRolloverService) {}

  @Post()
  create(@Body() dto: CreateYearEndRolloverDto) {
    return this.service.executeYearEndRollover(dto);
  }

  @Get("history")
  findAll() {
    return this.service.getRolloverHistory();
  }
}

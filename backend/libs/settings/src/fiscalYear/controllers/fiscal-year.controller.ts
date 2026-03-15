import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { FiscalYearService } from "../services/fiscal-year.service";
import { CreateFiscalYearDto } from "../dto/fiscal-year.dto";

@ApiTags("Settings")
@Controller("settings/fiscal-years")
export class FiscalYearController {
  constructor(private readonly service: FiscalYearService) {}

  @Post()
  create(@Body() dto: CreateFiscalYearDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll() {
    return this.service.getFiscalYearList();
  }

  @Patch(":id/activate")
  activate(@Param("id") id: string) {
    return this.service.activate(id);
  }

  @Post(":id/close")
  close(@Param("id") id: string) {
    return this.service.close(id);
  }
}

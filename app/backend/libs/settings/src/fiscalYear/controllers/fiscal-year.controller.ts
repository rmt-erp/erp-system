import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import { FiscalYearService } from "../services/fiscal-year.service";
import { CreateFiscalYearDto, UpdateFiscalYearDto } from "../dto/fiscal-year.dto";
import { PlanFiscalYearDto } from "../dto/plan-fiscal-year.dto";
import { RequirePermission, CurrentUser } from "@app/auth";
import { PERMISSIONS } from "@app/common";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings/fiscal-years")
export class FiscalYearController {
  private readonly logger = new Logger(FiscalYearController.name);

  constructor(private readonly service: FiscalYearService) {}

  @Post("plan")
  @ApiOperation({ summary: "Plan a fiscal year (atomic transaction)" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  plan(@Body() dto: PlanFiscalYearDto, @CurrentUser("id") userId: string) {
    this.logger.log(
      `POST /settings/fiscal-years/plan by user=${userId}, fy=${dto.name}, fiscalYearId=${dto.fiscalYearId ?? "new"}`,
    );
    return this.service.planFiscalYear(dto, userId);
  }

  @Post()
  @ApiOperation({ summary: "Create fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  create(@Body() dto: CreateFiscalYearDto) {
    return this.service.create(dto);
  }

  @Get()
  @ApiOperation({ summary: "Get fiscal years" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  findAll() {
    return this.service.getFiscalYearList();
  }

  @Get(":id")
  @ApiOperation({ summary: "Get fiscal year by ID" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  findOne(@Param("id") id: string) {
    return this.service.findOne(id);
  }

  // FIX: Use UpdateFiscalYearDto (typed with @IsDateString) instead of
  // Partial<CreateFiscalYearDto> (typed with @IsDate) so PATCH bodies pass
  // the ValidationPipe when only a subset of fields is sent.
  @Patch(":id")
  @ApiOperation({ summary: "Update fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  update(@Param("id") id: string, @Body() dto: UpdateFiscalYearDto) {
    return this.service.update(id, dto);
  }

  @Patch(":id/activate")
  @ApiOperation({ summary: "Activate fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  activate(@Param("id") id: string) {
    return this.service.activate(id);
  }

  @Post(":id/close")
  @ApiOperation({ summary: "Close fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  close(@Param("id") id: string) {
    return this.service.close(id);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a planned fiscal year" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param("id") id: string) {
    return this.service.delete(id);
  }
}
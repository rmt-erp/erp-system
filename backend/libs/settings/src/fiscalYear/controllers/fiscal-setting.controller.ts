import { Controller, Get, Patch, Body } from "@nestjs/common";
import { ApiBearerAuth, ApiTags, ApiOperation } from "@nestjs/swagger";
import { FiscalSettingService } from "../services/fiscal-setting.service";
import { UpdateFiscalSettingDto } from "../dto/fiscal-setting.dto";
import { RequirePermission } from "@app/auth";
import { PERMISSIONS } from "libs/shared/permissions";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings/fiscal-settings")
export class FiscalSettingController {
  constructor(private readonly service: FiscalSettingService) {}

  @Get()
  @ApiOperation({ summary: "Get fiscal setting" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.VIEW)
  get() {
    return this.service.getFiscalSetting();
  }

  @Patch()
  @ApiOperation({ summary: "Update fiscal setting" })
  @RequirePermission(PERMISSIONS.SETTINGS.FISCAL_YEAR.MANAGE)
  update(@Body() dto: UpdateFiscalSettingDto) {
    return this.service.updateFiscalSetting(dto);
  }
}

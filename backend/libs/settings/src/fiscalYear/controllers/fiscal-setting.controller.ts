import { Controller, Get, Patch, Body } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { FiscalSettingService } from "../services/fiscal-setting.service";
import { UpdateFiscalSettingDto } from "../dto/fiscal-setting.dto";

@ApiTags("Settings")
@Controller("settings/fiscal-settings")
export class FiscalSettingController {
  constructor(private readonly service: FiscalSettingService) {}

  @Get()
  get() {
    return this.service.getFiscalSetting();
  }

  @Patch()
  update(@Body() dto: UpdateFiscalSettingDto) {
    return this.service.updateFiscalSetting(dto);
  }
}

import { Body, Controller, Delete, Get, Patch } from '@nestjs/common';
import { AiSettingsService } from './ai-settings.service';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

/**
 * Backs the Settings → AI Integration page — lets the office paste in and
 * update their own ChatGPT API key whenever they want, without redeploying.
 * The key is write-only from the frontend's point of view: GET only ever
 * returns a masked preview (see AiSettingsService#toPublic).
 */
@Controller('settings/ai-integration')
export class AiSettingsController {
  constructor(private readonly service: AiSettingsService) {}

  @Get()
  get() {
    return this.service.getPublicSettings();
  }

  @Patch()
  update(@Body() dto: UpdateAiSettingsDto) {
    return this.service.update(dto);
  }

  @Delete('api-key')
  clearKey() {
    return this.service.clearApiKey();
  }
}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiSettings } from './entities/ai-settings.entity';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([AiSettings])],
  controllers: [AiSettingsController],
  providers: [AiSettingsService],
  // Exported so ItineraryModule (and any future "Generate with AI" feature)
  // can inject AiSettingsService to read the stored credentials server-side.
  exports: [AiSettingsService],
})
export class AiSettingsModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiSettings } from './entities/ai-settings.entity';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';
import { AiAssistController } from './ai-assist.controller';
import { AiAssistService } from './ai-assist.service';

@Module({
  imports: [TypeOrmModule.forFeature([AiSettings])],
  // AiAssistController/-Service back the grammar checker + autocomplete in
  // RichTextEditor.tsx (itinerary PDF editor, Send Email modal, email
  // template editor) — registered here since they read the same stored
  // ChatGPT credentials as everything else in this module.
  controllers: [AiSettingsController, AiAssistController],
  providers: [AiSettingsService, AiAssistService],
  // Exported so ItineraryModule (and any future "Generate with AI" feature)
  // can inject AiSettingsService to read the stored credentials server-side.
  exports: [AiSettingsService],
})
export class AiSettingsModule {}
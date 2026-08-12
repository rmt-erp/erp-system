import { Body, Controller, Post } from '@nestjs/common';
import { AiAssistService } from './ai-assist.service';
import { GrammarCheckDto } from './dto/grammer-check.dto';
import { AutocompleteDto } from './dto/autocomplete.dto';

/**
 * Backs the grammar checker (red-underline mistakes + one-click suggestions)
 * and inline "Tab to accept" autocomplete built into RichTextEditor.tsx —
 * shared by the itinerary PDF editor, the Send Email compose modal, and the
 * email template editor, since all three embed that one component. Reuses
 * the office's stored ChatGPT key from Settings → AI Integration.
 */
@Controller('ai-assist')
export class AiAssistController {
  constructor(private readonly service: AiAssistService) {}

  @Post('grammar-check')
  async grammarCheck(@Body() dto: GrammarCheckDto) {
    const issues = await this.service.checkGrammar(dto.text);
    return { issues };
  }

  @Post('autocomplete')
  async autocomplete(@Body() dto: AutocompleteDto) {
    const suggestion = await this.service.autocomplete(dto.textBeforeCursor);
    return { suggestion };
  }
}
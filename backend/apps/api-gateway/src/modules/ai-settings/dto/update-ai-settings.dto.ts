import { IsOptional, IsString, MinLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateAiSettingsDto {
  @ApiPropertyOptional({
    description:
      'Your own ChatGPT (OpenAI) API key, e.g. "sk-...". Sent once and stored server-side — ' +
      'the settings page never displays it back in full. Leave unset to keep the current key ' +
      '(e.g. when only changing the model).',
  })
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'That does not look like a valid API key' })
  apiKey?: string;

  @ApiPropertyOptional({
    description: 'Chat Completions model id to use for "Generate with AI", e.g. "gpt-4o-mini".',
  })
  @IsOptional()
  @IsString()
  model?: string;
}

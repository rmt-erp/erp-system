import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AI_TONE_VALUES, AiRephraseMode, AiTone } from '../services/itinerary-ai.service';

export class AiRephraseDto {
  @ApiProperty({
    description:
      'The current "Edit PDF" body HTML from the editor (live, possibly-unsaved React state — same ' +
      'convention as POST :id/pdf/live). Rephrased and returned; nothing is persisted by this call.',
  })
  @IsString()
  bodyHtml: string;

  @ApiPropertyOptional({
    description:
      '"full" keeps each rephrased section at roughly its original length/detail; "short" asks the ' +
      'model to condense while keeping every fact. Defaults to "full".',
    enum: ['full', 'short'],
  })
  @IsOptional()
  @IsIn(['full', 'short'])
  detailLevel?: 'full' | 'short';

  @ApiPropertyOptional({
    description:
      'The tone the rephrased copy should be written in (e.g. "formal", "friendly", "persuasive"). ' +
      'The model replies using this tone only. Defaults to "professional".',
    enum: AI_TONE_VALUES,
  })
  @IsOptional()
  @IsIn(AI_TONE_VALUES)
  tone?: AiTone;

  @ApiPropertyOptional({
    description:
      '"rephrase" (default) preserves each section\'s original length — used by the PDF editor. "compose" ' +
      'expands short input into a complete, ready-to-send email in the given tone — used by the Send Email modal.',
    enum: ['rephrase', 'compose'],
  })
  @IsOptional()
  @IsIn(['rephrase', 'compose'])
  mode?: AiRephraseMode;
}
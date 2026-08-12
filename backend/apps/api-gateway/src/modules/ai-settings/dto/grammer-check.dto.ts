import { IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GrammarCheckDto {
  @ApiProperty({
    description:
      'Plain text (no HTML tags — the editor extracts this from its own content) to check for ' +
      'grammar, spelling, punctuation, and style mistakes.',
  })
  @IsString()
  @MaxLength(20000)
  text: string;
}
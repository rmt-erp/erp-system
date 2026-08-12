import { IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AutocompleteDto {
  @ApiProperty({
    description:
      'Plain text immediately preceding the cursor (trailing context only — the editor trims this ' +
      'client-side before sending). Used to suggest a short "Tab to accept" continuation.',
  })
  @IsString()
  @MaxLength(20000)
  textBeforeCursor: string;
}
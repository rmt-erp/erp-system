import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * The memo text is rich HTML (what the editor on the Memo tab produces, e.g. an e-mail pasted with its fonts, tables
 * and spacing), so it needs far more room than plain text. 200 000 characters is well above any e-mail.
 */
export const MEMO_TEXT_MAX = 200000;

/** POST bookings/:bookingId/memos — the date is NOT part of the request: the server stamps it. */
export class CreateBookingMemoDto {
  @ApiProperty({ description: 'Short title of the memo', example: 'Client asked for a late check-out' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ description: 'The memo itself — rich HTML, kept as written', example: '<p>Called the hotel, they can hold the room until 4 pm.</p>' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MEMO_TEXT_MAX)
  text: string;
}

/** PATCH bookings/:bookingId/memos/:memoId — send what changed (the title, the text, or both). */
export class UpdateBookingMemoDto {
  @ApiPropertyOptional({ description: 'New title of the memo' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: 'New memo text — rich HTML, kept as written' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MEMO_TEXT_MAX)
  text?: string;
}

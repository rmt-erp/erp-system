import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// The memo text (rich HTML from the Memo tab editor) has NO length limit: the column is `text` and only the
// request body size (see main.ts) bounds it. The title stays short on purpose (varchar(200)).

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
  text?: string;
}
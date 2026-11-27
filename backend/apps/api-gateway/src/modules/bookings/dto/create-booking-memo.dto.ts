import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST bookings/:bookingId/memos — the date is NOT part of the request: the server stamps it. */
export class CreateBookingMemoDto {
  @ApiProperty({ description: 'Short title of the memo', example: 'Client asked for a late check-out' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ description: 'The memo itself', example: 'Called the hotel, they can hold the room until 4 pm.' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  text: string;
}

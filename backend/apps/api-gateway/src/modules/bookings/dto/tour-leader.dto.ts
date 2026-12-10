import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** PATCH bookings/:bookingId/itinerary-table/tour-leaders — the name typed for ONE tour leader slot on ONE day. */
export class SetTourLeaderDto {
  @ApiProperty({ description: 'Itinerary day number' })
  @IsInt()
  @Min(1)
  dayNumber: number;

  @ApiProperty({ description: 'Which tour leader: 0 = the first, 1 = the second …' })
  @IsInt()
  @Min(0)
  @Max(49)
  slot: number;

  @ApiProperty({ description: 'The tour leader\'s name (free text). An empty string clears the slot.' })
  @IsString()
  @MaxLength(255)
  name: string;
}
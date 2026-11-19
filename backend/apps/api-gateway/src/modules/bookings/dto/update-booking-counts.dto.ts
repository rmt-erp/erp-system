import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * PATCH bookings/:bookingId/counts — the Travellers and Rooms stat cards on the booking page.
 * Every field is optional; only the ones sent are changed.
 */
export class UpdateBookingCountsDto {
  @ApiPropertyOptional({ description: 'Number of adults (at least 1)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  adultsCount?: number;

  @ApiPropertyOptional({ description: 'Number of children' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  childrenCount?: number;

  @ApiPropertyOptional({ description: 'Block bookings only — single rooms held' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  blockSingleRooms?: number;

  @ApiPropertyOptional({ description: 'Block bookings only — double/twin rooms held' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  blockDoubleTwinRooms?: number;

  @ApiPropertyOptional({ description: 'Block bookings only — tour leader rooms held' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(500)
  blockTourLeaderRooms?: number;
}
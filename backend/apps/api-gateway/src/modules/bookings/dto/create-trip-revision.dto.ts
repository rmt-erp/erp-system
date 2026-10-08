import { IsArray, IsDateString, IsInt, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { BookingPaxDetailDto, BookingRoomAssignmentDto } from './create-booking.dto';

/**
 * Amend the TRIP DETAILS of a locked booking: travel dates, pax counts and the
 * travellers themselves. Every field is optional, but at least one must change.
 *
 * Lowering the pax size never removes anyone on its own: send `paxDetails`
 * containing exactly the travellers who stay.
 */
export class CreateTripRevisionDto {
  @ApiPropertyOptional({ description: 'New departure date, YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  departureDate?: string;

  @ApiPropertyOptional({ description: 'New return date, YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  returnDate?: string;

  @ApiPropertyOptional({ description: 'New adult count' })
  @IsOptional()
  @IsInt()
  @Min(0)
  adultsCount?: number;

  @ApiPropertyOptional({ description: 'New child count' })
  @IsOptional()
  @IsInt()
  @Min(0)
  childrenCount?: number;

  @ApiPropertyOptional({ description: 'New infant count' })
  @IsOptional()
  @IsInt()
  @Min(0)
  infantsCount?: number;

  @ApiPropertyOptional({
    type: [BookingPaxDetailDto],
    description: 'The COMPLETE traveller list after the amendment. Anyone missing from it is removed.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingPaxDetailDto)
  paxDetails?: BookingPaxDetailDto[];

  @ApiPropertyOptional({ type: [BookingRoomAssignmentDto], description: 'Room sharing after the amendment (optional).' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingRoomAssignmentDto)
  roomAssignments?: BookingRoomAssignmentDto[];

  @ApiPropertyOptional({ description: 'Why the booking is being amended — shown in the history.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsOptional, IsNumber, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { CreateBookingFromItineraryDto } from './create-booking.dto';
import { BookingStatus } from '../entities/booking.entity';

export class UpdateBookingDto extends PartialType(CreateBookingFromItineraryDto) {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsEnum(BookingStatus)
  @IsOptional()
  status?: BookingStatus;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  totalAmount?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  paidAmount?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  balanceAmount?: number;

  @ApiPropertyOptional({
    description:
      'The booking Edit page\'s working day list (days numbered 1..N, may be empty). When sent, it is ' +
      'stored as-is as Booking.itinerarySnapshot — the server does NOT rebuild it from the source ' +
      'itineraries — so merged / moved / deleted days and added / removed items are kept exactly.',
  })
  @IsArray()
  @IsOptional()
  // REQUIRED: the global ValidationPipe uses enableImplicitConversion, which turns every object inside an
  // untyped `any[]` into an empty array ([{...}] -> [[]]) — i.e. all days silently vanish on save.
  @Type(() => Object)
  itinerarySnapshot?: any[];

  @ApiPropertyOptional({
    description:
      'Metadata of the itineraries (packages) that still contribute to the booking, sent together ' +
      'with itinerarySnapshot. May be empty when every itinerary has been removed.',
  })
  @IsArray()
  @IsOptional()
  @Type(() => Object) // same reason as itinerarySnapshot above
  packages?: any[];
}
import { ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Min, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateBookingRevisionDto {
  @ApiProperty({ enum: ['itinerary', 'invoice', 'both'], description: 'What the user chose to amend.' })
  @IsIn(['itinerary', 'invoice', 'both'])
  scope: 'itinerary' | 'invoice' | 'both';

  @ApiProperty({ type: [Number], description: 'Day numbers the user selected to edit. Only these may change.' })
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Min(1, { each: true })
  dayNumbers: number[];

  @ApiPropertyOptional({
    description:
      'Edited days keyed by day number, e.g. { "2": {...day} }. Only days listed in dayNumbers are accepted; ' +
      'days that are not sent are never touched.',
  })
  @IsOptional()
  @IsObject()
  // Same implicit-conversion guard as UpdateBookingDto#itinerarySnapshot: keeps nested objects intact.
  @Type(() => Object)
  dayUpdates?: Record<string, any>;

  @ApiProperty({
    description:
      'true = also change the costing/invoice (send `costing`); false = update itinerary details only and leave ' +
      'the price and pricing sheet exactly as they are.',
  })
  @IsBoolean()
  updateCosting: boolean;

  @ApiPropertyOptional({ description: 'New costing snapshot. Required when updateCosting is true; rejected otherwise.' })
  @IsOptional()
  @IsObject()
  @Type(() => Object)
  costing?: Record<string, any>;

  @ApiPropertyOptional({ description: 'New total in the booking currency. Derived from costing when omitted.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  totalAmount?: number;

  @ApiPropertyOptional({ description: 'Why the booking is being amended — shown in the history.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const KINDS = ['pre_night', 'post_night', 'airport_arrival', 'airport_departure'] as const;

export class AdditionalBookingItemDto {
  @ApiProperty({ enum: KINDS, description: 'What is being added.' })
  @IsIn(KINDS as unknown as string[])
  kind: (typeof KINDS)[number];

  @ApiProperty({
    description:
      'The new day. A pre / post night carries a copy of the booking\'s hotel line(s); an airport arrival / ' +
      'departure carries the chosen transport service(s). The day number and the marker are set by the server.',
  })
  @IsObject()
  // Same implicit-conversion guard as CreateBookingRevisionDto#dayUpdates: keeps nested objects intact.
  @Type(() => Object)
  day: Record<string, any>;
}

export class CreateAdditionalBookingDto {
  @ApiProperty({ type: [AdditionalBookingItemDto], description: 'Days to add to the booking (1–30 per request).' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AdditionalBookingItemDto)
  additions: AdditionalBookingItemDto[];

  @ApiPropertyOptional({ description: 'Why — shown in the amendment history.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

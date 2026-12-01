import { ArrayMaxSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingPaxDetailDto } from './create-booking.dto';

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

/** One physical room of an existing night and the pax who sleep in it. */
export class NightRoomUpdateDto {
  @ApiProperty({ description: 'Room number across the hotel on that night (1, 2, 3 …), as saved on the night.' })
  @IsInt()
  @Min(1)
  roomNo: number;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  roomTypeName: string;

  @ApiProperty({ type: [String], description: 'Ids of the pax sleeping in this room (empty = nobody).' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  paxIds: string[];
}

/** The rooms of one hotel line of an existing night. */
export class NightHotelUpdateDto {
  @ApiProperty({ description: 'Position of the hotel among the night\'s hotel lines that have a vendor (0-based).' })
  @IsInt()
  @Min(0)
  hotelIndex: number;

  @ApiProperty({ type: [NightRoomUpdateDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => NightRoomUpdateDto)
  rooms: NightRoomUpdateDto[];
}

/** A change to WHO sleeps in WHICH room of a pre night / post night that is already in the booking. */
export class NightUpdateDto {
  @ApiProperty({ description: 'Day number of the existing pre / post night, as the booking has it now.' })
  @IsInt()
  @Min(1)
  dayNumber: number;

  @ApiProperty({ type: [NightHotelUpdateDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => NightHotelUpdateDto)
  hotels: NightHotelUpdateDto[];
}

export class CreateAdditionalBookingDto {
  @ApiProperty({
    type: [AdditionalBookingItemDto],
    description: 'Days to add to the booking (0–30 per request). May be empty when `nightUpdates` is sent.',
  })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AdditionalBookingItemDto)
  additions: AdditionalBookingItemDto[];

  @ApiPropertyOptional({
    type: [NightUpdateDto],
    description:
      'Changes to which pax stay in which room of pre nights / post nights that are ALREADY in the booking. The nights ' +
      'themselves (hotel, rooms booked, price) are not changed — only who sleeps where. Saved in the same version.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => NightUpdateDto)
  nightUpdates?: NightUpdateDto[];

  @ApiPropertyOptional({
    type: [Number],
    description:
      'Day numbers (as the booking has them now) of pre nights / post nights to REMOVE from the booking. Only a pre ' +
      'night or a post night can be removed. Refused when the night has a valid voucher, a confirmed hotel line, a ' +
      'price on the costing, or a vendor invoice that is approved. Editing a night is a removal of the saved one plus ' +
      'an addition of the new version, sent in the same request (one version).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsInt({ each: true })
  @Min(1, { each: true })
  removeDayNumbers?: number[];

  @ApiPropertyOptional({
    type: [BookingPaxDetailDto],
    description:
      'Edited traveller details, saved in the SAME version as the additions. Must contain every traveller of the booking ' +
      '(nobody is added or removed here — that is Amend → Trip details). Rooms and stays already saved on a traveller are kept.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BookingPaxDetailDto)
  paxDetails?: BookingPaxDetailDto[];

  @ApiPropertyOptional({ description: 'Why — shown in the amendment history.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
import {
  IsString,
  IsUUID,
  IsDateString,
  IsNumber,
  IsOptional,
  IsEmail,
  IsArray,
  IsIn,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── Nested: one pax's travel-document details ───────────────────────────────
export class BookingPaxDetailDto {
  @ApiPropertyOptional({ description: 'Client-generated id linking this pax to a room assignment' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({ description: 'Display label, e.g. "A", "B", "C"' })
  @IsString()
  @IsOptional()
  label?: string;

  @ApiProperty({ description: 'Pax name exactly as printed on passport' })
  @IsString()
  paxName: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  nationality?: string;

  @ApiPropertyOptional({ enum: ['male', 'female', 'other', ''] })
  @IsIn(['male', 'female', 'other', ''])
  @IsOptional()
  gender?: 'male' | 'female' | 'other' | '';

  @ApiPropertyOptional({ description: 'Date of birth, YYYY-MM-DD' })
  @IsString()
  @IsOptional()
  dob?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  passportNo?: string;

  @ApiPropertyOptional({ description: 'Passport expiry date, YYYY-MM-DD' })
  @IsString()
  @IsOptional()
  passportExpiry?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  dietaryRestriction?: string;
}

// ── Nested: a room booked for the trip + which pax are sharing it ───────────
export class BookingRoomAssignmentDto {
  @ApiPropertyOptional({ description: 'Client-generated id for this room assignment' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({ description: 'Room type UUID selected from inventory' })
  @IsUUID()
  @IsOptional()
  roomTypeId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  roomTypeName?: string;

  @ApiPropertyOptional({ type: [String], description: 'Pax ids (BookingPaxDetailDto.id) sharing this room' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  paxIds?: string[];
}

export class CreateBookingFromItineraryDto {
  @ApiProperty({ description: 'Itinerary UUID selected by the office', example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID()
  itineraryId: string;

  @ApiPropertyOptional({ description: 'Existing customer UUID, if known' })
  @IsUUID()
  @IsOptional()
  customerId?: string;

  @ApiProperty({ description: 'Customer full name (used in the PDF + email)' })
  @IsString()
  customerName: string;

  @ApiProperty({ description: 'Customer email — where the itinerary PDF will be sent' })
  @IsEmail()
  customerEmail: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  customerPhone?: string;

  // ── Agent / booking file ────────────────────────────────────────────────
  @ApiPropertyOptional({ description: 'Agent UUID selected from inventory' })
  @IsUUID()
  @IsOptional()
  agentId?: string;

  @ApiPropertyOptional({ description: 'Agent display name, sent alongside agentId' })
  @IsString()
  @IsOptional()
  agentName?: string;

  @ApiPropertyOptional({ description: 'Free-text office file/reference name for this booking' })
  @IsString()
  @IsOptional()
  bookingFileName?: string;

  @ApiProperty({ example: '2026-10-01' })
  @IsDateString()
  departureDate: string;

  @ApiProperty({ example: '2026-10-10' })
  @IsDateString()
  returnDate: string;

  @ApiPropertyOptional({ default: 2, minimum: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  adultsCount?: number = 2;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  childrenCount?: number = 0;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  infantsCount?: number = 0;

  // ── Pax size / pax details / room assignments ───────────────────────────
  @ApiPropertyOptional({ description: 'Total pax count, auto-filled from the itinerary group size', minimum: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  paxSize?: number;

  @ApiPropertyOptional({ type: [BookingPaxDetailDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingPaxDetailDto)
  @IsOptional()
  paxDetails?: BookingPaxDetailDto[];

  @ApiPropertyOptional({ type: [BookingRoomAssignmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingRoomAssignmentDto)
  @IsOptional()
  roomAssignments?: BookingRoomAssignmentDto[];

  @ApiPropertyOptional({ default: 'USD' })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;
}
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

// ── Nested: a single costing breakdown line, matching the office's quote sheet ──
export class BookingCostingLineDto {
  @ApiProperty({ enum: ['hotel', 'transport', 'airline', 'guide', 'permit', 'activity', 'custom'] })
  @IsIn(['hotel', 'transport', 'airline', 'guide', 'permit', 'activity', 'custom'])
  category: 'hotel' | 'transport' | 'airline' | 'guide' | 'permit' | 'activity' | 'custom';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  dayNumber?: number | null;

  @ApiProperty()
  @IsString()
  label: string;

  @ApiProperty()
  @IsString()
  currency: string;

  @ApiProperty()
  @IsNumber()
  unitPrice: number;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiProperty()
  @IsNumber()
  total: number;
}

// ── Nested: the full costing summary computed on the "new costing breakdown"
// (quote sheet) screen, sent as-is so the booking's stored costing matches
// exactly what the office reviewed before creating the booking. ────────────
export class BookingCostingSummaryDto {
  @ApiProperty({ type: [BookingCostingLineDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingCostingLineDto)
  lines: BookingCostingLineDto[];

  @ApiPropertyOptional({ description: 'Total per currency, e.g. { USD: 1234.5 }' })
  @IsOptional()
  totalsByCurrency?: Record<string, number>;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  groupSize?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  generatedAt?: string;
}

// ── Nested: one pax's travel-document details ───────────────────────────────
export class BookingPaxDetailDto {
  @ApiPropertyOptional({ description: 'Client-generated id linking this pax to a room assignment' })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({ description: 'Display label, e.g. "1", "2", "3"' })
  @IsString()
  @IsOptional()
  label?: string;

  @ApiProperty({ description: 'Pax name exactly as printed on passport' })
  @IsString()
  paxName: string;

  @ApiPropertyOptional({ description: "Traveller's own email — used as a send-to address for the itinerary PDF" })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ description: 'Room type UUID selected from inventory for this pax' })
  @IsUUID()
  @IsOptional()
  roomTypeId?: string;

  @ApiPropertyOptional({ description: 'Room type display name, sent alongside roomTypeId' })
  @IsString()
  @IsOptional()
  roomTypeName?: string;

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
  @ApiPropertyOptional({
    description:
      'Single itinerary UUID selected by the office. Deprecated in favour of itineraryIds — ' +
      'still accepted (and treated as a one-package itineraryIds) for older clients.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  @IsOptional()
  itineraryId?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'One or more itinerary (costing package) UUIDs selected by the office, in the order they ' +
      'should appear in the combined booking — e.g. an "International Arrival Package", a ' +
      '"Cooking Course" and an "Annapurna Poonhill Trek" package booked together. Every id must ' +
      'reference an itinerary that has been Verified & Locked. Takes precedence over itineraryId ' +
      'when both are sent; at least one of the two is required.',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  itineraryIds?: string[];

  @ApiPropertyOptional({ description: 'Existing customer UUID, if known' })
  @IsUUID()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Customer full name (used in the PDF + email), if collected' })
  @IsString()
  @IsOptional()
  customerName?: string;

  @ApiPropertyOptional({ description: 'Customer email — where the itinerary PDF will be sent, if collected' })
  @IsEmail()
  @IsOptional()
  customerEmail?: string;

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

  @ApiPropertyOptional({
    type: BookingCostingSummaryDto,
    description:
      'The costing breakdown computed on the "new costing breakdown" (quote sheet) screen. ' +
      'When provided, it is stored as-is so the booking detail page matches exactly. ' +
      'If omitted, the backend falls back to its own itinerary-based calculation.',
  })
  @ValidateNested()
  @Type(() => BookingCostingSummaryDto)
  @IsOptional()
  costing?: BookingCostingSummaryDto;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;
}
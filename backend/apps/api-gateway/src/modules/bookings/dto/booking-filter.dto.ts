import { IsEnum, IsIn, IsOptional, IsUUID, IsDateString, IsNumber, IsString, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { BookingStatus } from '../entities/booking.entity';

export class BookingFilterDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsEnum(BookingStatus)
  @IsOptional()
  status?: BookingStatus;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  customerId?: string;

  // Added for the CRM funnel Phase 2 timeline/pipeline work — Booking has
  // carried a nullable leadId since Phase 1 (see itinerary/bookings entity
  // migration), but findAll had no way to filter by it yet. Same pattern as
  // customerId above.
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  leadId?: string;

  // Phase 4 — Agent 360 view. Booking already carries agentId (see
  // entities/booking.entity.ts), findAll just had no filter for it yet —
  // same pattern as leadId above.
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  agentId?: string;

  // Free-text search used by the All Bookings / Department Dashboard table: booking number, customer,
  // booking file, agent, sales team member (booking creator) and travel dates.
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  // 'standard' = the normal (confirm) bookings, 'block' = room-block bookings. Omitted = both.
  @ApiPropertyOptional({ enum: ['standard', 'block'] })
  @IsIn(['standard', 'block'])
  @IsOptional()
  bookingType?: 'standard' | 'block';

  // Only bookings that use this itinerary (any of the itineraries on a combined booking).
  // The special value 'none' matches bookings with no itinerary at all (service-only).
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(64)
  @IsOptional()
  itineraryId?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  toDate?: string;

  // Optional sort. Omitted = newest-created first (the original behaviour,
  // so every existing caller is unchanged). 'arrival' = by travel arrival
  // (departure) date, earliest first — used by the All Bookings table.
  @ApiPropertyOptional({ enum: ['arrival'] })
  @IsIn(['arrival'])
  @IsOptional()
  sortBy?: 'arrival';

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @IsOptional()
  limit?: number = 10;
}
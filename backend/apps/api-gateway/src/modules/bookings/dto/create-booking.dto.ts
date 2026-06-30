import {
  IsString,
  IsUUID,
  IsDateString,
  IsNumber,
  IsOptional,
  IsEmail,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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

  @ApiPropertyOptional({ default: 'USD' })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;
}
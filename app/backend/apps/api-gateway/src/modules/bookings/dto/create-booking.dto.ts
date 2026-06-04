import {
  IsString,
  IsUUID,
  IsDateString,
  IsNumber,
  IsEnum,
  IsOptional,
  Min,
  IsPositive,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingStatus } from '../entities/booking.entity';

export class CreateBookingDto {
  @ApiProperty({ description: 'Customer UUID', example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID()
  customerId: string;

  @ApiPropertyOptional({ description: 'Package UUID' })
  @IsUUID()
  @IsOptional()
  packageId?: string;

  @ApiProperty({ description: 'Departure date', example: '2025-06-01' })
  @IsDateString()
  departureDate: string;

  @ApiProperty({ description: 'Return date', example: '2025-06-10' })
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
  currency?: string = 'USD';

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;
}

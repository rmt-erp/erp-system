import {
  IsString, IsOptional, IsNumber, IsUUID, IsEnum, Min,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { AirlineGroupServiceType } from '../entities/vendor.entity';

export class CreatePartnerGroupDto {
  // ── Core ────────────────────────────────────────────────────────────────────
  @ApiProperty()
  @IsUUID()
  categoryId: string;

  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  // ── Margin / commission ──────────────────────────────────────────────────────
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  baseCommPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  fitMargin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  gitMargin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  commissionMargin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  markupPercentage?: number;

  // ── Pricing type & code ──────────────────────────────────────────────────────
  @ApiPropertyOptional({ enum: ['FLAT_RATE', 'RATE_WITH_KM', 'LOCAL_VEHICLE'] })
  @IsOptional()
  @IsString()
  partnerType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  // ── Airline-specific ─────────────────────────────────────────────────────────
  @ApiPropertyOptional({ enum: ['commission', 'non-commission'] })
  @IsOptional()
  @IsEnum(['commission', 'non-commission'])
  serviceType?: AirlineGroupServiceType;

  @ApiPropertyOptional({ enum: ['local', 'foreigner'] })
  @IsOptional()
  @IsEnum(['local', 'foreigner'])
  airlineType?: 'local' | 'foreigner';

  /** Fuel surcharge amount — NPR for national routes, USD for international */
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  fuelSurcharge?: number;

  /** Airport tax amount */
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  airportTax?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isUsd?: boolean;
}

export class UpdatePartnerGroupDto extends PartialType(CreatePartnerGroupDto) {}
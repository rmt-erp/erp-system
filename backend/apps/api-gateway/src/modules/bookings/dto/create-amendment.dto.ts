import { IsEnum, IsOptional, IsString, IsInt, IsDateString, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AmendmentType } from '../entities/booking-amendment.entity';

export class CreateAmendmentDto {
  @ApiProperty({ enum: AmendmentType })
  @IsEnum(AmendmentType)
  amendmentType: AmendmentType;

  // ── date_change fields ──────────────────────────────────────────────────
  @ApiPropertyOptional({ description: 'New departure date (for amendmentType = date_change)' })
  @IsOptional()
  @IsDateString()
  departureDate?: string;

  @ApiPropertyOptional({ description: 'New return date (for amendmentType = date_change)' })
  @IsOptional()
  @IsDateString()
  returnDate?: string;

  // ── pax_change fields ───────────────────────────────────────────────────
  @ApiPropertyOptional({ description: 'New adult count (for amendmentType = pax_change)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  adultsCount?: number;

  @ApiPropertyOptional({ description: 'New child count (for amendmentType = pax_change)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  childrenCount?: number;

  @ApiPropertyOptional({ description: 'New infant count (for amendmentType = pax_change)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  infantsCount?: number;

  @ApiPropertyOptional({ description: 'Reason for the amendment, shown in the version history' })
  @IsOptional()
  @IsString()
  reason?: string;
}
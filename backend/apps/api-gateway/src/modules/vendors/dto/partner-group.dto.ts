// dto/partner-group.dto.ts
import { IsString, IsOptional, IsNumber, IsUUID, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreatePartnerGroupDto {
  @ApiProperty() @IsUUID() categoryId: string;
  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() color?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) baseCommPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) fitMargin?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) gitMargin?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) commissionMargin?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) markupPercentage?: number;
  @ApiPropertyOptional({ enum: ['FLAT_RATE', 'RATE_WITH_KM', 'LOCAL_VEHICLE'] })
  @IsOptional() @IsString() partnerType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() code?: string;
}

export class UpdatePartnerGroupDto extends PartialType(CreatePartnerGroupDto) {}
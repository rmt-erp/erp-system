import {
  IsString, IsOptional, IsEnum, IsArray, IsUUID,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateServiceDto {
  // ── Classification ──────────────────────────────────────────────────────────
  @ApiProperty()    @IsUUID()                             categoryId: string;
  @ApiPropertyOptional() @IsOptional() @IsString()        partnerGroupId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()        partnerGroupName?: string;

  // ── Identity ────────────────────────────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString()        name?: string;

  // ── Rates (JSONB) ─────────────────────────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  transportVendorRates?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  AirlineServices?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  additionalProducts?: any[];

  /** Guide / Staff rate rows */
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  guideStaffRates?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  permitRates?: any[];

  // ── Meta ─────────────────────────────────────────────────────────────────────
  @ApiPropertyOptional({ enum: ['active', 'inactive', 'pending'] })
  @IsOptional() @IsEnum(['active', 'inactive', 'pending'])
  status?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class UpdateServiceDto extends PartialType(CreateServiceDto) {}

export class ServiceQueryDto {
  @IsOptional() @IsString()  search?: string;
  @IsOptional() @IsUUID()    categoryId?: string;
  @IsOptional() @IsEnum(['active', 'inactive', 'pending']) status?: string;
}
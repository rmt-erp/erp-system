import {
  IsString, IsOptional, IsEnum, IsArray, IsUUID, IsObject, IsNumber, Matches
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AirlineV2 } from '../entities/service.entity';

export class CreateServiceDto {
  @ApiProperty()    @IsUUID()                             categoryId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID()          fiscalYearId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()        partnerGroupId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()        partnerGroupName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()        name?: string;

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  transportVendorRates?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  AirlineServices?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  additionalProducts?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  guideStaffRates?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  permitRates?: any[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  airlineV2?: AirlineV2;

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  serviceActivities?: any[];

  // ── Agent Pricing ───────────────────────────────────────────────────────────
  // Array of { id, agent, currency, markup } entries
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object)
  agentPricing?: any[];

  @ApiPropertyOptional({ enum: ['active', 'inactive', 'pending'] })
  @IsOptional() @IsEnum(['active', 'inactive', 'pending'])
  status?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;

  @ApiPropertyOptional({ example: '14:30', nullable: true })
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'pickupTime must be HH:mm (24-hour)' })
  pickupTime?: string | null;
}

export class UpdateServiceDto extends PartialType(CreateServiceDto) {}

export class ServiceQueryDto {
  @IsOptional() @IsString()  search?: string;
  @IsOptional() @IsUUID()    categoryId?: string;
  @IsOptional() @IsUUID()    partnerGroupId?: string;
  @IsOptional() @IsEnum(['active', 'inactive', 'pending']) status?: string;
  @IsOptional() @IsUUID()    fiscalYearId?: string;

  // Filters the Airline category by the AirlineV2 sub-type stored in the
  // `airline_v2` jsonb column (`local` | `foreigner` | `international` | `charter`).
  // International airline services intentionally have no partner group
  // (partnerGroupId is null), so they can only be found via this filter —
  // never via partnerGroupId.
  @IsOptional() @IsEnum(['local', 'foreigner', 'international', 'charter']) airlineType?: string;

  // Optional ordering. Omitted → default (newest first). `name` → A–Z by service name.
  @IsOptional() @IsEnum(['name']) sort?: string;

  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() limit?: number;
}
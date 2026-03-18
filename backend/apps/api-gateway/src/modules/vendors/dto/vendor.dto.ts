import {
  IsString, IsOptional, IsEnum, IsBoolean, IsNumber,
  IsUUID, MinLength, IsArray, Min, Max,
} from 'class-validator';
import { PartialType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// NOTE: All complex JSONB sub-shapes (roomTypeRates, mealExtraServices, etc.)
// are validated as @IsOptional() @IsArray() without deep ValidateNested so that
// class-validator doesn't strip or reject the nested objects.

export class CreateVendorDto {
  // ── Classification ──────────────────────────────────────────────────────────
  @ApiProperty()  @IsUUID()  categoryId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() partnerGroupId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() partnerGroupName?: string;

  // ── Basic Details ───────────────────────────────────────────────────────────
  @ApiProperty()  @IsString()  @MinLength(2)  name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contactPerson?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() position?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() whatsapp?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() address?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(5) starRating?: number;

  // ── Financial & Contract ────────────────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString()  vatPan?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() tdsApplicable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsNumber()  tdsRateOverride?: number;
  @ApiPropertyOptional() @IsOptional() @IsString()  bankName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()  accountNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()  contractStart?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()  contractEnd?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()  paymentTerms?: string;
  @ApiPropertyOptional() @IsOptional() @IsString()  currency?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(5) internalRating?: number;

  // ── Products & Rates (JSONB arrays — shapes trusted from TypeScript) ─────────
  @ApiPropertyOptional() @IsOptional() @IsArray() roomTypeRates?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() mealExtraServices?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() childPricing?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() marketPricing?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() rateSeasons?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() cancellationPolicy?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() inclusionTags?: any[];
  @ApiPropertyOptional() @IsOptional() @IsNumber() singleSupplementPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() extraBedRate?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() focEveryNRooms?: number;
  @ApiPropertyOptional() @IsOptional() @IsArray()  additionalProducts?: any[];

  // ── Compliance doc paths ─────────────────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString() docPanVat?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docCompanyReg?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docTaxClearance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docMasterAgreement?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docBusinessLicense?: string;

  // ── Meta ─────────────────────────────────────────────────────────────────────
  @ApiPropertyOptional({ enum: ['active','inactive','pending'] })
  @IsOptional() @IsEnum(['active','inactive','pending']) status?: string;

  @ApiPropertyOptional({ enum: ['Primary','Secondary','Tertiary'] })
  @IsOptional() @IsEnum(['Primary','Secondary','Tertiary']) tier?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class UpdateVendorDto extends PartialType(CreateVendorDto) {}

export class VendorQueryDto {
  @IsOptional() @IsString()  search?: string;
  @IsOptional() @IsUUID()    categoryId?: string;
  @IsOptional() @IsEnum(['active','inactive','pending']) status?: string;
  @IsOptional() @IsEnum(['Primary','Secondary','Tertiary']) tier?: string;
}
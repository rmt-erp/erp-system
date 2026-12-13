import {
  IsString, IsOptional, IsEnum, IsBoolean, IsNumber,
  IsUUID, MinLength, IsArray, Min, Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateVendorDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() fiscalYearId?: string;

  // ── Classification ──────────────────────────────────────────────────────────
  @ApiProperty()  @IsUUID()  categoryId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() partnerGroupId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() partnerGroupName?: string;

  // ── Basic Details ───────────────────────────────────────────────────────────
  @ApiProperty() @IsOptional()  @IsString()  @MinLength(2)  name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() businessName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contactPerson?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() position?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() whatsapp?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() salesEmail?: string;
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

  // ── Products & Rates (JSONB arrays) ─────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) roomTypeRates?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) mealExtraServices?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) childPricing?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) agentPricing?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) marketPricing?: any[]; // @deprecated alias
  @ApiPropertyOptional() @IsOptional() @IsString() checkInTime?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() checkOutTime?: string;
  // Hotel/accommodation vendors only — marks this property as a trekking
  // lodge/teahouse so it's excluded from single-supplement costing.
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isTrekkingLodge?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) customRoomTypes?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) rateSeasons?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) paymentConditions?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) cancellationPolicy?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) inclusionTags?: any[];
  @ApiPropertyOptional() @IsOptional() @IsNumber() singleSupplementPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() extraBedRate?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() focEveryNRooms?: number;
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) additionalProducts?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) hotelRooms?: any[];
  // Hotel rate validities — base validity dates + additional validity copies
  @ApiPropertyOptional() @IsOptional() @IsString() rateValidityFrom?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() rateValidityTo?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) rateValidities?: any[];

  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) transportVendorRates?: any[];
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) activityVendorRates?: any[];
  @ApiPropertyOptional() @IsOptional() @IsString() selectedInventoryVendorId?: string | null;

  // ── Vehicle Details (Transport only) ─────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString() vehicleNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() vehicleTypeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() vehicleTypeName?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() @Type(() => Object) vehicles?: { vehicleNumber?: string; vehicleTypeId?: string; vehicleTypeName?: string; roadCaptainId?: string; roadCaptainName?: string }[];
  @ApiPropertyOptional() @IsOptional() @IsString() roadCaptainId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() roadCaptainName?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() roadCaptainIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsArray() roadCaptainNames?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() vehicleConsultantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() vehicleConsultantName?: string;

  // ── Compliance doc paths ─────────────────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString() docPanVat?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docCompanyReg?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docTaxClearance?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docMasterAgreement?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docBusinessLicense?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() docInsurance?: string;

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
  @IsOptional() @IsUUID() fiscalYearId?: string;

  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() limit?: number;
}
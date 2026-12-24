// dto/inventory.dto.ts
import {
    IsString, IsOptional, IsBoolean, IsInt, IsNumber,
    IsEmail, IsIn, IsArray, IsUUID, Length, Min, Max, Matches,
    ValidateNested, ValidateIf, IsDateString,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Forms send "" for an empty field, which @IsOptional() does not skip. Blank means "no value".
const blankToNull = ({ value }: { value: any }) => (typeof value === 'string' ? value.trim() || null : value);
const toNum    = ({ value }: { value: any }) => Number(value);

// ── Simple name item ──────────────────────────────────────────────────────────
export class CreateNamedItemDto {
    @ApiProperty() @IsString() @Length(1, 255) name: string;
}
export class UpdateNamedItemDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Meal Plan ─────────────────────────────────────────────────────────────────
export class CreateMealPlanDto {
    @ApiProperty({ example: 'BB' })
    @IsString() @Length(1, 10)
    @Matches(/^[A-Z0-9]+$/, { message: 'Code must be uppercase alphanumeric' })
    code: string;

    @ApiProperty({ example: 'Bed & Breakfast' })
    @IsString() @Length(1, 255) name: string;
}
export class UpdateMealPlanDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Destination Code ──────────────────────────────────────────────────────────
export class CreateDestinationCodeDto {
    @ApiProperty({ example: 'KTM' })
    @IsString() @Length(1, 10)
    @Matches(/^[A-Z0-9]+$/, { message: 'Code must be uppercase' })
    code: string;

    @ApiProperty({ example: 'Kathmandu' }) @IsString() @Length(1, 255) name: string;
    @ApiPropertyOptional({ example: 'airport' }) @IsOptional() @IsIn(['airport', 'city']) type?: string;
}
export class UpdateDestinationCodeDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsIn(['airport', 'city']) type?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── World Area Code ───────────────────────────────────────────────────────────
export class CreateWorldAreaCodeDto {
    @ApiProperty({ example: 'INT' })
    @IsString() @Length(1, 10)
    @Matches(/^[A-Z0-9]+$/)
    code: string;

    @ApiProperty({ example: 'International' }) @IsString() @Length(1, 255) name: string;
}
export class UpdateWorldAreaCodeDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Season ────────────────────────────────────────────────────────────────────
export class CreateSeasonDto {
    @ApiProperty({ example: 'Peak Season' }) @IsString() @Length(1, 255) name: string;
    @ApiPropertyOptional({ example: 'Ashwin–Mangsir' }) @IsOptional() @IsString() months?: string;

    @ApiProperty({ example: 1.25 })
    @Transform(toNum) @IsNumber() @Min(0.1) @Max(10)
    rateMultiplier: number;
}
export class UpdateSeasonDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsString() months?: string;
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0.1) @Max(10) rateMultiplier?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Passenger Threshold ───────────────────────────────────────────────────────
export class UpsertPassengerThresholdDto {
    @ApiProperty({ example: 'FIT' }) @IsIn(['FIT', 'GIT']) category: string;
    @ApiProperty({ example: 1 }) @Transform(toNum) @IsInt() @Min(1) minPax: number;
    @ApiPropertyOptional({ example: 5 })
    @Transform(({ value }: { value: any }) => (value === null || value === '' ? undefined : Number(value)))
    @IsOptional() @IsInt() @Min(1)
    maxPax?: number;
    @ApiPropertyOptional()
    @Transform(({ value }: { value: any }) => (value === null ? undefined : value))
    @IsOptional() @IsString() @Length(0, 255)
    description?: string;
}

// ── Package Basis ─────────────────────────────────────────────────────────────
// Pax size is optional — null/'' clears it, a positive integer sets it.
const toNullablePax = ({ value }: { value: any }) =>
    value === '' || value === undefined ? undefined : value === null ? null : Number(value);

export class CreatePackageBasisDto {
    @ApiProperty({ example: 'Per Person Twin Sharing' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 4, description: 'Optional pax size for this package basis' })
    @IsOptional()
    @Transform(toNullablePax)
    @ValidateIf((_, value) => value !== null && value !== undefined)
    @IsInt() @Min(1)
    paxSize?: number | null;

    @ApiPropertyOptional({ example: false, description: 'Whether this package basis is priced as a group (enables Min Pax Size)' })
    @IsOptional() @IsBoolean()
    isGroup?: boolean;

    @ApiPropertyOptional({ example: 6, description: 'Minimum pax size for this group basis — only meaningful when isGroup is true' })
    @IsOptional()
    @Transform(toNullablePax)
    @ValidateIf((_, value) => value !== null && value !== undefined)
    @IsInt() @Min(1)
    minPaxSize?: number | null;
}
export class UpdatePackageBasisDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;

    @ApiPropertyOptional({ example: 4, description: 'Optional pax size for this package basis' })
    @IsOptional()
    @Transform(toNullablePax)
    @ValidateIf((_, value) => value !== null && value !== undefined)
    @IsInt() @Min(1)
    paxSize?: number | null;

    @ApiPropertyOptional({ example: false, description: 'Whether this package basis is priced as a group (enables Min Pax Size)' })
    @IsOptional() @IsBoolean()
    isGroup?: boolean;

    @ApiPropertyOptional({ example: 6, description: 'Minimum pax size for this group basis — only meaningful when isGroup is true' })
    @IsOptional()
    @Transform(toNullablePax)
    @ValidateIf((_, value) => value !== null && value !== undefined)
    @IsInt() @Min(1)
    minPaxSize?: number | null;
}

// ── Sales Person ──────────────────────────────────────────────────────────────
export class CreateSalesPersonDto {
    @ApiProperty({ example: 'Ramesh Shrestha' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 'ramesh@agency.com' })
    @IsOptional() @IsEmail()
    email?: string;

    @ApiPropertyOptional({ example: '+977-9800000000' })
    @IsOptional() @IsString() @Length(0, 50)
    phone?: string;

    @ApiPropertyOptional({ example: 'https://...' })
    @IsOptional() @IsString() @Length(0, 1000)
    imageUrl?: string;

    @ApiPropertyOptional({ example: ['https://.../cert.pdf'] })
    @IsOptional() @IsArray() @IsString({ each: true })
    resourceUrls?: string[];}
export class UpdateSalesPersonDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsEmail() email?: string;
    @IsOptional() @IsString() @Length(0, 50) phone?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Agent (expanded) ──────────────────────────────────────────────────────────
const CURRENCIES     = ['USD', 'NPR', 'INR', 'EUR', 'GBP'] as const;
const PRICING_TYPES  = ['default', 'agent'] as const;

export class CreateAgentDto {
    // Core identity
    @ApiProperty({ example: 'TravelCo Asia' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 'Thamel, Kathmandu, Nepal' })
    @IsOptional() @IsString() @Length(0, 1000)
    agencyAddress?: string;

    // Contact
    @ApiPropertyOptional({ example: 'Sita Gurung' })
    @IsOptional() @IsString() @Length(0, 255)
    contactPerson?: string;

    @ApiPropertyOptional({ example: '+977-9800000000' })
    @IsOptional() @IsString() @Length(0, 50)
    contactNumber?: string;

    @ApiPropertyOptional({ example: 'info@travelco.com' })
    @IsOptional() @IsEmail()
    emailId?: string;

    @ApiPropertyOptional({ example: 'invoicing@travelco.com' })
    @IsOptional() @IsEmail()
    invoicingEmailId?: string;

    // Financial
    @ApiPropertyOptional({ example: 'USD', enum: CURRENCIES })
    @IsOptional() @IsIn(CURRENCIES)
    invoicingCurrency?: string;

    /** @deprecated use invoicingCurrency */
    @ApiPropertyOptional({ example: 'USD', enum: CURRENCIES })
    @IsOptional() @IsIn(CURRENCIES)
    currency?: string;

    @ApiPropertyOptional({ example: 10 })
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0)
    markupPct?: number;

    // ── NEW: pricing mode ──────────────────────────────────────────────────────
    @ApiPropertyOptional({ example: 'default', enum: PRICING_TYPES })
    @IsOptional() @IsIn(PRICING_TYPES)
    pricingType?: 'default' | 'agent';

    @ApiPropertyOptional({ example: false })
    @IsOptional() @IsBoolean()
    creditFacility?: boolean;

    @ApiPropertyOptional({ example: 'Net 30 days' })
    @IsOptional() @IsString() @Length(0, 500)
    creditTerms?: string;

    // Terms
    @ApiPropertyOptional({ example: 'Invoice on booking confirmation' })
    @IsOptional() @IsString() @Length(0, 2000)
    invoicingTerms?: string;

    @ApiPropertyOptional({ example: '50% advance, 50% on departure' })
    @IsOptional() @IsString() @Length(0, 2000)
    paymentTerms?: string;

    // Company & Sales
    @ApiPropertyOptional({ example: 'Trek Nepal Pvt. Ltd.' })
    @IsOptional() @IsString() @Length(0, 255)
    invoicingCompany?: string;

    /** Legacy single sales person id */
    @ApiPropertyOptional({ example: 'uuid-of-sales-person' })
    @IsOptional() @IsString()
    salesPersonId?: string;

    // ── NEW: multiple sales persons ────────────────────────────────────────────
    @ApiPropertyOptional({ example: ['uuid-1', 'uuid-2'] })
    @IsOptional() @IsArray() @IsString({ each: true })
    salesPersonIds?: string[];

    @ApiPropertyOptional({ example: 'https://...' })
    @IsOptional() @IsString() @Length(0, 1000)
    logoUrl?: string;
}

export class UpdateAgentDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsString() @Length(0, 1000) agencyAddress?: string;
    @IsOptional() @IsString() @Length(0, 255) contactPerson?: string;
    @IsOptional() @IsString() @Length(0, 50) contactNumber?: string;
    @IsOptional() @IsEmail() emailId?: string;
    @IsOptional() @IsEmail() invoicingEmailId?: string;
    @IsOptional() @IsIn(CURRENCIES) invoicingCurrency?: string;
    @IsOptional() @IsIn(CURRENCIES) currency?: string;
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) markupPct?: number;
    // ── NEW ──────────────────────────────────────────────────────────────────
    @IsOptional() @IsIn(PRICING_TYPES) pricingType?: 'default' | 'agent';
    // ─────────────────────────────────────────────────────────────────────────
    @IsOptional() @IsBoolean() creditFacility?: boolean;
    @IsOptional() @IsString() @Length(0, 500) creditTerms?: string;
    @IsOptional() @IsString() @Length(0, 2000) invoicingTerms?: string;
    @IsOptional() @IsString() @Length(0, 2000) paymentTerms?: string;
    @IsOptional() @IsString() @Length(0, 255) invoicingCompany?: string;
    @IsOptional() @IsString() salesPersonId?: string;
    // ── NEW ──────────────────────────────────────────────────────────────────
    @IsOptional() @IsArray() @IsString({ each: true }) salesPersonIds?: string[];
    // ─────────────────────────────────────────────────────────────────────────
    @IsOptional() @IsString() @Length(0, 1000) logoUrl?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Vehicle Type (extended with markup) ──────────────────────────────────────
export class UpdateVehicleTypeWithMarkupDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) @Max(100) markupPercentage?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) minCapacity?: number;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) maxCapacity?: number;
}

export class CreateVehicleTypeWithMarkupDto {
    @ApiProperty() @IsString() @Length(1, 255) name: string;
    @ApiPropertyOptional({ example: 10 }) @IsOptional() @Transform(toNum) @IsNumber() @Min(0) @Max(100) markupPercentage?: number;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) minCapacity?: number;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) maxCapacity?: number;
}

// ── Transport Services ────────────────────────────────────────────────────────
export class CreateTransportServiceDto {
    @ApiProperty({ example: 'Airport Transfer' }) @IsString() @Length(1, 255) serviceName: string;
    @ApiProperty({ example: 50 }) @Transform(toNum) @IsNumber() @Min(0) rate: number;
}

export class UpdateTransportServiceDto {
    @IsOptional() @IsString() @Length(1, 255) serviceName?: string;
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) rate?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Road Captain / Vehicle Consultant (shared shape) ──────────────────────────
export class CreatePersonDto {
    @ApiProperty({ example: 'Ram Bahadur Thapa' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 'ram@example.com' })
    @IsOptional() @IsEmail()
    email?: string;

    @ApiPropertyOptional({ example: '+977-98-XXXXXXXX' })
    @IsOptional() @IsString() @Length(0, 50)
    phone?: string;

    @ApiPropertyOptional({ example: 'https://...' })
    @IsOptional() @IsString() @Length(0, 1000)
    imageUrl?: string;

    @ApiPropertyOptional({ example: ['https://.../cert.pdf'] })
    @IsOptional() @IsArray() @IsString({ each: true })
    resourceUrls?: string[];
}

export class UpdatePersonDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsEmail() email?: string;
    @IsOptional() @IsString() @Length(0, 50) phone?: string;
    @IsOptional() @IsString() @Length(0, 1000) imageUrl?: string;
    @IsOptional() @IsArray() @IsString({ each: true }) resourceUrls?: string[];
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── In-house Vehicle ──────────────────────────────────────────────────────────
const INHOUSE_CONDITIONS = ['working', 'in_repair', 'damaged'];

export class CreateInhouseVehicleDto {
    @ApiProperty({ example: 'BA 1 KHA 2345' })
    @IsString() @Length(1, 50)
    vehicleNumber: string;

    @ApiPropertyOptional({ example: 'Hiace #2' })
    @IsOptional() @IsString() @Length(0, 255)
    vehicleName?: string | null;

    @ApiPropertyOptional({ description: 'Vehicle type (Inventory → Vehicle Types). When set, the vehicle name is taken from it.' })
    @IsOptional() @IsUUID()
    vehicleTypeId?: string | null;

    @ApiPropertyOptional({ description: 'Road captain assigned to this vehicle' })
    @IsOptional() @IsUUID()
    roadCaptainId?: string | null;

    @ApiPropertyOptional({ example: '2027-03-31', description: 'Blue Book expiry (YYYY-MM-DD)' })
    @IsOptional() @IsDateString()
    blueBookExpiry?: string | null;

    @ApiPropertyOptional({ example: '2027-03-31', description: 'Insurance expiry (YYYY-MM-DD)' })
    @IsOptional() @IsDateString()
    insuranceExpiry?: string | null;

    @ApiPropertyOptional({ example: '2027-03-31', description: 'Road tax expiry (YYYY-MM-DD)' })
    @IsOptional() @IsDateString()
    roadTaxExpiry?: string | null;

    @ApiPropertyOptional({ example: '2027-03-31', description: 'Route permit expiry (YYYY-MM-DD)' })
    @IsOptional() @IsDateString()
    routePermitExpiry?: string | null;

    @ApiPropertyOptional({ example: '2027-03-31', description: 'Pollution test expiry (YYYY-MM-DD)' })
    @IsOptional() @IsDateString()
    pollutionExpiry?: string | null;

    @ApiPropertyOptional({ enum: INHOUSE_CONDITIONS })
    @IsOptional() @IsIn(INHOUSE_CONDITIONS)
    condition?: 'working' | 'in_repair' | 'damaged' | null;

    @ApiPropertyOptional({ example: ['https://.../bluebook.pdf'] })
    @IsOptional() @IsArray() @IsString({ each: true })
    resourceUrls?: string[];
}

export class UpdateInhouseVehicleDto {
    @IsOptional() @IsString() @Length(1, 50) vehicleNumber?: string;
    @IsOptional() @IsString() @Length(0, 255) vehicleName?: string | null;
    @IsOptional() @IsUUID() vehicleTypeId?: string | null;
    @IsOptional() @IsUUID() roadCaptainId?: string | null;
    @IsOptional() @IsDateString() blueBookExpiry?: string | null;
    @IsOptional() @IsDateString() insuranceExpiry?: string | null;
    @IsOptional() @IsDateString() roadTaxExpiry?: string | null;
    @IsOptional() @IsDateString() routePermitExpiry?: string | null;
    @IsOptional() @IsDateString() pollutionExpiry?: string | null;
    @IsOptional() @IsIn(INHOUSE_CONDITIONS) condition?: 'working' | 'in_repair' | 'damaged' | null;
    @IsOptional() @IsArray() @IsString({ each: true }) resourceUrls?: string[];
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Guide Staff Member ────────────────────────────────────────────────────────
export class LicenseEntryDto {
    @IsOptional() @IsString() id?: string;       // client-side key, stripped if present
    @IsOptional() @IsString() type?: string;
    @IsOptional() @IsString() number?: string;
    @IsOptional() @IsString() expiryDate?: string;
}

export class GuideResourceDto {
    @IsString() url: string;
    @IsString() name: string;
}

export class CreateGuideStaffMemberDto {
    @ApiProperty({ example: 'Ram Bahadur Thapa' })
    @IsString() @Length(1, 255)
    guideName: string;

    @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 50) contactNumber?: string;
    @ApiPropertyOptional() @Transform(blankToNull) @IsOptional() @IsEmail() email?: string;
    @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 50) panNo?: string;
    @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 255) bankName?: string;
    @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 100) bankNumber?: string;
    @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 255) bankBranch?: string;
    @ApiPropertyOptional() @IsOptional() @IsArray() @IsString({ each: true }) serviceIds?: string[];
    @ApiPropertyOptional() @IsOptional() @IsString() roleId?: string;
    @ApiPropertyOptional() @IsOptional() @IsString() roleName?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => LicenseEntryDto)
    licenses?: LicenseEntryDto[];

    @ApiPropertyOptional()
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => GuideResourceDto)
    resources?: GuideResourceDto[];
}

export class UpdateGuideStaffMemberDto {
    @IsOptional() @IsString() @Length(1, 255) guideName?: string;
    @IsOptional() @IsString() @Length(0, 50) contactNumber?: string;
    @Transform(blankToNull) @IsOptional() @IsEmail() email?: string;
    @IsOptional() @IsString() @Length(0, 50) panNo?: string;
    @IsOptional() @IsString() @Length(0, 255) bankName?: string;
    @IsOptional() @IsString() @Length(0, 100) bankNumber?: string;
    @IsOptional() @IsString() @Length(0, 255) bankBranch?: string;
    @IsOptional() @IsArray() @IsString({ each: true }) serviceIds?: string[];
    @IsOptional() @IsString() roleId?: string;
    @IsOptional() @IsString() roleName?: string;

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => LicenseEntryDto)
    licenses?: LicenseEntryDto[];

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => GuideResourceDto)
    resources?: GuideResourceDto[];

    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Activity ──────────────────────────────────────────────────────────────────
export class CreateActivityDto {
    @ApiProperty({ example: 'White Water Rafting' })
    @IsString() @Length(1, 255)
    productName: string;

    @ApiPropertyOptional({ example: 'Grade 3-4 rapids on the Trishuli River' })
    @IsOptional() @IsString()
    description?: string;
}

export class UpdateActivityDto {
    @IsOptional() @IsString() @Length(1, 255) productName?: string;
    @IsOptional() @IsString() description?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Airport Sector (replaces CreateAirportTaxDto, UpdateAirportTaxDto,
export class CreateAirportSectorDto {
  @ApiProperty({ example: 'KTM–DEL' })
  @IsString()
  @Length(1, 255)
  sectorName: string;

}

export class UpdateAirportSectorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 255)
  sectorName?: string;


  @IsOptional() @IsBoolean() isActive?: boolean;

  @IsOptional()
  @Transform(toNum)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

// ── Room Type ─────────────────────────────────────────────────────────────────
export class CreateRoomTypeDto {
    @ApiProperty({ example: 'Deluxe Double' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 2 })
    @IsOptional()
    @Transform(toNum)
    @IsInt()
    @Min(1)
    capacity?: number;
}

export class UpdateRoomTypeDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) capacity?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

// ── Guide Role ────────────────────────────────────────────────────────────────
export class CreateGuideRoleDto {
    @ApiProperty({ example: 'Lead Guide' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 1 })
    @IsOptional()
    @Transform(toNum)
    @IsInt()
    @Min(1)
    minCapacity?: number;

    @ApiPropertyOptional({ example: 10 })
    @IsOptional()
    @Transform(toNum)
    @IsInt()
    @Min(1)
    maxCapacity?: number;
}

export class UpdateGuideRoleDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) minCapacity?: number;
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) maxCapacity?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}

export class ReorderItemDto {
    @IsString() id: string;
    @Transform(({ value }) => Number(value)) @IsInt() @Min(0) sortOrder: number;
}

export class ReorderDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ReorderItemDto)
    items: ReorderItemDto[];
}

// ── Transport Partners ────────────────────────────────────────────────────────
const TRANSPORT_PARTNER_TYPES = ['FLAT_RATE', 'RATE_WITH_KM', 'LOCAL_VEHICLE'] as const;
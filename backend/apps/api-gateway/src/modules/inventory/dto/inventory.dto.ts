// dto/inventory.dto.ts
import {
    IsString, IsOptional, IsBoolean, IsInt, IsNumber,
    IsIn, Length, Min, Max, Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const toNum = ({ value }: { value: any }) => Number(value);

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
    // null sent from frontend must become undefined so @IsOptional skips @IsInt
    @ApiPropertyOptional({ example: 5 })
    @Transform(({ value }: { value: any }) => (value === null || value === '' ? undefined : Number(value)))
    @IsOptional() @IsInt() @Min(1)
    maxPax?: number;
    // allow empty string
    @ApiPropertyOptional()
    @Transform(({ value }: { value: any }) => (value === null ? undefined : value))
    @IsOptional() @IsString() @Length(0, 255)
    description?: string;
}

export class CreatePackageBasisDto {
    @ApiProperty({ example: 'Per Person Twin Sharing' })
    @IsString() @Length(1, 255)
    name: string;
}
 
export class UpdatePackageBasisDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}
 
// ── Agent ─────────────────────────────────────────────────────────────────────
export class CreateAgentDto {
    @ApiProperty({ example: 'TravelCo Asia' })
    @IsString() @Length(1, 255)
    name: string;
 
    @ApiPropertyOptional({ example: 'USD', enum: ['USD', 'NPR', 'INR', 'EUR', 'GBP'] })
    @IsOptional()
    @IsIn(['USD', 'NPR', 'INR', 'EUR', 'GBP'])
    currency?: string;
 
    @ApiPropertyOptional({ example: 10 })
    @IsOptional()
    @Transform(toNum) @IsNumber() @Min(0)
    markupPct?: number;
}
 
export class UpdateAgentDto {
    @IsOptional() @IsString() @Length(1, 255) name?: string;
    @IsOptional() @IsIn(['USD', 'NPR', 'INR', 'EUR', 'GBP']) currency?: string;
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) markupPct?: number;
    @IsOptional() @IsBoolean() isActive?: boolean;
    @IsOptional() @Transform(toNum) @IsInt() @Min(0) sortOrder?: number;
}
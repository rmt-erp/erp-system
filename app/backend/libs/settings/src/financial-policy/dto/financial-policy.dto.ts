// dto/financial-policy.dto.ts
import {
    IsNumber, IsBoolean, IsString, IsInt, IsEnum,
    Min, Max, IsOptional, Length, Matches,
    ValidateNested, IsArray, IsIn, IsUUID,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const toNum = ({ value }: { value: any }) => Number(value);

export class CommissionTierDto {
    @ApiProperty({ nullable: true, example: 10000 })
    @IsOptional()
    @Transform(toNum)
    @IsNumber()
    upTo: number | null;

    @ApiProperty({ example: 5 })
    @Transform(toNum)
    @IsNumber()
    @Min(0) @Max(100)
    pct: number;
}

export class TdsRuleDto {
    @IsString()
    id: string;                       // uuid, generated on client

    @IsString() @Length(1, 120)
    label: string;

    @Transform(({ value }) => Number(value))
    @IsNumber() @Min(0) @Max(100)
    rate: number;

    @IsOptional() @IsString() @Length(0, 500)
    description?: string | null;

    @IsBoolean()
    isActive: boolean;
}

export class UpdateFinancialPolicyDto {
    @IsOptional() @IsUUID()
    id?: string;

    @IsOptional() @IsUUID()
    fiscalYearId?: string;

    // ── Tax
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) @Max(100)
    tdsRate?: number;

    @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => TdsRuleDto)
    tdsRules?: TdsRuleDto[];

    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) @Max(100)
    vatRate?: number;

    @IsOptional() @IsBoolean()
    tdsAutoCalculate?: boolean;

    @IsOptional() @IsBoolean()
    vatAutoApply?: boolean;

    // ── Payment
    @IsOptional() @Transform(toNum) @IsInt() @Min(1) @Max(365)
    paymentTermsDays?: number;

    @IsOptional() @Transform(toNum) @IsInt() @Min(1) @Max(365)
    overdueAlertDays?: number;

    // ── Commission
    @IsOptional() @Transform(toNum) @IsNumber() @Min(0) @Max(100)
    defaultCommissionPct?: number;

    @IsOptional() @IsBoolean()
    showCommissionOnInvoice?: boolean;

    @IsOptional() @IsIn(['percentage', 'flat_fee', 'tiered'])
    commissionType?: string;

    @IsOptional() @Transform(toNum) @IsNumber() @Min(0)
    commissionFlatFee?: number;

    @IsOptional() @IsBoolean()
    commissionAppliesToVendor?: boolean;

    @IsOptional() @IsBoolean()
    commissionAppliesToAgent?: boolean;

    @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CommissionTierDto)
    commissionTiers?: CommissionTierDto[];

    // ── Numbering
    @IsOptional() @IsString() @Length(1, 10)
    receiptPrefix?: string;

    @IsOptional() @IsString() @Length(4, 6)
    receiptFyCode?: string;

    @IsOptional() @Transform(toNum) @IsInt() @Min(3) @Max(8)
    receiptDigits?: number;

    @IsOptional() @IsString() @Length(1, 10)
    invoicePrefix?: string;

    @IsOptional() @IsString() @Length(4, 6)
    invoiceFyCode?: string;

    @IsOptional() @Transform(toNum) @IsInt() @Min(3) @Max(8)
    invoiceDigits?: number;

    @IsOptional() @IsString() @Length(1, 10)
    budgetPrefix?: string;

    @IsOptional() @IsString() @Length(4, 6)
    budgetFyCode?: string;

    @IsOptional() @Transform(toNum) @IsInt() @Min(3) @Max(8)
    budgetDigits?: number;

    @IsOptional() @IsString() @Length(1, 10)
    extraSalesPrefix?: string;

    @IsOptional() @IsString() @Length(4, 6)
    extraSalesFyCode?: string;

    @IsOptional() @Transform(toNum) @IsInt() @Min(3) @Max(8)
    extraSalesDigits?: number;
}

export class CreateCostCentreDto {
    @ApiProperty({ example: 'TEAM1' })
    @IsString() @Length(1, 20)
    @Matches(/^[A-Z0-9_]+$/, { message: 'Code must be uppercase alphanumeric' })
    code: string;

    @ApiProperty({ example: 'Domestic Operations' })
    @IsString() @Length(1, 255)
    name: string;
}

export class UpdateCostCentreDto {
    @IsOptional() @IsString() @Length(1, 255)
    name?: string;

    @IsOptional() @IsBoolean()
    isActive?: boolean;
}

export class CreateExpenseCategoryDto {
    @ApiProperty({ example: 'Accommodation' })
    @IsString() @Length(1, 255)
    name: string;

    @ApiPropertyOptional({ example: 'Hotel and lodging expenses' })
    @IsOptional() @IsString() @Length(0, 500)
    description?: string;
}

export class UpdateExpenseCategoryDto {
    @IsOptional() @IsString() @Length(1, 255)
    name?: string;

    @IsOptional() @IsString() @Length(0, 500)
    description?: string;

    @IsOptional() @IsBoolean()
    isActive?: boolean;

    @IsOptional() @Transform(toNum) @IsInt() @Min(0)
    sortOrder?: number;
}
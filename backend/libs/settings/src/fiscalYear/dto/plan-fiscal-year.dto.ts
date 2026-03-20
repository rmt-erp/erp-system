import {
  IsString,
  IsDateString,
  IsArray,
  ValidateNested,
  IsUUID,
  IsBoolean,
  IsNumber,
  Min,
  Max,
  IsInt,
  IsOptional,
  ArrayUnique,
} from "class-validator";
import { Type, Transform } from "class-transformer";

const toNum = ({ value }: { value: any }) => Number(value);

// ── Sub-DTOs ────────────────────────────────────────────────────────────────

export class PlanCurrencyDto {
  @IsUUID()
  currencyId!: string;

  @IsBoolean()
  isActive!: boolean;

  @Transform(toNum)
  @IsNumber()
  @Min(0)
  rateToNpr!: number;
}

export class PlanPolicyDto {
  @Transform(toNum)
  @IsNumber()
  @Min(0)
  @Max(100)
  tdsRate!: number;

  @Transform(toNum)
  @IsNumber()
  @Min(0)
  @Max(100)
  vatRate!: number;

  @Transform(toNum)
  @IsInt()
  @Min(1)
  @Max(365)
  paymentTermsDays!: number;

  @Transform(toNum)
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultCommissionPct!: number;
}

// ── Main DTO ────────────────────────────────────────────────────────────────

export class PlanFiscalYearDto {
  @IsOptional()
  @IsUUID()
  fiscalYearId?: string;

  @IsString()
  name!: string;

  @IsDateString()
  startDateAd!: string;

  @IsDateString()
  endDateAd!: string;

  @IsArray()
  @ArrayUnique((currency) => currency.currencyId)
  @ValidateNested({ each: true })
  @Type(() => PlanCurrencyDto)
  currencies!: PlanCurrencyDto[];

  @ValidateNested()
  @Type(() => PlanPolicyDto)
  policy!: PlanPolicyDto;
}

import { Transform } from "class-transformer";
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from "class-validator";

export class CreateExchangeRateDto {
  @IsUUID()
  @IsNotEmpty()
  fiscalYearId: string;

  @IsUUID()
  @IsNotEmpty()
  currencyId: string;

  @Transform(({ value }) => Number(value))
  @IsNumber({ maxDecimalPlaces: 4 })
  @IsNotEmpty()
  @Min(0.0001)
  rateToNpr: number;
}

export class UpdateExchangeRateDto {
  @Transform(({ value }) => Number(value))
  @IsNumber({ maxDecimalPlaces: 4 })
  @IsNotEmpty()
  @Min(0.0001)
  rateToNpr: number;

  @Transform(({ value }) => value?.trim())
  @IsString()
  @IsOptional()
  @MaxLength(500)
  reason: string;
}

export class OverrideExchangeRateDto extends UpdateExchangeRateDto {
  @IsUUID()
  @IsNotEmpty()
  fiscalYearId: string;

  @IsUUID()
  @IsNotEmpty()
  currencyId: string;
}

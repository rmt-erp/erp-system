import { PartialType } from "@nestjs/mapped-types";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from "class-validator";

export class CreateCurrencyDto {
  @Transform(({ value }) => value?.trim())
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Transform(({ value }) => value?.trim()?.toUpperCase())
  @IsString()
  @IsNotEmpty()
  @MaxLength(5)
  @Matches(/^[A-Z]+$/)
  code: string;

  @IsBoolean()
  @IsOptional()
  isBase?: boolean;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsUUID()
  @IsOptional()
  fiscalYearId?: string;

  @Transform(({ value }) => (typeof value === "undefined" ? value : Number(value)))
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @IsOptional()
  initialRateToNpr?: number;
}

export class UpdateCurrencyDto extends PartialType(CreateCurrencyDto) { }

export class SetCurrencyRateDto {
  @IsUUID()
  @IsOptional()
  fiscalYearId?: string;

  @Transform(({ value }) => Number(value))
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  rateToNpr: number;

  @Transform(({ value }) => value?.trim())
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

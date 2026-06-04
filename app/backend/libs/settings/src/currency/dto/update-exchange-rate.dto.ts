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

export class UpdateExchangeRateDto {
    @Transform(({ value }: { value: any }) => Number(value))
    @IsNumber({ maxDecimalPlaces: 4 })
    @IsNotEmpty()
    @Min(0.0001)
    rateToNpr!: number;

    @Transform(({ value }: { value: any }) => value?.trim())
    @IsString()
    @IsOptional()
    @MaxLength(500)
    reason?: string;
}

export class OverrideExchangeRateDto extends UpdateExchangeRateDto {
    @IsUUID()
    @IsNotEmpty()
    fiscalYearId!: string;

    @IsUUID()
    @IsNotEmpty()
    currencyId!: string;
}

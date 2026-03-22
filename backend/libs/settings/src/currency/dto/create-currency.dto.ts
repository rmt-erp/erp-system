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
    @Transform(({ value }: { value: any }) => value?.trim())
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    name!: string;

    @Transform(({ value }: { value: any }) => value?.trim()?.toUpperCase())
    @IsString()
    @IsNotEmpty()
    @MaxLength(5)
    @Matches(/^[A-Z]+$/)
    code!: string;

    @IsBoolean()
    @IsOptional()
    isBase?: boolean;

    @IsBoolean()
    @IsOptional()
    isActive?: boolean;

    @IsUUID()
    @IsOptional()
    fiscalYearId?: string;

    @Transform(({ value }: { value: any }) => (typeof value === "undefined" ? value : Number(value)))
    @IsNumber({ maxDecimalPlaces: 4 })
    @Min(0.0001)
    @IsOptional()
    initialRateToNpr?: number;
}

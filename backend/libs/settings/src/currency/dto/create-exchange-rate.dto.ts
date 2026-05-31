import { Transform } from "class-transformer";
import { IsNotEmpty, IsNumber, IsUUID, Min } from "class-validator";

export class CreateExchangeRateDto {
    @IsUUID()
    @IsNotEmpty()
    fiscalYearId!: string;

    @IsUUID()
    @IsNotEmpty()
    currencyId!: string;

    @Transform(({ value }: { value: any }) => Number(value))
    @IsNumber({ maxDecimalPlaces: 4 })
    @IsNotEmpty()
    @Min(0.0001)
    rateToNpr!: number;
}

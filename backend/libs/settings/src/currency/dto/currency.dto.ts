import { Transform } from "class-transformer";
import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from "class-validator";
import { CreateCurrencyDto } from "./create-currency.dto";
import { UpdateCurrencyDto } from "./update-currency.dto";

export { CreateCurrencyDto, UpdateCurrencyDto };

export class SetCurrencyRateDto {
  @IsUUID()
  @IsOptional()
  fiscalYearId?: string;

  @Transform(({ value }: { value: any }) => Number(value))
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  rateToNpr: number;

  @Transform(({ value }: { value: any }) => value?.trim())
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

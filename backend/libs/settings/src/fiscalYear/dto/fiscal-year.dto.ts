import { IsString, IsDateString, IsOptional } from "class-validator";

export class CreateFiscalYearDto {
  @IsString()
  name: string;

  // BUG FIX #2: Changed from @IsDate() (requires a real Date object) to
  // @IsDateString() so that ISO date strings sent from the frontend pass
  // validation. @IsDate() without @Type(() => Date) + class-transformer always
  // rejected the raw JSON strings, causing silent 400 errors.
  @IsDateString()
  startDateAd: string;

  @IsDateString()
  endDateAd: string;
}

export class UpdateFiscalYearDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsDateString()
  startDateAd?: string;

  @IsOptional()
  @IsDateString()
  endDateAd?: string;
}
import { IsBoolean, IsOptional, IsUUID, IsArray, IsNumber } from "class-validator";

export class UpdateFiscalSettingDto {
  @IsOptional()
  @IsBoolean()
  autoCreateNextFiscalYear?: boolean;

  @IsOptional()
  @IsBoolean()
  autoActivateFiscalYear?: boolean;

  @IsOptional()
  @IsBoolean()
  lockPreviousPeriods?: boolean;

  @IsOptional()
  @IsBoolean()
  rolloverBalances?: boolean;

  @IsOptional()
  @IsBoolean()
  allowBackdatedTransactions?: boolean;

  @IsOptional()
  @IsUUID()
  defaultFiscalYearId?: string;

  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  workingDays?: number[];
}

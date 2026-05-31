import { IsDateString, IsEnum, IsOptional, IsString, IsUUID } from "class-validator";
import { PeriodStatus } from "../entities/accounting-period.entity";

export class CreateAccountingPeriodDto {
  @IsUUID()
  fiscalYearId: string;

  @IsString()
  name: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsEnum(PeriodStatus)
  status?: PeriodStatus;
}

export class UpdateAccountingPeriodDto {
  @IsEnum(PeriodStatus)
  status: PeriodStatus;
}
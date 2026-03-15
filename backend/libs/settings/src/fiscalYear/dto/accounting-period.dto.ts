import { IsDate, IsEnum, IsString, IsUUID } from "class-validator";
import { PeriodStatus } from "../entities/accounting-period.entity";

export class CreateAccountingPeriodDto {
  @IsUUID()
  fiscalYearId: string;

  @IsString()
  name: string;

  @IsDate()
  startDate: string;

  @IsDate()
  endDate: string;

  @IsEnum(PeriodStatus)
  status: PeriodStatus;
}

export class UpdateAccountingPeriodDto {
  @IsEnum(PeriodStatus)
  status: PeriodStatus;
}

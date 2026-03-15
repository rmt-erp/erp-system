import { IsDate, IsOptional, IsString, IsUUID } from "class-validator";

export class CreateHolidayDto {
  @IsString()
  name: string;

  @IsDate()
  date: Date;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUUID()
  fiscalYearId?: string;
}

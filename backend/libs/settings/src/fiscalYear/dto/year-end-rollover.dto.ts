import { IsString, IsOptional, IsUUID } from "class-validator";

export class CreateYearEndRolloverDto {
  @IsUUID()
  fiscalYearId: string;

  @IsUUID()
  nextFiscalYearId: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

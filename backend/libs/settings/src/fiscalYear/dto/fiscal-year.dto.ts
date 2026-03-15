import { IsString, IsDate } from "class-validator";

export class CreateFiscalYearDto {
  @IsString()
  name: string;

  @IsDate()
  startDateAd: Date;

  @IsDate()
  endDateAd: Date;
}

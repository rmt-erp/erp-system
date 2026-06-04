import { IsOptional, IsUUID } from "class-validator";

export class ExchangeRateChangeLogFilterDto {
  @IsUUID()
  @IsOptional()
  exchangeRateId?: string;

  @IsUUID()
  @IsOptional()
  fiscalYearId?: string;

  @IsUUID()
  @IsOptional()
  currencyId?: string;
}

export class ExchangeRateChangeLogResponseDto {
  id: string;
  exchangeRateId: string;
  fiscalYearId: string;
  fiscalYearName?: string;
  currencyId: string;
  previousRate: number;
  newRate: number;
  reason: string;
  type: "fy_set" | "mid_year";
  changedBy: string;
  changedByName?: string;
  changedAt: Date;
}
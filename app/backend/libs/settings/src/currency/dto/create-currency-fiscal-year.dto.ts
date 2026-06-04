import { IsBoolean, IsOptional, IsUUID } from "class-validator";

export class CreateCurrencyFiscalYearDto {
    @IsUUID()
    fiscalYearId: string;

    @IsUUID()
    currencyId: string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

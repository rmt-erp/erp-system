import { IsBoolean, IsIn, IsOptional } from "class-validator";
import { InvoiceDisplayCurrencyMode } from "../entities/currency-setting.entity";

export class UpdateCurrencySettingDto {
    @IsOptional()
    @IsBoolean()
    perBudgetRateFreeze?: boolean;

    @IsOptional()
    @IsIn(["per_customer_m2", "default_npr_domestic"])
    invoiceDisplayCurrency?: InvoiceDisplayCurrencyMode;
}

export class CurrencySettingResponseDto {
    id!: string;
    perBudgetRateFreeze!: boolean;
    invoiceDisplayCurrency!: InvoiceDisplayCurrencyMode;
    createdAt!: Date;
    updatedAt!: Date;
}
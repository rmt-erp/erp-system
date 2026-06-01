import { IsBoolean, IsIn, IsOptional, IsUUID } from "class-validator";
import { InvoiceDisplayCurrencyMode } from "../entities/currency-setting.entity";

export class UpdateCurrencySettingDto {
    @IsOptional()
    @IsBoolean()
    perBudgetRateFreeze?: boolean;

    @IsOptional()
    @IsUUID()
    baseCurrencyId?: string;

    @IsOptional()
    @IsIn(["per_customer_m2", "default_npr_domestic"])
    invoiceDisplayCurrency?: InvoiceDisplayCurrencyMode;
}

export class CurrencySettingResponseDto {
    id!: string;
    perBudgetRateFreeze!: boolean;
    invoiceDisplayCurrency!: InvoiceDisplayCurrencyMode;
    baseCurrencyId!: string | null;
    baseCurrencyCode?: string;
    createdAt!: Date;
    updatedAt!: Date;
}
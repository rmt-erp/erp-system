import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from "typeorm";

export type InvoiceDisplayCurrencyMode =
    | "per_customer_m2"
    | "default_npr_domestic";

@Entity({ name: "currency_setting", schema: "setting_schema" })
export class CurrencySetting {
    @PrimaryGeneratedColumn("uuid")
    id!: string;

    @Column({ name: "per_budget_rate_freeze", type: "boolean", default: true })
    perBudgetRateFreeze!: boolean;

    @Column({
        name: "invoice_display_currency",
        type: "varchar",
        length: 40,
        default: "per_customer_m2",
    })
    invoiceDisplayCurrency!: InvoiceDisplayCurrencyMode;

    @CreateDateColumn({ name: "created_at", type: "timestamptz" })
    createdAt!: Date;

    @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
    updatedAt!: Date;
}
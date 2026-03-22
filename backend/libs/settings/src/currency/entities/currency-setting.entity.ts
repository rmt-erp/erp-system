import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from "typeorm";
import { Currency } from "./currency.entity";

export type InvoiceDisplayCurrencyMode =
    | "per_customer_m2"
    | "default_npr_domestic";

@Entity({ name: "currency_setting", schema: "setting_schema" })
export class CurrencySetting {
    @PrimaryGeneratedColumn("uuid")
    id: string;

    @Column({ name: "per_budget_rate_freeze", type: "boolean", default: true })
    perBudgetRateFreeze: boolean;

    @Column({
        name: "invoice_display_currency",
        type: "varchar",
        length: 40,
        default: "per_customer_m2",
    })
    invoiceDisplayCurrency: InvoiceDisplayCurrencyMode;

    @Index("idx_currency_setting_base_currency_id")
    @Column({ name: "base_currency_id", type: "uuid", nullable: true })
    baseCurrencyId: string | null;

    @ManyToOne(() => Currency,(currency: any) => currency.baseCurrencySettings, {
        nullable: true,
        onDelete: "SET NULL",
    })
    @JoinColumn({ name: "base_currency_id", referencedColumnName: "id" })
    baseCurrency: Currency | null;

    @CreateDateColumn({ name: "created_at", type: "timestamptz" })
    createdAt: Date;

    @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
    updatedAt: Date;
}
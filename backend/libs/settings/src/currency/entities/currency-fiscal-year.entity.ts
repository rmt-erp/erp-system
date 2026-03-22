import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
} from "typeorm";
import { Currency } from "./currency.entity";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";
import { CurrencyExchangeRate } from "./exchange-rate.entity";

@Index("ux_currency_fiscal_year_currency_fiscal", ["currencyId", "fiscalYearId"], {
  unique: true,
})
@Index("idx_currency_fiscal_year_currency_id", ["currencyId"])
@Index("idx_currency_fiscal_year_fiscal_year_id", ["fiscalYearId"])
@Entity({ name: "currency_fiscal_year", schema: "setting_schema" })
export class CurrencyFiscalYear {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "fiscal_year_id", type: "uuid" })
  fiscalYearId!: string;

  @Column({ name: "currency_id", type: "uuid" })
  currencyId!: string;

  @ManyToOne(() => Currency,(currency: any) => currency.fiscalYearConfigs, {
    nullable: false,
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "currency_id", referencedColumnName: "id" })
  currency!: Currency;

  @ManyToOne(() => FiscalYear,(fiscalYear: any) => fiscalYear.currencyFiscalYears, {
    nullable: false,
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "fiscal_year_id", referencedColumnName: "id" })
  fiscalYear!: FiscalYear;

  @OneToMany(() => CurrencyExchangeRate,(exchangeRate: any) => exchangeRate.currencyFiscalYear)
  exchangeRates!: CurrencyExchangeRate[];

  @Column({ name: "is_active", default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

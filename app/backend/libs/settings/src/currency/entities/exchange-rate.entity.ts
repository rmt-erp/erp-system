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
import { CurrencyFiscalYear } from "./currency-fiscal-year.entity";
import { CurrencyExchangeRateChangeLog } from "./exchange-rate-change-log.entity";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";

@Index("ux_exchange_rate_fiscal_currency", ["fiscalYearId", "currencyId"], {
  unique: true,
})
@Index("idx_exchange_rate_currency_id", ["currencyId"])
@Index("idx_exchange_rate_fiscal_year_id", ["fiscalYearId"])
@Entity({ name: "exchange_rate", schema: "setting_schema" })
export class CurrencyExchangeRate {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "fiscal_year_id", type: "uuid", nullable: false })
  fiscalYearId!: string;

  @Column({ name: "currency_id", type: "uuid", nullable: false })
  currencyId!: string;

  @ManyToOne(() => Currency,(currency: any) => currency.exchangeRates, {
    nullable: false,
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "currency_id", referencedColumnName: "id" })
  currency!: Currency;

  @ManyToOne(() => FiscalYear,(fiscalYear: any) => fiscalYear.exchangeRates, {
    nullable: false,
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "fiscal_year_id", referencedColumnName: "id" })
  fiscalYear!: FiscalYear;

  @ManyToOne(
    () => CurrencyFiscalYear,
    (currencyFiscalYear: any) => currencyFiscalYear.exchangeRates,
    {
      nullable: false,
      onDelete: "CASCADE",
    },
  )
  @JoinColumn([
    { name: "fiscal_year_id", referencedColumnName: "fiscalYearId" },
    { name: "currency_id", referencedColumnName: "currencyId" },
  ])
  currencyFiscalYear!: CurrencyFiscalYear;

  @OneToMany(() => CurrencyExchangeRateChangeLog,(changeLog: any) => changeLog.exchangeRate)
  changeLogs!: CurrencyExchangeRateChangeLog[];

  @Column({ name: "rate_to_npr", type: "decimal", precision: 10, scale: 4, nullable: false })
  rateToNpr!: number;

  @Column({ name: "created_by", type: "uuid" })
  createdBy!: string;

  @Column({ name: "updated_by", type: "uuid", nullable: true })
  updatedBy!: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

export { CurrencyExchangeRate as ExchangeRate };
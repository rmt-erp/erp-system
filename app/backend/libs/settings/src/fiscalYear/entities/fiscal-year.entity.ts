import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { Holiday } from "./holiday.entity";
import { AccountingPeriod } from "./accounting-period.entity";
import { CurrencyFiscalYear } from "../../currency/entities/currency-fiscal-year.entity";
import { CurrencyExchangeRate } from "../../currency/entities/exchange-rate.entity";

@Entity({ name: "fiscal_years", schema: "setting_schema" })
export class FiscalYear {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ name: "start_date_ad", type: "date" })
  startDateAd: Date;

  @Column({ name: "end_date_ad", type: "date" })
  endDateAd: Date;

  @Column({ name: "is_active", default: false })
  isActive: boolean;

  @Column({ name: "is_closed", default: false })
  isClosed: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @OneToMany(() => AccountingPeriod,(ap: any) => ap.fiscalYear)
  accountingPeriods: AccountingPeriod[];

  @OneToMany(() => Holiday,(h: any) => h.fiscalYear)
  holidays: Holiday[];

  @OneToMany(() => CurrencyFiscalYear,(currencyFiscalYear: any) => currencyFiscalYear.fiscalYear)
  currencyFiscalYears: CurrencyFiscalYear[];

  @OneToMany(() => CurrencyExchangeRate,(exchangeRate: any) => exchangeRate.fiscalYear)
  exchangeRates: CurrencyExchangeRate[];

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}

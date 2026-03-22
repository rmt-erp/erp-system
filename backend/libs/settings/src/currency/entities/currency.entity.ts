import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { CurrencyFiscalYear } from "./currency-fiscal-year.entity";
import { CurrencyExchangeRate } from "./exchange-rate.entity";
import { CurrencySetting } from "./currency-setting.entity";

@Entity({ name: "currency", schema: "setting_schema" })
export class Currency {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 100, nullable: false })
  name!: string;

  @Column({ type: "varchar", length: 5, nullable: false })
  code!: string;

  @Column({ name: "is_base", default: false })
  isBase!: boolean;

  @Column({ name: "is_active", default: true })
  isActive!: boolean;


  @OneToMany(() => CurrencyExchangeRate,(exchangeRate: any) => exchangeRate.currency)
  exchangeRates!: CurrencyExchangeRate[];

  @OneToMany(() => CurrencyFiscalYear,(currencyFiscalYear: any) => currencyFiscalYear.currency)
  fiscalYearConfigs!: CurrencyFiscalYear[];

  @OneToMany(() => CurrencySetting,(currencySetting: any) => currencySetting.baseCurrency)
  baseCurrencySettings!: CurrencySetting[];

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

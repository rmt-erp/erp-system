import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  JoinColumn,
  ManyToOne,
} from "typeorm";
import { CurrencyExchangeRate } from "./exchange-rate.entity";

export type ExchangeRateChangeType = "fy_set" | "mid_year";

@Index("idx_exchange_rate_change_log_exchange_rate_id", ["exchangeRateId"])
@Index("idx_exchange_rate_change_log_currency_id", ["currencyId"])
@Index("idx_exchange_rate_change_log_fiscal_year_id", ["fiscalYearId"])
@Entity({ name: "exchange_rate_change_log", schema: "setting_schema" })
export class CurrencyExchangeRateChangeLog {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "exchange_rate_id", type: "uuid", nullable: false })
  exchangeRateId!: string;

  @ManyToOne(() => CurrencyExchangeRate,(exchangeRate: any) => exchangeRate.changeLogs, {
    nullable: false,
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "exchange_rate_id", referencedColumnName: "id" })
  exchangeRate!: CurrencyExchangeRate;

  @Column({ name: "fiscal_year_id", type: "uuid", nullable: false })
  fiscalYearId!: string;

  @Column({ name: "currency_id", type: "uuid", nullable: false })
  currencyId!: string;

  @Column({ name: "previous_rate", type: "decimal", precision: 10, scale: 4, nullable: false })
  previousRate!: number;

  @Column({ name: "new_rate", type: "decimal", precision: 10, scale: 4, nullable: false })
  newRate!: number;

  @Column({ type: "text", nullable: false })
  reason!: string;

  @Column({ type: "varchar", length: 20, nullable: false, default: "mid_year" })
  type!: ExchangeRateChangeType;

  @Column({ name: "changed_by", type: "uuid", nullable: false })
  changedBy!: string;

  @CreateDateColumn({ name: "changed_at", type: "timestamptz" })
  changedAt!: Date;
}

export { CurrencyExchangeRateChangeLog as ExchangeRateChangeLog };

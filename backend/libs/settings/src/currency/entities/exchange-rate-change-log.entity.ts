import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from "typeorm";

export type ExchangeRateChangeType = "fy_set" | "mid_year";

@Entity({ name: "exchange_rate_change_log", schema: "setting_schema" })
export class ExchangeRateChangeLog {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "exchange_rate_id", type: "uuid", nullable: false })
  exchangeRateId: string;

  @Column({ name: "fiscal_year_id", type: "uuid", nullable: false })
  fiscalYearId: string;

  @Column({ name: "currency_id", type: "uuid", nullable: false })
  currencyId: string;

  @Column({ name: "previous_rate", type: "decimal", precision: 10, scale: 4, nullable: false })
  previousRate: number;

  @Column({ name: "new_rate", type: "decimal", precision: 10, scale: 4, nullable: false })
  newRate: number;

  @Column({ type: "text", nullable: false })
  reason: string;

  @Column({ type: "varchar", length: 20, nullable: false, default: "mid_year" })
  type: ExchangeRateChangeType;

  @Column({ name: "changed_by", type: "uuid", nullable: false })
  changedBy: string;

  @CreateDateColumn({ name: "changed_at", type: "timestamptz" })
  changedAt: Date;
}

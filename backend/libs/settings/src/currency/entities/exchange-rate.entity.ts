import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity({ name: "exchange_rate", schema: "setting_schema" })
export class ExchangeRate {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "fiscal_year_id", type: "uuid", nullable: false })
  fiscalYearId: string;

  @Column({ name: "currency_id", type: "uuid", nullable: false })
  currencyId: string;

  @Column({ name: "rate_to_npr", type: "decimal", precision: 10, scale: 4, nullable: false })
  rateToNpr: number;

  @Column({ name: "created_by", type: "uuid" })
  createdBy: string;

  @Column({ name: "updated_by", type: "uuid", nullable: true })
  updatedBy: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
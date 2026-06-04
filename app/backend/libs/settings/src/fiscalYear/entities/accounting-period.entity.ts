import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from "typeorm";
import { FiscalYear } from "./fiscal-year.entity";

export enum PeriodStatus {
  OPEN = "OPEN",
  CLOSED = "CLOSED",
}

@Entity({ name: "accounting_period", schema: "setting_schema" })
@Index(["fiscalYearId", "startDate"], { unique: true })
export class AccountingPeriod {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "fiscal_year_id", type: "uuid" })
  fiscalYearId: string;

  @ManyToOne(() => FiscalYear,(fy: any) => fy.accountingPeriods, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "fiscal_year_id" })
  fiscalYear: FiscalYear;

  @Column()
  name: string; // e.g., "Jan 2025"

  @Column({ name: "start_date", type: "date" })
  startDate: Date;

  @Column({ name: "end_date", type: "date" })
  endDate: Date;

  @Column({
    type: "enum",
    enum: PeriodStatus,
    default: PeriodStatus.OPEN,
  })
  status: PeriodStatus;

  @Column({ name: "closed_at", type: "timestamptz", nullable: true })
  closedAt: Date | null;

  @Column({ name: "closed_by", type: "uuid", nullable: true })
  closedBy: string | null;
}

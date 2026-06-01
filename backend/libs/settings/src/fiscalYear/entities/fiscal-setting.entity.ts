import { Entity, PrimaryGeneratedColumn, Column } from "typeorm";

@Entity({ name: "fiscal_setting", schema: "setting_schema" })
export class FiscalSetting {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ default: true, name: "auto_create_next_fiscal_year" })
  autoCreateNextFiscalYear: boolean;

  @Column({ default: true, name: "auto_activate_fiscal_year" })
  autoActivateFiscalYear: boolean;

  @Column({ default: true, name: "lock_previous_periods" })
  lockPreviousPeriods: boolean;

  @Column({ default: true, name: "rollover_balances" })
  rolloverBalances: boolean;

  @Column({ default: true, name: "allow_backdated_transactions" })
  allowBackdatedTransactions: boolean;

  @Column({ name: "default_fiscal_year_id", type: "uuid", nullable: true })
  defaultFiscalYearId: string;

  @Column("jsonb", {
    name: "working_days",
    default: () => "'[0,1,2,3,4,5]'::jsonb",
  })
  workingDays: number[];
}

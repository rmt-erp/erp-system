import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from "typeorm";

@Entity({ name: "year_end_rollover", schema: "setting_schema" })
export class YearEndRollover {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({name:"fiscal_year_id"})
  fiscalYearId: string;

  @Column({name:"next_fiscal_year_id"})
  nextFiscalYearId: string;

  @Column({ default: "pending" })
  status: string;

  @Column({ nullable: true })
  notes: string;

  @CreateDateColumn({name:"executed_at"})
  executedAt: Date;
}
  
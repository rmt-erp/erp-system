import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { FiscalYear } from "./fiscal-year.entity";

@Entity({ name: "holiday", schema: "setting_schema" })
export class Holiday {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "fiscal_year_id", type: "uuid" })
  fiscalYearId: string;

  @ManyToOne(() => FiscalYear,(fy: any) => fy.holidays)
  @JoinColumn({ name: "fiscal_year_id" })
  fiscalYear: FiscalYear;

  @Column()
  name: string;

  @Column({ name: "date_ad" })
  dateAd: Date;

  @Column({ name: "description", type: "text", nullable: true })
  description: string;

  @Column({ name: "is_recurring", default: false })
  isRecurring: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}

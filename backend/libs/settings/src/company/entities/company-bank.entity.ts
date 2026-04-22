import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from "typeorm";
import { Company } from "./company.entity";

@Entity({ name: "company_bank_account", schema: "setting_schema" })
@Index(["companyId"], { unique: true, where: "is_default = true" })
export class CompanyBank {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "company_id", type: "uuid" })
  companyId: string;

  @Column({ name: "bank_name", type: "varchar", length: 255 })
  bankName: string;

  @Column({ name: "account_number", type: "varchar", length: 255 })
  accountNumber: string;

  @Column({ name: "account_name", type: "varchar", length: 255 })
  accountName: string;

  @Column({ name: "branch_name", type: "varchar", length: 255, nullable: true })
  branchName: string;

  @Column({ name: "branch_address", type: "varchar", length: 255, nullable: true })
  branchAddress: string;

  @Column({ name: "swift_code", type: "varchar", length: 255, nullable: true })
  swiftCode: string;

  @Column({ type: "varchar", length: 3, default: "NPR" })
  currency: string;

  @Column({ name: "is_default", default: false })
  isDefault: boolean;

  @Column({ name: "is_active", default: true })
  isActive: boolean;

  @ManyToOne(() => Company, (company: any) => company.banks)
  @JoinColumn({ name: "company_id" })
  company: Company;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
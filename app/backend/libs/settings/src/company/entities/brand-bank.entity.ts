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
import { Brand } from "./brand.entity";

@Entity({ name: "brand_bank_account", schema: "setting_schema" })
@Index(["brandId"], { unique: true, where: "is_default = true" })
export class BrandBank {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "brand_id", type: "uuid" })
  brandId: string;

  @Column({ name: "bank_name", type: "varchar", length: 255 })
  bankName: string;

  @Column({ name: "account_number", type: "varchar", length: 255 })
  accountNumber: string;

  @Column({ name: "account_name", type: "varchar", length: 255 })
  accountName: string;

  @Column({ name: "branch", type: "varchar", length: 255 })
  branchName: string;

  @Column({ name: "branch_address", type: "varchar", length: 255 })
  branchAddress: string;

  @Column({ name: "swift_code", type: "varchar", length: 255 })
  swiftCode: string;

  @Column({ type: "varchar", length: 3, default: "NPR" })
  currency: string;

  @Column({ name: "is_default", default: false })
  isDefault: boolean;

  @Column({ name: "is_active", default: true })
  isActive: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => Brand,(brand: any) => brand.banks)
  @JoinColumn({ name: "brand_id" })
  brand: Brand;
}

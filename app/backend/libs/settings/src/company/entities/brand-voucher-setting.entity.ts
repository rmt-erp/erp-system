import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
} from "typeorm";
import { Brand } from "./brand.entity";

@Entity({ name: "brand_voucher_setting", schema: "setting_schema" })
export class BrandVoucherSetting {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "brand_id", type: "uuid", unique: true })
  brandId: string;

  @Column({ name: "header_text", type: "text", nullable: true })
  headerText: string;

  @Column({ name: "footer_text", type: "text", nullable: true })
  footerText: string;

  @Column({ name: "show_logo", default: true })
  showLogo: boolean;

  @Column({ name: "show_bank_details", default: true })
  showBankDetails: boolean;

  @OneToOne(() => Brand,(brand: any) => brand.voucherSetting)
  @JoinColumn({ name: "brand_id" })
  brand: Brand;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}

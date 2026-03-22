import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  OneToOne,
} from "typeorm";
import { Company } from "./company.entity";
import { BrandBank } from "./brand-bank.entity";
import { BrandTerms } from "./brand-terms.entity";
import { BrandEmailSignature } from "./brand-email-signature.entity";
import { BrandVoucherSetting } from "./brand-voucher-setting.entity";

@Entity({ name: "brand", schema: "setting_schema" })
export class Brand {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "company_id", type: "uuid" })
  companyId: string;

  @Column({ type: "varchar", length: 255, unique: true })
  name: string;

  @Column({ name: "invoice_prefix", type: "varchar", length: 10, unique: true })
  invoicePrefix: string;

  @Column({ name: "vat_pan", type: "varchar", length: 255, nullable: true })
  vatPan: string;

  @Column({ name: "logo_url", type: "varchar", length: 255, nullable: true })
  logoUrl: string;

  @Column({
    name: "letterhead_url",
    type: "varchar",
    length: 255,
    nullable: true,
  })
  letterHeadUrl: string;

  @Column({ type: "text", nullable: true })
  address: string;

  @Column({ type: "varchar", length: 15, nullable: true })
  phone: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  email: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  website: string;

  @Column({
    name: "brand_color",
    type: "varchar",
    length: 20,
    default: "#18181b",
  })
  brandColor: string;

  @Column({ name: "is_active", default: true })
  isActive: boolean;

  @ManyToOne(() => Company,(company: any) => company.brands)
  @JoinColumn({ name: "company_id" })
  company: Company;

  @OneToMany(() => BrandBank,(brandBank: any) => brandBank.brand)
  banks: BrandBank[];

  @OneToOne(() => BrandTerms,(brandTerms: any) => brandTerms.brand)
  brandTerms: BrandTerms;

  @OneToOne(
    () => BrandEmailSignature,
    (brandEmailSignature: any) => brandEmailSignature.brand,
  )
  emailSignature: BrandEmailSignature;

  @OneToOne(() => BrandVoucherSetting,(brandVoucherSetting: any) => brandVoucherSetting.brand)
  voucherSetting: BrandVoucherSetting;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}

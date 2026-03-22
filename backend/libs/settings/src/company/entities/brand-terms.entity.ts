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

@Entity({ name: "brand_terms", schema: "setting_schema" })
export class BrandTerms {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "brand_id", type: "uuid", unique: true })
  brandId: string;

  @Column({ name: "terms_text", type: "text" })
  termText: string;

  @OneToOne(() => Brand,(brand: any) => brand.brandTerms)
  @JoinColumn({ name: "brand_id" })
  brand: Brand;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}

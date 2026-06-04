import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";
import { Brand } from "./brand.entity";
import { CompanyBank } from "./company-bank.entity";

@Entity({ name: "company", schema: "setting_schema" })
export class Company {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "legal_name", type: "varchar", length: 255, unique: true })
  legalName: string;

  @Column({ name: "vat_pan", type: "varchar", length: 50 })
  vatPan: string;

  @Column({
    name: "registration_number",
    type: "varchar",
    length: 100,
    nullable: true,
  })
  registrationNumber: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  address: string;

  @Column({ type: "varchar", length: 15, nullable: true })
  phone: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  email: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  website: string;

  @Column({ name: "logo_url", type: "varchar", length: 500, nullable: true })
  logoUrl: string;

  @OneToMany(() => Brand, (brand: any) => brand.company)
  brands: Brand[];

  @OneToMany(() => CompanyBank, (bank: any) => bank.company)
  banks: CompanyBank[];

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
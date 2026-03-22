import { Entity, PrimaryGeneratedColumn, Column, JoinColumn, CreateDateColumn, UpdateDateColumn, OneToOne } from "typeorm";
import { Brand } from "./brand.entity";


@Entity({name:"brand_email_signature", schema:"setting_schema"})
export class BrandEmailSignature{
    @PrimaryGeneratedColumn("uuid")
    id:string;

    @Column({name:"brand_id", type:"uuid", unique: true})
    brandId:string;

    @Column({name:"html_signature", type:"text"})
    htmlSignature:string;


    @OneToOne(() => Brand,(brand: any) => brand.emailSignature)
    @JoinColumn({ name: "brand_id" })
    brand: Brand;


    @CreateDateColumn({ name: "created_at", type: "timestamptz" })
    createdAt: Date;

    @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
    updatedAt: Date;
}
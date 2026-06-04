import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'package_pricing', schema: 'package_schema' })
export class PackagePricing {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'package_id', type: 'uuid' })
    packageId: string;

    @Column({ name: 'variant_id', type: 'uuid', nullable: true })
    variantId: string;

    @Column({ name: 'price_type', default: 'per_person' })
    priceType: string;

    @Column({ name: 'adult_price', type: 'decimal', precision: 12, scale: 2 })
    adultPrice: number;

    @Column({ name: 'child_price', type: 'decimal', precision: 12, scale: 2, nullable: true })
    childPrice: number;

    @Column({ name: 'infant_price', type: 'decimal', precision: 12, scale: 2, nullable: true })
    infantPrice: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'valid_from', type: 'date' })
    validFrom: Date;

    @Column({ name: 'valid_to', type: 'date', nullable: true })
    validTo: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}

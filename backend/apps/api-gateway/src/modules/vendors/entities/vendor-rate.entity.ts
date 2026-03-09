import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'vendor_rates', schema: 'vendor_schema' })
export class VendorRate {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'vendor_id', type: 'uuid' })
    vendorId: string;

    @Column({ name: 'service_type' })
    serviceType: string;

    @Column({ type: 'text', nullable: true })
    description: string;

    @Column({ type: 'decimal', precision: 12, scale: 2 })
    rate: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'valid_from', type: 'date' })
    validFrom: Date;

    @Column({ name: 'valid_to', type: 'date', nullable: true })
    validTo: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}

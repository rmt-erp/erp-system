import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'vendor_payments', schema: 'vendor_schema' })
export class VendorPayment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'payment_number', unique: true })
    paymentNumber: string;

    @Column({ name: 'vendor_id', type: 'uuid' })
    vendorId: string;

    @Column({ name: 'invoice_id', type: 'uuid', nullable: true })
    invoiceId: string;

    @Column({ name: 'payment_date', type: 'date' })
    paymentDate: Date;

    @Column({ type: 'decimal', precision: 12, scale: 2 })
    amount: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ name: 'payment_method' })
    paymentMethod: string;

    @Column({ name: 'reference_number', nullable: true })
    referenceNumber: string;

    @Column({ type: 'text', nullable: true })
    notes: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}

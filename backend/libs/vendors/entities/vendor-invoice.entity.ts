import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'vendor_invoices', schema: 'vendor_schema' })
export class VendorInvoice {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'invoice_number', unique: true })
    invoiceNumber: string;

    @Column({ name: 'vendor_id', type: 'uuid' })
    vendorId: string;

    @Column({ name: 'po_id', type: 'uuid', nullable: true })
    poId: string;

    @Column({ name: 'invoice_date', type: 'date' })
    invoiceDate: Date;

    @Column({ name: 'due_date', type: 'date' })
    dueDate: Date;

    @Column({ name: 'total_amount', type: 'decimal', precision: 12, scale: 2 })
    totalAmount: number;

    @Column({ name: 'paid_amount', type: 'decimal', precision: 12, scale: 2, default: 0 })
    paidAmount: number;

    @Column({ default: 'USD' })
    currency: string;

    @Column({ default: 'pending' })
    status: string;

    @Column({ type: 'text', nullable: true })
    notes: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}

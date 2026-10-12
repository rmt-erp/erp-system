import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import type { VendorEmailSection } from './booking-vendor-email.entity';

export type VendorInvoiceStatus = 'pending' | 'approved';

export interface VendorInvoiceHistoryEntry {
    at: string;
    action: 'recorded' | 'edited' | 'approved' | 'change_requested' | 'change_approved' | 'change_rejected' | 'reopened';
    byId: string | null;
    byName: string | null;
    note?: string | null;
}

/**
 * The vendor's invoice for ONE vendor (per section) on ONE booking. The Reservation Officer
 * records number / received date / amount; the Reservation Manager approves it. Once approved,
 * that vendor's service lines on the booking are locked (see BookingVendorInvoiceService).
 */
@Entity({ name: 'booking_vendor_invoices', schema: 'booking_schema' })
@Index(['bookingId', 'section', 'vendorKey'], { unique: true })
export class BookingVendorInvoice {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar', length: 20 })
    section: VendorEmailSection;

    /** vendorId when the line has one, otherwise the lower-cased vendor name. */
    @Column({ name: 'vendor_key', type: 'varchar', length: 200 })
    vendorKey: string;

    @Column({ name: 'vendor_id', type: 'uuid', nullable: true })
    vendorId: string | null;

    @Column({ name: 'vendor_name', type: 'varchar' })
    vendorName: string;

    @Column({ name: 'invoice_number', type: 'varchar', length: 100 })
    invoiceNumber: string;

    @Column({ name: 'received_date', type: 'date' })
    receivedDate: string;

    @Column({ type: 'numeric', precision: 14, scale: 2, transformer: { to: (v: number) => v, from: (v: string | null) => (v === null ? null : Number(v)) } })
    amount: number;

    @Column({ type: 'varchar', length: 10, default: 'USD' })
    currency: string;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @Column({ type: 'varchar', length: 10, default: 'pending' })
    status: VendorInvoiceStatus;

    @Column({ name: 'recorded_by_id', type: 'uuid', nullable: true })
    recordedById: string | null;

    @Column({ name: 'recorded_by_name', type: 'varchar', nullable: true })
    recordedByName: string | null;

    @Column({ name: 'approved_by_id', type: 'uuid', nullable: true })
    approvedById: string | null;

    @Column({ name: 'approved_by_name', type: 'varchar', nullable: true })
    approvedByName: string | null;

    /** Set automatically when the Manager approves. */
    @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
    approvedAt: Date | null;

    @Column({ type: 'jsonb', default: () => "'[]'" })
    history: VendorInvoiceHistoryEntry[];

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
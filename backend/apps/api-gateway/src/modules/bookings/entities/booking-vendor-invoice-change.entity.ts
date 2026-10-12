import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

/**
 * correct_invoice — apply `proposed` values to the approved invoice (it stays approved).
 * unblock_service — send the invoice back to pending so the service can be changed; the Manager
 *                   approves it again afterwards.
 */
export type VendorInvoiceChangeKind = 'correct_invoice' | 'unblock_service';
export type VendorInvoiceChangeStatus = 'pending' | 'approved' | 'rejected';

export interface VendorInvoiceProposal {
    invoiceNumber?: string;
    receivedDate?: string;
    amount?: number;
}

/** A request to change an approved invoice / its blocked service. Only an Admin decides it. */
@Entity({ name: 'booking_vendor_invoice_changes', schema: 'booking_schema' })
@Index(['invoiceId', 'status'])
export class BookingVendorInvoiceChange {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'invoice_id', type: 'uuid' })
    invoiceId: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar', length: 20 })
    kind: VendorInvoiceChangeKind;

    @Column({ type: 'text' })
    reason: string;

    @Column({ type: 'jsonb', nullable: true })
    proposed: VendorInvoiceProposal | null;

    @Column({ type: 'varchar', length: 10, default: 'pending' })
    status: VendorInvoiceChangeStatus;

    @Column({ name: 'requested_by_id', type: 'uuid', nullable: true })
    requestedById: string | null;

    @Column({ name: 'requested_by_name', type: 'varchar', nullable: true })
    requestedByName: string | null;

    @Column({ name: 'requested_at', type: 'timestamptz', default: () => 'now()' })
    requestedAt: Date;

    @Column({ name: 'decided_by_id', type: 'uuid', nullable: true })
    decidedById: string | null;

    @Column({ name: 'decided_by_name', type: 'varchar', nullable: true })
    decidedByName: string | null;

    @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
    decidedAt: Date | null;

    @Column({ name: 'decision_note', type: 'text', nullable: true })
    decisionNote: string | null;
}
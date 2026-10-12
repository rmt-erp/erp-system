import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

/** The three vendor communications the Reservation department sends. */
export enum VendorEmailKind {
    /** a) Preliminary booking — request/hold the services. Sets the Sales request to "On going". */
    PRELIMINARY = 'preliminary',
    /** b) Amendment — something changed after the preliminary went out. */
    AMENDMENT = 'amendment',
    /** c) Final booking — sent ~15 days before arrival, with auto-generated service vouchers attached. */
    FINAL = 'final',
}

export const VENDOR_EMAIL_KINDS = Object.values(VendorEmailKind) as VendorEmailKind[];

/** Itinerary-table sections that are backed by an external vendor (so they can be emailed). */
export const VENDOR_EMAIL_SECTIONS = ['stay', 'transport', 'flight', 'suppliers'] as const;
export type VendorEmailSection = (typeof VENDOR_EMAIL_SECTIONS)[number];

/**
 * One email sent to ONE vendor about ONE booking (QT number) — see
 * BookingVendorEmailService. Everything is a snapshot taken at send time, so the history never
 * changes when the vendor or the itinerary is edited later.
 */
@Entity({ name: 'booking_vendor_emails', schema: 'booking_schema' })
@Index(['bookingId', 'sentAt'])
@Index(['bookingId', 'vendorId', 'kind'])
export class BookingVendorEmail {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar', length: 20 })
    section: VendorEmailSection;

    @Column({ type: 'varchar', length: 20 })
    kind: VendorEmailKind;

    @Column({ name: 'vendor_id', type: 'uuid', nullable: true })
    vendorId: string | null;

    @Column({ name: 'vendor_name', type: 'varchar' })
    vendorName: string;

    /** Multi-package bookings: the itineraries (costing packages) whose lines were in the email. */
    @Column({ name: 'itinerary_ids', type: 'jsonb', default: () => "'[]'" })
    itineraryIds: string[];

    /** Booking day numbers that were listed in the email. */
    @Column({ name: 'day_numbers', type: 'jsonb', default: () => "'[]'" })
    dayNumbers: number[];

    @Column({ name: 'to_emails', type: 'jsonb', default: () => "'[]'" })
    toEmails: string[];

    @Column({ name: 'cc_emails', type: 'jsonb', default: () => "'[]'" })
    ccEmails: string[];

    @Column({ type: 'varchar' })
    subject: string;

    @Column({ name: 'template_id', type: 'uuid', nullable: true })
    templateId: string | null;

    @Column({ name: 'template_name', type: 'varchar', nullable: true })
    templateName: string | null;

    /** Vouchers attached to this email (final bookings of hotels / transport). */
    @Column({ name: 'voucher_ids', type: 'jsonb', default: () => "'[]'" })
    voucherIds: string[];

    /** Sales requests this send moved to "On going" (preliminary only). */
    @Column({ name: 'task_ids', type: 'jsonb', default: () => "'[]'" })
    taskIds: string[];

    @Column({ name: 'email_log_id', type: 'uuid', nullable: true })
    emailLogId: string | null;

    @Column({ type: 'varchar', length: 10, default: 'sent' })
    status: 'sent' | 'failed';

    @Column({ name: 'error_message', type: 'text', nullable: true })
    errorMessage: string | null;

    @Column({ name: 'sent_by_id', type: 'uuid', nullable: true })
    sentById: string | null;

    @Column({ name: 'sent_by_name', type: 'varchar', nullable: true })
    sentByName: string | null;

    @Column({ name: 'sent_at', type: 'timestamptz', default: () => 'now()' })
    sentAt: Date;
}
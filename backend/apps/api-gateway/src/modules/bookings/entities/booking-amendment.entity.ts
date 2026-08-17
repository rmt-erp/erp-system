import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

export enum AmendmentType {
    DATE_CHANGE = 'date_change',
    PAX_CHANGE = 'pax_change',
    OTHER = 'other',
}

/** One field that changed, kept as a before/after pair for the history view. */
export interface AmendmentFieldChange {
    field: string;
    label: string;
    oldValue: string | number | null;
    newValue: string | number | null;
}

/**
 * An immutable audit row recorded every time a confirmed booking's trip
 * dates or pax counts change. Rows are append-only — amending never
 * rewrites history, it just adds the next version on top, so the full
 * chain of "who changed what, and when" is always reconstructable from
 * `booking_amendments` alone.
 */
@Entity({ name: 'booking_amendments', schema: 'booking_schema' })
export class BookingAmendment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'amendment_type', type: 'enum', enum: AmendmentType })
    amendmentType: AmendmentType;

    /** Booking.version before this amendment was applied. */
    @Column({ name: 'version_from', type: 'int' })
    versionFrom: number;

    /** Booking.version after this amendment was applied (versionFrom + 1). */
    @Column({ name: 'version_to', type: 'int' })
    versionTo: number;

    @Column({ type: 'jsonb' })
    changes: AmendmentFieldChange[];

    @Column({ type: 'text', nullable: true })
    reason: string | null;

    @Column({ name: 'requested_by', type: 'uuid', nullable: true })
    requestedBy: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
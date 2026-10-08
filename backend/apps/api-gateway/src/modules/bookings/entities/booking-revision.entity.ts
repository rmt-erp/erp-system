import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index, Unique } from 'typeorm';
import type { RevisionChanges, RevisionScope } from '../utils/booking-revision.util';

/**
 * The booking fields an amendment can change, frozen as they were right
 * after that revision was applied. Opening an old revision renders from this
 * alone, so history never depends on the live booking row.
 *
 * Payment figures (paid / balance) are deliberately NOT stored: they move
 * independently of amendments and are always derived from the live booking.
 */
export interface BookingRevisionSnapshot {
    itinerarySnapshot: any[];
    packages: any[];
    costing: any | null;
    totalAmount: number;
    currency: string;
    departureDate: string | null;
    returnDate: string | null;
    adultsCount: number;
    childrenCount: number;
    infantsCount: number;
    paxSize: number;
    itineraryTitle: string | null;
    destination: string | null;
    /** Absent on revisions saved before trip-detail amendments existed. */
    paxDetails?: any[];
    roomAssignments?: any[];
}

/**
 * One immutable version of a locked booking.
 *
 *  - Revision 1 is the booking exactly as it stood when it was locked. It is
 *    captured lazily, the first time the booking is amended.
 *  - Every amendment adds the next revision on top. Rows are append-only: an
 *    amendment never rewrites an earlier revision.
 *
 * The live `bookings` row always holds the LATEST revision's data, so every
 * existing screen keeps working unchanged and shows the latest by default.
 *
 * Separate from `booking_amendments` (the older date/pax diff log) on purpose,
 * so that table and its endpoints keep behaving exactly as before.
 */
@Entity({ name: 'booking_revisions', schema: 'booking_schema' })
@Unique('UQ_booking_revisions_booking_number', ['bookingId', 'revisionNumber'])
export class BookingRevision {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Index('IDX_booking_revisions_booking_id')
    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    /** 1 = the booking as locked; 2.. = each amendment. */
    @Column({ name: 'revision_number', type: 'int' })
    revisionNumber: number;

    /** 'original' for revision 1, 'amendment' for the rest. */
    @Column({ type: 'varchar', length: 20, default: 'amendment' })
    kind: 'original' | 'amendment';

    /** What the user chose to amend. Null for the original. */
    @Column({ type: 'varchar', length: 20, nullable: true })
    scope: RevisionScope | null;

    /** Day numbers the user selected to edit. */
    @Column({ name: 'amended_day_numbers', type: 'jsonb', default: [] })
    amendedDayNumbers: number[];

    /** True when this amendment also changed the price / invoice. */
    @Column({ name: 'costing_changed', type: 'boolean', default: false })
    costingChanged: boolean;

    /** Human-readable diff against the previous revision. */
    @Column({ type: 'jsonb', default: () => `'{"days":[],"costing":null}'` })
    changes: RevisionChanges;

    @Column({ type: 'text', nullable: true })
    reason: string | null;

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string | null;

    /** Denormalised so history needs no user lookup (and survives a user rename/delete). */
    @Column({ name: 'created_by_name', type: 'varchar', nullable: true })
    createdByName: string | null;

    @Column({ type: 'jsonb' })
    snapshot: BookingRevisionSnapshot;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
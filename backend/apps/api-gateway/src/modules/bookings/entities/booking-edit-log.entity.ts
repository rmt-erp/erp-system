import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';
import type { AmendmentLogSection } from '../utils/booking-amendment-log.util';

/**
 * One save of the booking Edit page (PATCH bookings/:id) that changed something.
 *
 * Append-only: rows are never updated. `sections` holds the readable before → after rows of that save
 * (itinerary, travel dates, pax details, pricing, booking details), built when the save happened, so the
 * history never depends on the live booking row.
 */
@Entity({ name: 'booking_edit_logs', schema: 'booking_schema' })
@Index('IDX_booking_edit_logs_booking_id', ['bookingId'])
export class BookingEditLog {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    /** "Itinerary updated", "Pax details and pricing updated" … */
    @Column({ type: 'varchar', length: 255 })
    headline: string;

    @Column({ type: 'jsonb', default: () => "'[]'" })
    sections: AmendmentLogSection[];

    @Column({ name: 'created_by', type: 'uuid', nullable: true })
    createdBy: string | null;

    @Column({ name: 'created_by_name', type: 'varchar', nullable: true })
    createdByName: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
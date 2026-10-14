import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

/**
 * `due` = first reminder (about 15 days before the service starts), `urgent` = second one (7 days).
 * `task` = the Reservation "Final booking due" task for this hotel has been created (see
 * BookingHotelFinalTaskService) — recorded so it is only ever created once.
 */
export type VendorReminderStage = 'due' | 'urgent' | 'task';

/**
 * One reminder already sent — "send the final booking email + vouchers to <vendor>" for ONE
 * section of ONE booking. The daily check (BookingVendorReminderService) looks here first so the
 * same reminder is never sent twice.
 */
@Entity({ name: 'booking_vendor_email_reminders', schema: 'booking_schema' })
@Index(['bookingId', 'section', 'vendorId', 'stage'], { unique: true })
export class BookingVendorEmailReminder {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar', length: 20 })
    section: string;

    @Column({ name: 'vendor_id', type: 'uuid' })
    vendorId: string;

    @Column({ type: 'varchar', length: 10 })
    stage: VendorReminderStage;

    /** yyyy-MM-dd — first service date of this vendor on the booking, when the reminder was sent. */
    @Column({ name: 'service_date', type: 'date', nullable: true })
    serviceDate: string | null;

    /** Users who were notified. */
    @Column({ name: 'notified_user_ids', type: 'jsonb', default: () => "'[]'" })
    notifiedUserIds: string[];

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
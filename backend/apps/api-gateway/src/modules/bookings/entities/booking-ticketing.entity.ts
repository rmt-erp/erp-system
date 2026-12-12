import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * Which kind of sector a flight line is. Only STOL and INTERNATIONAL sectors are emailed to the airline
 * by Ticketing; everything else (domestic jet sectors, charter) is ticketed without that email.
 */
export type TicketingSectorClass = 'stol' | 'international' | 'other';

/** One uploaded ticket file (stored in the `ticket_files` jsonb column). `path` is relative to `uploads` and never sent to the browser. */
export interface TicketFileMeta {
    id: string;
    path: string;
    name: string;
    mime: string;
    size: number | null;
    /** ISO date-time. */
    uploadedAt: string | null;
    uploadedByName: string | null;
}

const numeric = {
    to: (v?: number | null) => v,
    from: (v?: string | null) => (v == null ? null : Number(v)),
};

/**
 * Ticketing details of ONE airline line of ONE booking. See migration 1792300000000.
 * `actualFare` is typed in by Ticketing and is never read from, or written to, the costing sheet.
 */
@Entity({ name: 'booking_ticketing', schema: 'booking_schema' })
@Index(['bookingId', 'lineKey'], { unique: true })
export class BookingTicketing {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    /** "<dayNumber>:<index within that day's airlineSelections>" — matches the dashboard's TICKETING line key. */
    @Column({ name: 'line_key', type: 'varchar', length: 40 })
    lineKey: string;

    @Column({ name: 'day_number', type: 'int', default: 0 })
    dayNumber: number;

    @Column({ name: 'airline_id', type: 'uuid', nullable: true })
    airlineId: string | null;

    @Column({ name: 'airline_name', type: 'varchar' })
    airlineName: string;

    @Column({ name: 'sector_name', type: 'varchar', nullable: true })
    sectorName: string | null;

    @Column({ name: 'flight_number', type: 'varchar', nullable: true })
    flightNumber: string | null;

    /** yyyy-MM-dd */
    @Column({ name: 'travel_date', type: 'date', nullable: true })
    travelDate: string | null;

    @Column({ name: 'sector_class', type: 'varchar', length: 20, default: 'other' })
    sectorClass: TicketingSectorClass;

    @Column({ type: 'varchar', length: 40, nullable: true })
    pnr: string | null;

    @Column({ name: 'actual_fare', type: 'numeric', precision: 14, scale: 2, nullable: true, transformer: numeric })
    actualFare: number | null;

    @Column({ name: 'fare_currency', type: 'varchar', length: 8, default: 'USD' })
    fareCurrency: string;

    @Column({ name: 'ticketing_time_limit', type: 'timestamptz', nullable: true })
    ticketingTimeLimit: Date | null;

    /** Set once the "5 days before the time limit" reminder went out, so it is never sent twice. */
    @Column({ name: 'ttl_reminder_sent_at', type: 'timestamptz', nullable: true })
    ttlReminderSentAt: Date | null;

    @Column({ name: 'email_sent_at', type: 'timestamptz', nullable: true })
    emailSentAt: Date | null;

    @Column({ name: 'email_sent_by_name', type: 'varchar', nullable: true })
    emailSentByName: string | null;

    /** When Ticketing marked the ticket as issued — stops the TTL reminders. */
    @Column({ name: 'ticketed_at', type: 'timestamptz', nullable: true })
    ticketedAt: Date | null;

    /**
     * The issued ticket (PDF / image) uploaded by Ticketing — Sales downloads it. See migration 1792500000000.
     * `ticketFilePath` is the file's path relative to the `uploads` folder and is never sent to the browser;
     * the file is only handed out by the authenticated download route.
     */
    /** Every issued ticket file of this line (a flight can have several). Replaces the single-file columns below. */
    @Column({ name: 'ticket_files', type: 'jsonb', default: () => `'[]'` })
    ticketFiles: TicketFileMeta[];

    /** @deprecated single-file columns — no longer written; migration 1796900000000 copied them into `ticketFiles`. */
    @Column({ name: 'ticket_file_path', type: 'text', nullable: true })
    ticketFilePath: string | null;

    @Column({ name: 'ticket_file_name', type: 'varchar', nullable: true })
    ticketFileName: string | null;

    @Column({ name: 'ticket_file_mime', type: 'varchar', length: 100, nullable: true })
    ticketFileMime: string | null;

    @Column({ name: 'ticket_file_size', type: 'int', nullable: true })
    ticketFileSize: number | null;

    @Column({ name: 'ticket_uploaded_at', type: 'timestamptz', nullable: true })
    ticketUploadedAt: Date | null;

    @Column({ name: 'ticket_uploaded_by_name', type: 'varchar', nullable: true })
    ticketUploadedByName: string | null;

    /**
     * Arrival / Departure details typed in by the SALES department (not Ticketing) — see migration
     * 1793000000000. Flight numbers are upper-case text, times are 24-hour "HH:mm".
     */
    @Column({ name: 'arrival_flight_number', type: 'varchar', length: 20, nullable: true })
    arrivalFlightNumber: string | null;

    @Column({ name: 'arrival_time', type: 'varchar', length: 5, nullable: true })
    arrivalTime: string | null;

    @Column({ name: 'departure_flight_number', type: 'varchar', length: 20, nullable: true })
    departureFlightNumber: string | null;

    @Column({ name: 'departure_time', type: 'varchar', length: 5, nullable: true })
    departureTime: string | null;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @Column({ name: 'updated_by_id', type: 'uuid', nullable: true })
    updatedById: string | null;

    @Column({ name: 'updated_by_name', type: 'varchar', nullable: true })
    updatedByName: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/** One uploaded permit file (stored in the `files` jsonb column). `path` is relative to `uploads` and never sent to the browser. */
export interface PermitFileMeta {
    id: string;
    path: string;
    name: string;
    mime: string;
    size: number | null;
    /** ISO date-time. */
    uploadedAt: string | null;
    uploadedByName: string | null;
}

/**
 * Uploaded permit documents of ONE permit line of ONE booking. See migration 1797700000000.
 * `lineKey` is "<dayNumber>:<index within that day's permitSelections>" — the same convention as the Ticketing lines.
 */
@Entity({ name: 'booking_permit_files', schema: 'booking_schema' })
@Index(['bookingId', 'lineKey'], { unique: true })
export class BookingPermitFiles {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ name: 'line_key', type: 'varchar', length: 40 })
    lineKey: string;

    @Column({ name: 'day_number', type: 'int', default: 0 })
    dayNumber: number;

    /** Snapshot of the permit's name when the first file was uploaded (display only). */
    @Column({ name: 'permit_name', type: 'varchar', nullable: true })
    permitName: string | null;

    @Column({ name: 'files', type: 'jsonb', default: () => `'[]'` })
    files: PermitFileMeta[];

    @Column({ name: 'updated_by_id', type: 'uuid', nullable: true })
    updatedById: string | null;

    @Column({ name: 'updated_by_name', type: 'varchar', nullable: true })
    updatedByName: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * One comment posted on a booking's detail page — the discussion/history
 * thread department staff use to leave notes for each other against a
 * specific booking (e.g. "vendor confirmed by phone, PO to follow").
 * Append-only from the UI's point of view (edits aren't exposed), but rows
 * can be deleted. Author name/email are denormalized onto the row at write
 * time so the feed never needs a join back to the users table just to
 * render "who said what" — the same approach already used for
 * BookingSupplierStatus.updatedBy-style fields elsewhere in this module.
 */
@Entity({ name: 'booking_comments', schema: 'booking_schema' })
export class BookingComment {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'text' })
    message: string;

    @Column({ name: 'author_id', type: 'uuid', nullable: true })
    authorId: string | null;

    @Column({ name: 'author_name', type: 'varchar', nullable: true })
    authorName: string | null;

    @Column({ name: 'author_email', type: 'varchar', nullable: true })
    authorEmail: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}
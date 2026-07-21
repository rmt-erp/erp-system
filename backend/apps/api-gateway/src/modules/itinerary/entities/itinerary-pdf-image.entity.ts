import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

/**
 * An image attached to an itinerary's "Edit PDF" document — either the
 * full-bleed cover photo (dayNumber = null) or a photo illustrating a
 * specific day. Mirrors BookingPdfImage, scoped to an itinerary instead of
 * a booking so the office can build out the document before a booking
 * exists.
 */
@Entity({ schema: 'auth_schema', name: 'itinerary_pdf_images' })
export class ItineraryPdfImage {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'itinerary_id', type: 'uuid' })
    itineraryId: string;

    /** null = cover/header image for the whole PDF, otherwise the day it illustrates */
    @Column({ name: 'day_number', type: 'int', nullable: true })
    dayNumber: number | null;

    @Column({ name: 'image_url', type: 'text' })
    imageUrl: string;

    @Column({ type: 'text', nullable: true })
    caption: string | null;

    @Column({ name: 'sort_order', type: 'int', default: 0 })
    sortOrder: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}
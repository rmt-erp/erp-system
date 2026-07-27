import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

/**
 * An image attached to an itinerary's "Edit PDF" document:
 *  - dayNumber = null → the full-bleed cover photo (exactly one per itinerary).
 *  - dayNumber = 0    → an image inserted inline in the CKEditor body content,
 *                       not tied to any specific day (real days start at 1 —
 *                       see planHelpers.ts on the frontend). Kept distinct
 *                       from `null` so uploading a content image can never
 *                       be mistaken for (and overwrite) the cover photo.
 *  - dayNumber > 0    → a photo illustrating that specific day.
 * Mirrors BookingPdfImage, scoped to an itinerary instead of a booking so the
 * office can build out the document before a booking exists.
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
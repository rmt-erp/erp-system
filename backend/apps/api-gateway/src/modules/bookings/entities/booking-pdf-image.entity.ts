import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity({ name: 'booking_pdf_images', schema: 'booking_schema' })
export class BookingPdfImage {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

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